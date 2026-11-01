# RockGuard AI backend regression tests (public visitor API + authority API, roles, sim, alerts, zones)
import io
import os
import subprocess
import pytest
import requests

def _base():
    url = os.environ.get("REACT_APP_BACKEND_URL")
    if not url:
        for line in open("/app/frontend/.env"):
            if line.startswith("REACT_APP_BACKEND_URL="):
                url = line.split("=", 1)[1].strip()
    return url.rstrip("/")

BASE = _base()
API = f"{BASE}/api"
USERS = {
    "operator": "user_3LUx2P3Ao6exd40kVugCHBWCIEO",
    "admin": "user_3LUx2RDZ0uekWyl6O1OlMHaMmu7",
    "viewer": "user_3LUx2OrlhpOK9aOEihje9ltWFO7",
    "pending": "user_3LUx2W16Se8BMDxXnllGpwubvSp",
}
_TOK = {}


def tok(role):
    if role not in _TOK:
        _TOK[role] = subprocess.check_output(["python3", "/app/scripts/clerk_token.py", USERS[role]]).decode().strip()
    return _TOK[role]


def H(role):
    return {"Authorization": f"Bearer {tok(role)}"}


def zones():
    return {z["id"]: z for z in requests.get(f"{API}/public/state").json()["zones"]}


def auth_state(role="operator"):
    return requests.get(f"{API}/authority/state", headers=H(role)).json()


def alerts_for(zone_id, typ):
    return [a for a in auth_state()["alerts"] if a["zone_id"] == zone_id and a["type"] == typ and a["status"] != "resolved"]


@pytest.fixture(scope="module", autouse=True)
def reset():
    r = requests.post(f"{API}/sim/reset", headers=H("operator"))
    assert r.status_code == 200
    yield
    requests.post(f"{API}/sim/reset", headers=H("operator"))


# --- Public
class TestPublic:
    def test_state_initial(self):
        z = zones()
        assert list(z) == ["main-falls", "five-falls", "old-falls", "tiger-falls", "honey-falls"]
        assert z["tiger-falls"]["status"] == "CAUTION"
        assert all(z[k]["status"] == "GREEN" for k in z if k != "tiger-falls")
        assert "sensor_base" not in z["main-falls"]

    def test_stream_first_event(self):
        r = requests.get(f"{API}/public/stream", stream=True, timeout=10)
        assert r.status_code == 200
        assert "text/event-stream" in r.headers["content-type"]
        got = b""
        for chunk in r.iter_content(64):
            got += chunk
            if b"data:" in got:
                break
        r.close()
        assert b"version" in got

    def test_report_no_photo_and_mine(self):
        r = requests.post(f"{API}/public/reports", data={"zone_id": "main-falls", "hazard_type": "rockfall",
                          "description": "TEST_ small stones falling", "visitor_id": "TEST_visitor_1"})
        assert r.status_code == 200, r.text
        assert r.json()["has_photo"] is False
        mine = requests.get(f"{API}/public/reports/mine", params={"visitor_id": "TEST_visitor_1"}).json()
        assert any(m["id"] == r.json()["id"] for m in mine)

    def test_report_with_photo_and_view(self):
        png = bytes.fromhex("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a1e0b3e10000000049454e44ae426082")
        r = requests.post(f"{API}/public/reports", data={"zone_id": "main-falls", "hazard_type": "flood",
                          "description": "TEST_ water rising fast", "visitor_id": "TEST_visitor_1"},
                          files={"photo": ("p.png", io.BytesIO(png), "image/png")})
        assert r.status_code == 200, r.text
        assert r.json()["has_photo"] is True
        rid = r.json()["id"]
        ph = requests.get(f"{API}/reports/{rid}/photo", headers=H("viewer"))
        assert ph.status_code == 200 and ph.content[:4] == b"\x89PNG"
        assert requests.get(f"{API}/reports/{rid}/photo").status_code in (401, 403)

    @pytest.mark.parametrize("data,code", [
        ({"zone_id": "main-falls", "hazard_type": "rockfall", "description": "short", "visitor_id": "TEST_visitor_1"}, 422),
        ({"zone_id": "nope", "hazard_type": "rockfall", "description": "long enough text", "visitor_id": "TEST_visitor_1"}, 404),
        ({"zone_id": "main-falls", "hazard_type": "bad", "description": "long enough text", "visitor_id": "TEST_visitor_1"}, 422),
    ])
    def test_report_validation(self, data, code):
        assert requests.post(f"{API}/public/reports", data=data).status_code == code

    def test_bad_photo_type(self):
        r = requests.post(f"{API}/public/reports", data={"zone_id": "main-falls", "hazard_type": "other",
                          "description": "TEST_ text file photo", "visitor_id": "TEST_visitor_1"},
                          files={"photo": ("a.txt", io.BytesIO(b"hello"), "text/plain")})
        assert r.status_code == 422


