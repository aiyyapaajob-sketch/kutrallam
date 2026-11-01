import os
import json
import math
import uuid
import random
import asyncio
import logging
from pathlib import Path
from datetime import datetime, timezone, timedelta
from typing import Optional, List, Literal

import requests
from dotenv import load_dotenv
from fastapi import FastAPI, APIRouter, Depends, HTTPException, Request, UploadFile, File, Form, Query
from fastapi.responses import StreamingResponse, Response
from starlette.middleware.cors import CORSMiddleware
from starlette.concurrency import run_in_threadpool
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, field_validator
from pymongo import ReturnDocument

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / ".env")

try:  # launched as `backend.server`
    from backend.clerk_auth import clerk_router, require_user
    from backend.storage import put_object, get_object, init_storage, APP_NAME
except ModuleNotFoundError:  # launched from inside backend/
    from clerk_auth import clerk_router, require_user
    from storage import put_object, get_object, init_storage, APP_NAME

from emergentintegrations.llm.chat import LlmChat, UserMessage, TextDelta, StreamDone

logging.basicConfig(level=logging.INFO, format="%(asctime)s - %(name)s - %(levelname)s - %(message)s")
logger = logging.getLogger("rockguard")

client = AsyncIOMotorClient(os.environ["MONGO_URL"])
db = client[os.environ["DB_NAME"]]
LLM_KEY = os.environ["EMERGENT_LLM_KEY"]
LLM_MODEL = ("anthropic", "claude-opus-5-5")

app = FastAPI(title="RockGuard AI")
api = APIRouter(prefix="/api")


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


# ---------------- Static demo configuration ----------------
STATUSES = ("GREEN", "CAUTION", "CLOSED")
HAZARDS = ("rockfall", "flash_flood", "other", "none")

ZONE_SEED = [
    {"id": "main-falls", "name": "Main Falls (Peraruvi)", "name_ta": "பேரருவி", "order": 1, "status": "GREEN",
     "base": {"displacement_mm": 1.2, "vibration_mm_s": 0.8, "rainfall_mm_h": 8.0, "water_level_m": 1.10}},
    {"id": "five-falls", "name": "Five Falls (Aintharuvi)", "name_ta": "ஐந்தருவி", "order": 2, "status": "GREEN",
     "base": {"displacement_mm": 0.9, "vibration_mm_s": 0.6, "rainfall_mm_h": 7.0, "water_level_m": 0.95}},
    {"id": "old-falls", "name": "Old Courtallam Falls (Pazhaya Kutralam)", "name_ta": "பழைய குற்றாலம் அருவி", "order": 3,
     "status": "GREEN", "base": {"displacement_mm": 1.0, "vibration_mm_s": 0.7, "rainfall_mm_h": 6.0, "water_level_m": 0.85}},
    {"id": "tiger-falls", "name": "Tiger Falls (Puli Aruvi)", "name_ta": "புலி அருவி", "order": 4, "status": "CAUTION",
     "note": "Wet, slippery rocks near the pool. Walk slowly and hold the railings.",
     "base": {"displacement_mm": 2.1, "vibration_mm_s": 1.4, "rainfall_mm_h": 12.0, "water_level_m": 1.30}},
    {"id": "honey-falls", "name": "Honey Falls (Thaenaruvi)", "name_ta": "தேனருவி", "order": 5, "status": "GREEN",
     "base": {"displacement_mm": 0.7, "vibration_mm_s": 0.5, "rainfall_mm_h": 9.0, "water_level_m": 0.75}},
]

THRESHOLDS = {
    "displacement_mm": {"high": 5.0, "critical": 10.0, "hazard": "rockfall", "label": "Rock displacement", "unit": "mm", "max": 500},
    "vibration_mm_s": {"high": 4.0, "critical": 8.0, "hazard": "rockfall", "label": "Ground vibration", "unit": "mm/s", "max": 200},
    "rainfall_mm_h": {"high": 40.0, "critical": 70.0, "hazard": "flash_flood", "label": "Rainfall", "unit": "mm/h", "max": 500},
    "water_level_m": {"high": 1.8, "critical": 2.4, "hazard": "flash_flood", "label": "Water level", "unit": "m", "max": 15},
}

RECOMMENDED = {
    ("rockfall", "critical"): "Close the zone now. Move visitors away from the cliff base and pool, block entry with staff, and request a geotechnical inspection before reopening.",
    ("rockfall", "high"): "Set the zone to CAUTION, keep visitors back from the rock face, send staff to inspect and prepare to close.",
    ("flash_flood", "critical"): "Close the zone now. Evacuate visitors from the pool and stream banks to higher ground and stop entry upstream and downstream.",
    ("flash_flood", "high"): "Set the zone to CAUTION, stop bathing, watch the water level closely and prepare to evacuate.",
}