# --- Auth & roles
class TestAuth:
    def test_no_token_401(self):
        assert requests.post(f"{API}/zones/main-falls/status", json={"status": "CLOSED", "hazard_type": "rockfall", "confirm": True}).status_code == 401
        assert requests.get(f"{API}/authority/state").status_code == 401

    def test_me_roles(self):
        for role in USERS:
            r = requests.get(f"{API}/me", headers=H(role))
            assert r.status_code == 200 and r.json()["role"] == role

    def test_pending_forbidden(self):
        assert requests.get(f"{API}/authority/state", headers=H("pending")).status_code == 403

    def test_viewer_read_only(self):
        assert requests.get(f"{API}/authority/state", headers=H("viewer")).status_code == 200
        assert requests.post(f"{API}/sim/rock", json={"zone_id": "main-falls"}, headers=H("viewer")).status_code == 403
        assert requests.post(f"{API}/zones/main-falls/status", json={"status": "CLOSED", "hazard_type": "rockfall", "confirm": True}, headers=H("viewer")).status_code == 403
        assert requests.post(f"{API}/sim/reset", headers=H("viewer")).status_code == 403

    def test_users_admin_only(self):
        assert requests.get(f"{API}/users", headers=H("operator")).status_code == 403
        r = requests.get(f"{API}/users", headers=H("admin"))
        assert r.status_code == 200 and len(r.json()["users"]) >= 4


# --- Sim / alerts / zones core workflow
class TestWorkflow:
    def test_rock_sim_creates_and_repeats(self):
        r = requests.post(f"{API}/sim/rock", json={"zone_id": "main-falls"}, headers=H("operator"))
        assert r.status_code == 200 and r.json()["alerts"][0]["repeated"] is False
        a = alerts_for("main-falls", "rockfall")
        assert len(a) == 1 and a[0]["severity"] == "critical" and a[0]["occurrences"] == 1
        r2 = requests.post(f"{API}/sim/rock", json={"zone_id": "main-falls"}, headers=H("operator"))
        assert r2.json()["alerts"][0]["repeated"] is True
        a = alerts_for("main-falls", "rockfall")
        assert len(a) == 1 and a[0]["occurrences"] == 2

    def test_water_sim_flash_flood(self):
        r = requests.post(f"{API}/sim/water", json={"zone_id": "five-falls"}, headers=H("operator"))
        assert r.status_code == 200
        a = alerts_for("five-falls", "flash_flood")
        assert len(a) == 1 and a[0]["severity"] == "critical"

    def test_ack_keeps_zone(self):
        a = alerts_for("main-falls", "rockfall")[0]
        r = requests.post(f"{API}/alerts/{a['id']}/ack", headers=H("operator"))
        assert r.status_code == 200 and r.json()["status"] == "acknowledged"
        assert zones()["main-falls"]["status"] == "GREEN"
        assert requests.post(f"{API}/alerts/{a['id']}/ack", headers=H("operator")).status_code == 409

    def test_close_requires_confirm_and_hazard(self):
        assert requests.post(f"{API}/zones/main-falls/status", json={"status": "CLOSED", "hazard_type": "rockfall"}, headers=H("operator")).status_code == 400
        assert requests.post(f"{API}/zones/main-falls/status", json={"status": "CLOSED", "hazard_type": "none", "confirm": True}, headers=H("operator")).status_code == 422

    def test_close_two_zones_independently(self):
        r1 = requests.post(f"{API}/zones/main-falls/status", json={"status": "CLOSED", "hazard_type": "rockfall", "confirm": True}, headers=H("operator"))
        r2 = requests.post(f"{API}/zones/five-falls/status", json={"status": "CLOSED", "hazard_type": "flash_flood", "confirm": True}, headers=H("operator"))
        assert r1.status_code == 200 and r2.status_code == 200
        z = zones()
        assert z["main-falls"]["status"] == "CLOSED" and z["main-falls"]["hazard_type"] == "rockfall"
        assert z["five-falls"]["status"] == "CLOSED" and z["five-falls"]["hazard_type"] == "flash_flood"
        assert z["old-falls"]["status"] == "GREEN" and z["tiger-falls"]["status"] == "CAUTION" and z["honey-falls"]["status"] == "GREEN"

    def test_manual_closure_no_alert(self):
        r = requests.post(f"{API}/zones/honey-falls/status", json={"status": "CLOSED", "hazard_type": "other", "confirm": True}, headers=H("operator"))
        assert r.status_code == 200 and zones()["honey-falls"]["status"] == "CLOSED"

    def test_reopen_blocked_409_then_resolved(self):
        r = requests.post(f"{API}/zones/main-falls/status", json={"status": "GREEN", "confirm": True}, headers=H("operator"))
        assert r.status_code == 409
        r = requests.post(f"{API}/zones/main-falls/status", json={"status": "CAUTION", "hazard_type": "rockfall", "confirm": True}, headers=H("operator"))
        assert r.status_code == 409
        a = alerts_for("main-falls", "rockfall")[0]
        assert requests.post(f"{API}/alerts/{a['id']}/resolve", json={"note": ""}, headers=H("operator")).status_code == 422
        assert requests.post(f"{API}/alerts/{a['id']}/resolve", json={"note": "TEST_ inspected"}, headers=H("operator")).status_code == 200
        assert requests.post(f"{API}/zones/main-falls/status", json={"status": "GREEN", "confirm": False}, headers=H("operator")).status_code == 400
        r = requests.post(f"{API}/zones/main-falls/status", json={"status": "GREEN", "confirm": True}, headers=H("operator"))
        assert r.status_code == 200 and zones()["main-falls"]["status"] == "GREEN"
        assert zones()["five-falls"]["status"] == "CLOSED"

    def test_manual_reading_validation(self):
        bad = {"zone_id": "old-falls", "displacement_mm": -1, "vibration_mm_s": 1, "rainfall_mm_h": 1, "water_level_m": 1}
        assert requests.post(f"{API}/sensors/reading", json=bad, headers=H("operator")).status_code == 422
        bad.update(displacement_mm=1, water_level_m=99)
        assert requests.post(f"{API}/sensors/reading", json=bad, headers=H("operator")).status_code == 422
        good = {"zone_id": "old-falls", "displacement_mm": 6, "vibration_mm_s": 1, "rainfall_mm_h": 1, "water_level_m": 1}
        r = requests.post(f"{API}/sensors/reading", json=good, headers=H("operator"))
        assert r.status_code == 200 and len(r.json()["alerts"]) == 1
        assert alerts_for("old-falls", "rockfall")[0]["severity"] == "high"

    def test_announcement_publish_visible_public(self):
        r = requests.post(f"{API}/announcements", json={"title": "TEST_ notice", "message": "TEST_ stay away from rocks", "severity": "warning", "zone_ids": ["old-falls"]}, headers=H("operator"))
        assert r.status_code == 200
        pub = requests.get(f"{API}/public/state").json()["announcements"]
        assert any(a["id"] == r.json()["id"] for a in pub)
        assert "created_by" not in pub[0]

    def test_ai_warning_draft(self):
        r = requests.post(f"{API}/ai/warning", json={"zone_id": "five-falls"}, headers=H("operator"), timeout=90)
        assert r.status_code == 200, r.text
        d = r.json()
        assert len(d["title"]) > 3 and len(d["message"]) > 10 and d["severity"] == "emergency"

    def test_feed_pause_resume(self):
        assert requests.post(f"{API}/sim/feed", json={"paused": True}, headers=H("operator")).json()["feed_paused"] is True
        assert auth_state()["feed_paused"] is True
        requests.post(f"{API}/sim/feed", json={"paused": False}, headers=H("operator"))
        assert auth_state()["feed_paused"] is False

    def test_audit_actions(self):
        rows = requests.get(f"{API}/audit", headers=H("viewer")).json()
        acts = {r["action"] for r in rows}
        for a in ["alert_created", "alert_repeated", "alert_acknowledged", "zone_closed", "zone_reopened",
                  "simulation_rock_movement", "simulation_rising_water", "alert_resolved", "simulation_reset"]:
            assert a in acts, a
        assert all("_id" not in r for r in rows)

    def test_reset_restores(self):
        assert requests.post(f"{API}/sim/reset", headers=H("operator")).status_code == 200
        s = requests.get(f"{API}/public/state").json()
        assert {z["id"]: z["status"] for z in s["zones"]} == {"main-falls": "GREEN", "five-falls": "GREEN", "old-falls": "GREEN", "tiger-falls": "CAUTION", "honey-falls": "GREEN"}
        assert s["alerts"] == [] and s["announcements"] == []
        assert auth_state()["reports"] == []


# --- Guard AI SSE
def test_guard_stream():
    r = requests.post(f"{API}/public/guard", json={"session_id": "TEST_session_123", "message": "Is Tiger Falls safe?", "lang": "en"}, stream=True, timeout=90)
    assert r.status_code == 200
    body = r.text
    assert '"delta"' in body and '"done"' in body and "error" not in body