# ---------------- Helpers ----------------
async def bump_version():
    await db.meta.update_one({"key": "state"}, {"$inc": {"version": 1}, "$set": {"updated_at": now_iso()}}, upsert=True)


async def get_meta() -> dict:
    meta = await db.meta.find_one({"key": "state"}, {"_id": 0})
    return meta or {"version": 0, "feed_paused": False}


async def audit(action: str, actor: dict, details: str, zone_id: Optional[str] = None, ref_id: Optional[str] = None):
    await db.audit.insert_one({
        "id": str(uuid.uuid4()), "action": action, "details": details, "zone_id": zone_id, "ref_id": ref_id,
        "actor_email": actor.get("email") or actor.get("user_id") or "system", "actor_role": actor.get("role", "system"),
        "created_at": now_iso(),
    })


SYSTEM_ACTOR = {"email": "system (simulated sensors)", "role": "system"}


async def get_zone(zone_id: str) -> dict:
    zone = await db.zones.find_one({"id": zone_id}, {"_id": 0})
    if not zone:
        raise HTTPException(status_code=404, detail="Zone not found")
    return zone


async def seed_zones(force: bool = False):
    if not force and await db.zones.count_documents({}) > 0:
        return
    await db.zones.delete_many({})
    t = now_iso()
    docs = []
    for z in ZONE_SEED:
        docs.append({
            "id": z["id"], "name": z["name"], "name_ta": z["name_ta"], "order": z["order"], "status": z["status"],
            "hazard_type": "other" if z["status"] != "GREEN" else "none", "note": z.get("note", ""),
            "status_changed_at": t, "status_changed_by": "initial demo setup",
            "sensor_base": dict(z["base"]), "sensors": dict(z["base"]), "sensors_updated_at": t,
        })
    await db.zones.insert_many(docs)


async def record_reading(zone_id: str, sensors: dict):
    await db.readings.insert_one({"zone_id": zone_id, "ts": now_iso(), **sensors})


async def evaluate_zone(zone: dict) -> List[dict]:
    """Create or escalate alerts when illustrative thresholds are crossed."""
    sensors = zone["sensor_base"]
    events = []
    for hazard in ("rockfall", "flash_flood"):
        sev, triggers = None, []
        for key, th in THRESHOLDS.items():
            if th["hazard"] != hazard:
                continue
            v = sensors[key]
            lvl = "critical" if v >= th["critical"] else "high" if v >= th["high"] else None
            if not lvl:
                continue
            triggers.append(f"{th['label']} {v} {th['unit']} (threshold {th[lvl]} {th['unit']}, {lvl})")
            sev = "critical" if lvl == "critical" or sev == "critical" else "high"
        if not sev:
            continue
        t = now_iso()
        existing = await db.alerts.find_one({"zone_id": zone["id"], "type": hazard, "status": {"$ne": "resolved"}}, {"_id": 0})
        if existing:
            new_sev = "critical" if "critical" in (sev, existing["severity"]) else "high"
            update = {"severity": new_sev, "last_triggered_at": t, "triggers": triggers, "readings": dict(sensors),
                      "recommended_response": RECOMMENDED[(hazard, new_sev)]}
            if new_sev != existing["severity"]:
                update["status"] = "active"
            await db.alerts.update_one({"id": existing["id"]}, {"$inc": {"occurrences": 1}, "$set": update})
            await audit("alert_repeated", SYSTEM_ACTOR, f"{hazard} alert re-triggered ({new_sev}): {'; '.join(triggers)}", zone["id"], existing["id"])
            events.append({"alert_id": existing["id"], "repeated": True})
        else:
            alert = {
                "id": str(uuid.uuid4()), "type": hazard, "severity": sev, "zone_id": zone["id"], "zone_name": zone["name"],
                "status": "active", "occurrences": 1, "triggers": triggers, "readings": dict(sensors),
                "recommended_response": RECOMMENDED[(hazard, sev)], "created_at": t, "last_triggered_at": t,
                "acknowledged_by": None, "acknowledged_at": None, "resolved_by": None, "resolved_at": None, "resolution_note": None,
            }
            await db.alerts.insert_one(dict(alert))
            await audit("alert_created", SYSTEM_ACTOR, f"{sev.upper()} {hazard} alert: {'; '.join(triggers)}", zone["id"], alert["id"])
            events.append({"alert_id": alert["id"], "repeated": False})
    return events


async def apply_base(zone: dict, base: dict) -> List[dict]:
    t = now_iso()
    await db.zones.update_one({"id": zone["id"]}, {"$set": {"sensor_base": base, "sensors": dict(base), "sensors_updated_at": t}})
    await record_reading(zone["id"], base)
    zone["sensor_base"] = base
    return await evaluate_zone(zone)


# ---------------- Auth / roles ----------------
ROLES = ["admin", "operator", "viewer", "pending"]
DEFAULT_ROLE = "pending"
RETIRED_ROLES = {}
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}
ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


def _clerk_user(user_id: str) -> dict:
    r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                     headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
    r.raise_for_status()
    return r.json()


def _primary_email(u: dict) -> str:
    for e in u.get("email_addresses", []):
        if e.get("id") == u.get("primary_email_address_id"):
            return e["email_address"]
    return (u.get("email_addresses") or [{}])[0].get("email_address", "")


def _is_admin_email(u: dict) -> bool:
    admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
    return any(e["email_address"].lower() in admins and (e.get("verification") or {}).get("status") == "verified"
               for e in u.get("email_addresses", []))


async def current_member(user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role") or not member.get("email"):
        u = await run_in_threadpool(_clerk_user, uid)
        email = _primary_email(u)
        if member is None or not member.get("role"):
            role = "admin" if _is_admin_email(u) else DEFAULT_ROLE
            await db.users.update_one({"user_id": uid, "role": {"$in": [None, ""]}}, {"$set": {"role": role}})
            member = await db.users.find_one_and_update(
                {"user_id": uid}, {"$setOnInsert": {"user_id": uid, "role": role, "created_at": now_iso()}},
                upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
        await db.users.update_one({"user_id": uid}, {"$set": {"email": email}})
        member["email"] = email
    if member.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    return {**member, "env": ENV, "role": effective_role(member["role"])}


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Not allowed for your role")
        return member
    return check


OPS = require_role("admin", "operator")
VIEW = require_role("admin", "operator", "viewer")


# ---------------- Models ----------------
class ZoneRef(BaseModel):
    zone_id: str = Field(..., min_length=1, max_length=40)


class ZoneStatusIn(BaseModel):
    status: Literal["GREEN", "CAUTION", "CLOSED"]
    hazard_type: Literal["rockfall", "flash_flood", "other", "none"] = "none"
    note: str = Field("", max_length=300)
    confirm: bool = False
    alert_id: Optional[str] = None


class ResolveIn(BaseModel):
    note: str = Field(..., min_length=3, max_length=300)


class AnnouncementIn(BaseModel):
    title: str = Field(..., min_length=3, max_length=120)
    message: str = Field(..., min_length=10, max_length=1500)
    severity: Literal["info", "warning", "emergency"] = "warning"
    zone_ids: List[str] = []


class ReadingIn(BaseModel):
    zone_id: str
    displacement_mm: float = Field(..., ge=0, le=500)
    vibration_mm_s: float = Field(..., ge=0, le=200)
    rainfall_mm_h: float = Field(..., ge=0, le=500)
    water_level_m: float = Field(..., ge=0, le=15)

    @field_validator("displacement_mm", "vibration_mm_s", "rainfall_mm_h", "water_level_m")
    @classmethod
    def finite(cls, v):
        if not math.isfinite(v):
            raise ValueError("Reading must be a finite number")
        return round(v, 2)


class FeedIn(BaseModel):
    paused: bool


class WarningIn(BaseModel):
    zone_id: str
    alert_id: Optional[str] = None


class GuardIn(BaseModel):
    session_id: str = Field(..., min_length=8, max_length=64)
    message: str = Field(..., min_length=1, max_length=500)
    lang: str = Field("en", max_length=8)


class RoleIn(BaseModel):
    role: str


# ---------------- Public (visitor) endpoints ----------------
PUBLIC_ZONE_FIELDS = {"_id": 0, "id": 1, "name": 1, "name_ta": 1, "order": 1, "status": 1, "hazard_type": 1, "note": 1, "status_changed_at": 1}


async def public_state() -> dict:
    zones = await db.zones.find({}, PUBLIC_ZONE_FIELDS).sort("order", 1).to_list(50)
    alerts = await db.alerts.find({"status": {"$ne": "resolved"}},
                                  {"_id": 0, "id": 1, "type": 1, "severity": 1, "zone_id": 1, "zone_name": 1, "status": 1,
                                   "created_at": 1, "last_triggered_at": 1}).sort("last_triggered_at", -1).to_list(50)
    anns = await db.announcements.find({"active": True}, {"_id": 0, "created_by": 0}).sort("created_at", -1).to_list(20)
    meta = await get_meta()
    return {"zones": zones, "alerts": alerts, "announcements": anns, "version": meta.get("version", 0), "server_time": now_iso()}


@api.get("/")
async def root():
    return {"app": "RockGuard AI", "ok": True}


@api.get("/public/state")
async def get_public_state(response: Response):
    response.headers["Cache-Control"] = "no-store"
    return await public_state()


@api.get("/public/stream")
async def stream(request: Request):
    async def gen():
        last, ticks = None, 0
        yield "retry: 3000\n\n"
        while True:
            if await request.is_disconnected():
                break
            meta = await get_meta()
            v = meta.get("version", 0)
            if v != last:
                last = v
                yield f"data: {json.dumps({'version': v, 'server_time': now_iso()})}\n\n"
            ticks += 1
            if ticks % 8 == 0:
                yield f": ping {now_iso()}\n\n"
            await asyncio.sleep(2)
    return StreamingResponse(gen(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


REPORT_TYPES = ("rockfall", "flood", "slippery", "injury", "other")
ALLOWED_IMG = {"image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}
MAX_PHOTO = 5 * 1024 * 1024


@api.post("/public/reports")
async def create_report(zone_id: str = Form(...), hazard_type: str = Form(...), description: str = Form(...),
                        visitor_id: str = Form(...), photo: Optional[UploadFile] = File(None)):
    description = description.strip()
    if hazard_type not in REPORT_TYPES:
        raise HTTPException(status_code=422, detail="Invalid hazard type")
    if len(description) < 10 or len(description) > 1000:
        raise HTTPException(status_code=422, detail="Description must be 10-1000 characters")
    if not (8 <= len(visitor_id) <= 64):
        raise HTTPException(status_code=422, detail="Invalid visitor id")
    zone = await get_zone(zone_id)
    photo_path, photo_type = None, None
    if photo is not None and photo.filename:
        if photo.content_type not in ALLOWED_IMG:
            raise HTTPException(status_code=422, detail="Photo must be JPEG, PNG or WebP")
        data = await photo.read()
        if len(data) == 0 or len(data) > MAX_PHOTO:
            raise HTTPException(status_code=422, detail="Photo must be under 5 MB")
        path = f"{APP_NAME}/reports/{uuid.uuid4()}.{ALLOWED_IMG[photo.content_type]}"
        try:
            result = await run_in_threadpool(put_object, path, data, photo.content_type)
        except Exception as e:
            logger.error(f"photo upload failed: {e}")
            raise HTTPException(status_code=502, detail="Photo upload failed. Please try again or send without a photo.")
        photo_path, photo_type = result["path"], photo.content_type
    report = {
        "id": str(uuid.uuid4()), "zone_id": zone["id"], "zone_name": zone["name"], "hazard_type": hazard_type,
        "description": description, "visitor_id": visitor_id, "photo_path": photo_path, "photo_type": photo_type,
        "status": "new", "created_at": now_iso(), "reviewed_by": None,
    }
    await db.reports.insert_one(dict(report))
    await bump_version()
    return {"id": report["id"], "status": "new", "zone_id": zone["id"], "has_photo": bool(photo_path), "created_at": report["created_at"]}


@api.get("/public/reports/mine")
async def my_reports(visitor_id: str = Query(..., min_length=8, max_length=64)):
    return await db.reports.find({"visitor_id": visitor_id},
                                 {"_id": 0, "id": 1, "zone_name": 1, "hazard_type": 1, "status": 1, "created_at": 1}
                                 ).sort("created_at", -1).to_list(20)


LANG_NAMES = {"en": "English", "ta": "Tamil", "hi": "Hindi", "ar": "Arabic"}


def guard_system(state: dict, lang: str, history: List[dict]) -> str:
    zones = [{"zone": z["name"], "status": {"GREEN": "SAFE", "CAUTION": "CAUTION", "CLOSED": "CLOSED"}[z["status"]],
              "hazard": z.get("hazard_type"), "official_note": z.get("note"), "since": z.get("status_changed_at")} for z in state["zones"]]
    alerts = [{"type": a["type"], "severity": a["severity"], "zone": a.get("zone_name"), "status": a["status"],
               "time": a["last_triggered_at"]} for a in state["alerts"]]
    anns = [{"title": a["title"], "message": a["message"]} for a in state["announcements"]]
    transcript = "\n".join(f"{m['role']}: {m['text']}" for m in history)
    return (
        "You are Guard, the visitor safety assistant of RockGuard AI at Courtallam Waterfalls, Tenkasi, Tamil Nadu.\n"
        "Rules:\n- Use ONLY the official live data below for statuses and warnings. Never invent zones, numbers or events.\n"
        "- You cannot change any official status. Never say a CLOSED or CAUTION zone is safe.\n"
        "- If a zone is CLOSED: tell visitors to stay away, move away from water and rocks and follow authorised personnel.\n"
        "- Flash flood: leave the water, go to higher ground, do not cross flowing water. Rockfall: move away from the cliff base and rock face.\n"
        "- In an emergency tell them to call 112 and alert the nearest staff member.\n"
        "- Sensor data is SIMULATED in this prototype; the system cannot predict, prevent or guarantee detection of rockfalls or floods.\n"
        "- Sensor warnings with status 'active' are still being checked by authorities; 'acknowledged' means authorities confirmed them.\n"
        f"- Reply in {LANG_NAMES.get(lang, 'English')}, in simple words, under 110 words. Plain text, no markdown headings.\n\n"
        f"OFFICIAL LIVE DATA (server time {state['server_time']}):\nZones: {json.dumps(zones, ensure_ascii=False)}\n"
        f"Unresolved sensor warnings: {json.dumps(alerts, ensure_ascii=False)}\nAnnouncements: {json.dumps(anns, ensure_ascii=False)}\n\n"
        f"Recent conversation:\n{transcript or '(none)'}"
    )


@api.post("/public/guard")
async def guard_chat(body: GuardIn):
    state = await public_state()
    history = await db.guard_messages.find({"session_id": body.session_id}, {"_id": 0}).sort("created_at", -1).to_list(8)
    history.reverse()
    chat = LlmChat(api_key=LLM_KEY, session_id=f"guard-{body.session_id}-{uuid.uuid4()}",
                   system_message=guard_system(state, body.lang, history)).with_model(*LLM_MODEL)

    async def gen():
        full = ""
        try:
            async for ev in chat.stream_message(UserMessage(text=body.message)):
                if isinstance(ev, TextDelta):
                    full += ev.content
                    yield f"data: {json.dumps({'delta': ev.content}, ensure_ascii=False)}\n\n"
                elif isinstance(ev, StreamDone):
                    break
        except Exception as e:
            logger.error(f"guard error: {e}")
            yield f"data: {json.dumps({'error': 'Guard is unavailable right now.'})}\n\n"
        if full:
            t = now_iso()
            await db.guard_messages.insert_many([
                {"session_id": body.session_id, "role": "visitor", "text": body.message, "created_at": t},
                {"session_id": body.session_id, "role": "guard", "text": full, "created_at": now_iso()},
            ])
        yield f"data: {json.dumps({'done': True})}\n\n"
    return StreamingResponse(gen(), media_type="text/event-stream", headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"})


# ---------------- Authority endpoints ----------------
@api.get("/me")
async def me(member: dict = Depends(current_member)):
    return {"user_id": member["user_id"], "email": member.get("email"), "role": member["role"]}


@api.get("/authority/state")
async def authority_state(member: dict = Depends(VIEW)):
    zones = await db.zones.find({}, {"_id": 0}).sort("order", 1).to_list(50)
    unresolved = await db.alerts.find({"status": {"$ne": "resolved"}}, {"_id": 0}).sort("last_triggered_at", -1).to_list(100)
    resolved = await db.alerts.find({"status": "resolved"}, {"_id": 0}).sort("resolved_at", -1).to_list(20)
    reports = await db.reports.find({}, {"_id": 0, "visitor_id": 0}).sort("created_at", -1).to_list(200)
    anns = await db.announcements.find({}, {"_id": 0}).sort("created_at", -1).to_list(30)
    readings = {}
    for z in zones:
        rows = await db.readings.find({"zone_id": z["id"]}, {"_id": 0, "zone_id": 0}).sort("ts", -1).to_list(30)
        readings[z["id"]] = list(reversed(rows))
    meta = await get_meta()
    thresholds = {k: {kk: vv for kk, vv in v.items()} for k, v in THRESHOLDS.items()}
    return {"zones": zones, "alerts": unresolved + resolved, "reports": reports, "announcements": anns,
            "readings": readings, "thresholds": thresholds, "feed_paused": meta.get("feed_paused", False),
            "version": meta.get("version", 0), "server_time": now_iso(), "role": member["role"]}


@api.post("/sim/rock")
async def sim_rock(body: ZoneRef, member: dict = Depends(OPS)):
    zone = await get_zone(body.zone_id)
    base = dict(zone["sensor_base"])
    base["displacement_mm"] = round(base["displacement_mm"] + 9.5, 2)
    base["vibration_mm_s"] = round(base["vibration_mm_s"] + 7.5, 2)
    await audit("simulation_rock_movement", member, f"Simulated rock movement: displacement {base['displacement_mm']} mm, vibration {base['vibration_mm_s']} mm/s", zone["id"])
    events = await apply_base(zone, base)
    await bump_version()
    return {"zone_id": zone["id"], "sensors": base, "alerts": events}


@api.post("/sim/water")
async def sim_water(body: ZoneRef, member: dict = Depends(OPS)):
    zone = await get_zone(body.zone_id)
    base = dict(zone["sensor_base"])
    base["water_level_m"] = round(base["water_level_m"] + 1.6, 2)
    base["rainfall_mm_h"] = round(base["rainfall_mm_h"] + 65, 2)
    await audit("simulation_rising_water", member, f"Simulated rising water: level {base['water_level_m']} m, rainfall {base['rainfall_mm_h']} mm/h", zone["id"])
    events = await apply_base(zone, base)
    await bump_version()
    return {"zone_id": zone["id"], "sensors": base, "alerts": events}


RESET_LOCK = asyncio.Lock()


@api.post("/sim/reset")
async def sim_reset(member: dict = Depends(OPS)):
    async with RESET_LOCK:
        await _do_reset(member)
    return {"ok": True}


async def _do_reset(member: dict):
    await db.alerts.delete_many({})
    await db.reports.delete_many({})
    await db.announcements.delete_many({})
    await db.readings.delete_many({})
    await seed_zones(force=True)
    await db.meta.update_one({"key": "state"}, {"$set": {"feed_paused": False}}, upsert=True)
    for z in ZONE_SEED:
        await record_reading(z["id"], z["base"])
    await audit("simulation_reset", member, "Simulation reset: zones, sensors, alerts, reports and announcements restored to the initial demo state")
    await bump_version()


@api.post("/sim/feed")
async def sim_feed(body: FeedIn, member: dict = Depends(OPS)):
    await db.meta.update_one({"key": "state"}, {"$set": {"feed_paused": body.paused}}, upsert=True)
    await audit("sensor_feed_paused" if body.paused else "sensor_feed_resumed", member,
                "Simulated sensor feed paused (readings will go stale)" if body.paused else "Simulated sensor feed resumed")
    await bump_version()
    return {"feed_paused": body.paused}


@api.post("/sensors/reading")
async def manual_reading(body: ReadingIn, member: dict = Depends(OPS)):
    zone = await get_zone(body.zone_id)
    base = body.model_dump(exclude={"zone_id"})
    await audit("manual_test_reading", member, f"Test reading entered: {json.dumps(base)}", zone["id"])
    events = await apply_base(zone, base)
    await bump_version()
    return {"zone_id": zone["id"], "sensors": base, "alerts": events}


async def get_alert(alert_id: str) -> dict:
    alert = await db.alerts.find_one({"id": alert_id}, {"_id": 0})
    if not alert:
        raise HTTPException(status_code=404, detail="Alert not found")
    return alert


@api.post("/alerts/{alert_id}/ack")
async def ack_alert(alert_id: str, member: dict = Depends(OPS)):
    alert = await get_alert(alert_id)
    if alert["status"] != "active":
        raise HTTPException(status_code=409, detail=f"Alert is already {alert['status']}")
    t = now_iso()
    await db.alerts.update_one({"id": alert_id, "status": "active"},
                               {"$set": {"status": "acknowledged", "acknowledged_by": member.get("email"), "acknowledged_at": t}})
    await audit("alert_acknowledged", member, f"Acknowledged {alert['severity']} {alert['type']} alert", alert["zone_id"], alert_id)
    await bump_version()
    return {"id": alert_id, "status": "acknowledged", "acknowledged_at": t}


@api.post("/alerts/{alert_id}/resolve")
async def resolve_alert(alert_id: str, body: ResolveIn, member: dict = Depends(OPS)):
    alert = await get_alert(alert_id)
    if alert["status"] == "resolved":
        raise HTTPException(status_code=409, detail="Alert is already resolved")
    t = now_iso()
    await db.alerts.update_one({"id": alert_id}, {"$set": {"status": "resolved", "resolved_by": member.get("email"),
                                                           "resolved_at": t, "resolution_note": body.note.strip()}})
    await audit("alert_resolved", member, f"Resolved {alert['type']} alert: {body.note.strip()}", alert["zone_id"], alert_id)
    await bump_version()
    return {"id": alert_id, "status": "resolved", "resolved_at": t}


@api.post("/zones/{zone_id}/status")
async def set_zone_status(zone_id: str, body: ZoneStatusIn, member: dict = Depends(OPS)):
    zone = await get_zone(zone_id)
    old = zone["status"]
    if body.status == old:
        raise HTTPException(status_code=400, detail=f"Zone is already {old}")
    if (body.status == "CLOSED" or old == "CLOSED") and not body.confirm:
        raise HTTPException(status_code=400, detail="Confirmation is required to close or reopen a zone")
    if body.status == "CLOSED" and body.hazard_type == "none":
        raise HTTPException(status_code=422, detail="Choose the hazard type for the closure")
    if body.status != "CLOSED":
        blocking = await db.alerts.find({"zone_id": zone_id, "severity": "critical", "status": {"$ne": "resolved"}},
                                        {"_id": 0, "id": 1, "type": 1}).to_list(20)
        if blocking and (old == "CLOSED" or body.status == "GREEN"):
            kinds = ", ".join(sorted({b["type"].replace("_", "-") for b in blocking}))
            raise HTTPException(status_code=409, detail=f"Unresolved critical {kinds} alert in this zone. Resolve it after inspection before reopening.")
    hazard = body.hazard_type if body.status != "GREEN" else "none"
    t = now_iso()
    await db.zones.update_one({"id": zone_id}, {"$set": {
        "status": body.status, "hazard_type": hazard, "note": body.note.strip(),
        "status_changed_at": t, "status_changed_by": member.get("email")}})
    linked = ""
    if body.alert_id:
        await db.alerts.update_one({"id": body.alert_id, "zone_id": zone_id}, {"$set": {"closure_linked_at": t}})
        linked = " (linked to sensor alert)"
    action = "zone_closed" if body.status == "CLOSED" else "zone_reopened" if old == "CLOSED" else "zone_status_changed"
    await audit(action, member, f"{zone['name']}: {old} -> {body.status}, hazard {hazard}{linked}. {body.note.strip()}".strip(), zone_id, body.alert_id)
    await bump_version()
    return {"id": zone_id, "status": body.status, "previous": old, "hazard_type": hazard, "status_changed_at": t}


@api.post("/announcements")
async def create_announcement(body: AnnouncementIn, member: dict = Depends(OPS)):
    ids = [z["id"] for z in await db.zones.find({"id": {"$in": body.zone_ids}}, {"_id": 0, "id": 1}).to_list(50)]
    ann = {"id": str(uuid.uuid4()), "title": body.title.strip(), "message": body.message.strip(), "severity": body.severity,
           "zone_ids": ids, "active": True, "created_by": member.get("email"), "created_at": now_iso()}
    await db.announcements.insert_one(dict(ann))
    await audit("announcement_published", member, f"[{body.severity}] {ann['title']}", ref_id=ann["id"])
    await bump_version()
    return ann


@api.post("/announcements/{ann_id}/withdraw")
async def withdraw_announcement(ann_id: str, member: dict = Depends(OPS)):
    res = await db.announcements.update_one({"id": ann_id, "active": True}, {"$set": {"active": False}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="Active announcement not found")
    await audit("announcement_withdrawn", member, f"Withdrew announcement {ann_id}", ref_id=ann_id)
    await bump_version()
    return {"id": ann_id, "active": False}


@api.post("/ai/warning")
async def ai_warning(body: WarningIn, member: dict = Depends(OPS)):
    zone = await get_zone(body.zone_id)
    alert = await get_alert(body.alert_id) if body.alert_id else None
    facts = {
        "zone": zone["name"], "official_status": zone["status"], "hazard_type": zone.get("hazard_type"),
        "status_changed_at": zone.get("status_changed_at"), "official_note": zone.get("note"),
        "alert": ({"type": alert["type"], "severity": alert["severity"], "status": alert["status"],
                   "triggers": alert["triggers"], "time": alert["last_triggered_at"]} if alert else None),
    }
    prompt = (
        "Write a short public emergency warning for visitors at Courtallam Waterfalls using ONLY these verified facts:\n"
        f"{json.dumps(facts, ensure_ascii=False)}\n\n"
        "Requirements: calm but urgent; say which zone and what to do (move away / higher ground / follow authorised personnel / call 112); "
        "do not invent casualties, numbers or other zones; do not claim certainty about predictions; under 90 words.\n"
        "Output exactly two lines:\nTITLE: <max 10 words>\nMESSAGE: <the warning>"
    )
    chat = LlmChat(api_key=LLM_KEY, session_id=f"warning-{uuid.uuid4()}",
                   system_message="You draft official public safety warnings for park authorities. Facts only.").with_model(*LLM_MODEL)
    try:
        text = await chat.send_message(UserMessage(text=prompt))
    except Exception as e:
        logger.error(f"ai warning failed: {e}")
        raise HTTPException(status_code=502, detail="AI draft unavailable. Please write the warning manually.")
    title, message = "", ""
    for line in str(text).splitlines():
        if line.upper().startswith("TITLE:"):
            title = line.split(":", 1)[1].strip()
        elif line.upper().startswith("MESSAGE:"):
            message = line.split(":", 1)[1].strip()
        elif message:
            message += " " + line.strip()
    if not message:
        message = str(text).strip()
    await audit("ai_warning_drafted", member, f"AI warning drafted for {zone['name']}", zone["id"], body.alert_id)
    return {"title": (title or f"Warning: {zone['name']}")[:120], "message": message[:1500],
            "severity": "emergency" if zone["status"] == "CLOSED" or (alert and alert["severity"] == "critical") else "warning",
            "zone_ids": [zone["id"]]}


@api.get("/reports/{report_id}/photo")
async def report_photo(report_id: str, member: dict = Depends(VIEW)):
    rep = await db.reports.find_one({"id": report_id}, {"_id": 0})
    if not rep or not rep.get("photo_path"):
        raise HTTPException(status_code=404, detail="Photo not found")
    data, ctype = await run_in_threadpool(get_object, rep["photo_path"])
    return Response(content=data, media_type=rep.get("photo_type") or ctype)


@api.post("/reports/{report_id}/review")
async def review_report(report_id: str, member: dict = Depends(OPS)):
    res = await db.reports.update_one({"id": report_id, "status": "new"},
                                      {"$set": {"status": "reviewed", "reviewed_by": member.get("email"), "reviewed_at": now_iso()}})
    if res.matched_count == 0:
        raise HTTPException(status_code=404, detail="New report not found")
    rep = await db.reports.find_one({"id": report_id}, {"_id": 0})
    await audit("report_reviewed", member, f"Reviewed visitor {rep['hazard_type']} report", rep["zone_id"], report_id)
    await bump_version()
    return {"id": report_id, "status": "reviewed"}


@api.get("/audit")
async def get_audit(member: dict = Depends(VIEW), limit: int = Query(300, ge=1, le=1000),
                    zone_id: Optional[str] = None, action: Optional[str] = None):
    q = {}
    if zone_id:
        q["zone_id"] = zone_id
    if action:
        q["action"] = action
    return await db.audit.find(q, {"_id": 0}).sort("created_at", -1).to_list(limit)


@api.get("/users")
async def list_users(admin: dict = Depends(require_role("admin"))):
    people = await db.users.find(IN_ENV, {"_id": 0}).to_list(1000)
    return {"roles": [r for r in ROLES if RANK[r] <= RANK[admin["role"]]],
            "users": [{**p, "role": effective_role(p.get("role"))} for p in people]}


@api.patch("/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(require_role("admin"))):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(status_code=403, detail="Not allowed")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Not found")
    if (effective_role(target.get("role")) == "admin" and body.role != "admin"
            and await db.users.count_documents({"role": "admin", **IN_ENV}) <= 1):
        raise HTTPException(status_code=409, detail="Keep at least one admin")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    await audit("role_changed", admin, f"{target.get('email') or user_id}: {target.get('role')} -> {body.role}", ref_id=user_id)
    return {"user_id": user_id, "role": body.role}


# ---------------- Background simulated sensor feed ----------------
async def sensor_ticker():
    while True:
        await asyncio.sleep(10)
        try:
            meta = await get_meta()
            if meta.get("feed_paused"):
                continue
            t = now_iso()
            for z in await db.zones.find({}, {"_id": 0, "id": 1, "sensor_base": 1}).to_list(50):
                s = {k: round(max(0.0, v * (1 + random.uniform(-0.03, 0.03))), 2) for k, v in z["sensor_base"].items()}
                await db.zones.update_one({"id": z["id"]}, {"$set": {"sensors": s, "sensors_updated_at": t}})
                await db.readings.insert_one({"zone_id": z["id"], "ts": t, **s})
            cutoff = (datetime.now(timezone.utc) - timedelta(minutes=30)).isoformat()
            await db.readings.delete_many({"ts": {"$lt": cutoff}})
        except Exception as e:
            logger.error(f"ticker error: {e}")


@app.on_event("startup")
async def startup():
    await db.zones.create_index("id", unique=True)
    await db.alerts.create_index([("zone_id", 1), ("type", 1), ("status", 1)])
    await db.readings.create_index([("zone_id", 1), ("ts", -1)])
    await db.audit.create_index("created_at")
    await db.users.create_index("user_id", unique=True)
    await seed_zones()
    await db.meta.update_one({"key": "state"}, {"$setOnInsert": {"version": 1, "feed_paused": False}}, upsert=True)
    for old, new in RETIRED_ROLES.items():
        await db.users.update_many({"role": old}, {"$set": {"role": new}})
    asyncio.create_task(sensor_ticker())
    try:
        await run_in_threadpool(init_storage)
    except Exception as e:
        logger.error(f"Storage init failed: {e}")


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()


app.include_router(api)
app.include_router(clerk_router)
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get("CORS_ORIGINS", "*").split(","),
    allow_methods=["*"],
    allow_headers=["*"],
)
