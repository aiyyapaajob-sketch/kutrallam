import { useCallback, useMemo, useState } from "react";
import { UserButton } from "@clerk/react";
import { ShieldAlert, LayoutDashboard, Flag, Megaphone, ScrollText, Users, QrCode, Radio, WifiOff, FlaskConical, AlertOctagon } from "lucide-react";
import { API, fmtTime } from "@/lib/api";
import { useLiveState } from "@/hooks/useLiveState";
import { useAuthApi } from "./useAuthApi";
import { ZoneBoard } from "./ZoneBoard";
import { StatusDialog } from "./StatusDialog";
import { AlertsPanel } from "./AlertsPanel";
import { SimControls } from "./SimControls";
import { SensorPanel } from "./SensorPanel";
import { AnnouncementsView } from "./AnnouncementsView";
import { ReportsView } from "./ReportsView";
import { AuditView } from "./AuditView";
import { UsersView } from "./UsersView";
import { QrView } from "./QrView";

const TABS = [
  { id: "overview", label: "Overview", icon: LayoutDashboard },
  { id: "reports", label: "Visitor reports", icon: Flag },
  { id: "announcements", label: "Announcements", icon: Megaphone },
  { id: "audit", label: "Audit history", icon: ScrollText },
  { id: "users", label: "Users & roles", icon: Users, admin: true },
  { id: "qr", label: "Visitor QR", icon: QrCode },
];

const TopBar = ({ live, lastSync, state, now }) => {
  const newest = Math.max(0, ...(state?.zones || []).map((z) => new Date(z.sensors_updated_at).getTime()));
  const stale = state && (state.feed_paused || now - newest > 30000);
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="authority-topbar">
      {live ? (
        <span data-testid="authority-connection-status" data-state="live" className="inline-flex items-center gap-1.5 rounded-full bg-emerald-100 text-emerald-900 px-3 py-1 text-xs font-bold">
          <Radio className="h-3.5 w-3.5 rg-blink" /> LIVE · synced {fmtTime(lastSync ? new Date(lastSync).toISOString() : null)}
        </span>
      ) : (
        <span data-testid="authority-connection-status" data-state="offline" className="inline-flex items-center gap-1.5 rounded-full bg-red-600 text-white px-3 py-1 text-xs font-bold">
          <WifiOff className="h-3.5 w-3.5" /> CONNECTION LOST — data below is from {fmtTime(lastSync ? new Date(lastSync).toISOString() : null)}, NOT current
        </span>
      )}
      <span data-testid="sensor-feed-status" data-state={stale ? "stale" : "ok"} className={`rounded-full px-3 py-1 text-xs font-bold ${stale ? "bg-amber-400 text-amber-950" : "bg-slate-200 text-slate-800"}`}>
        {stale ? (state.feed_paused ? "SENSOR FEED PAUSED — readings stale" : "SENSOR DATA UNAVAILABLE — readings stale") : `Sensor feed OK · ${fmtTime(newest ? new Date(newest).toISOString() : null)}`}
      </span>
      <span className="rounded-full bg-[#0B1B3A] text-[#FACC15] px-3 py-1 text-xs font-bold inline-flex items-center gap-1"><FlaskConical className="h-3.5 w-3.5" /> SIMULATED DATA</span>
    </div>
  );
};

const CriticalBanner = ({ alerts }) => {
  const crit = alerts.filter((a) => a.status === "active" && a.severity === "critical");
  if (!crit.length) return null;
  return (
    <div data-testid="authority-critical-banner" className="rounded-2xl bg-[#B91C1C] text-white p-4 rg-pulse flex items-start gap-3">
      <AlertOctagon className="h-8 w-8 shrink-0" />
      <div>
        <p className="font-display text-xl font-extrabold">{crit.length} UNACKNOWLEDGED CRITICAL ALERT{crit.length > 1 ? "S" : ""}</p>
        <p className="text-sm text-red-100">{crit.map((a) => `${a.type === "rockfall" ? "ROCKFALL" : "FLASH FLOOD"} — ${a.zone_name}`).join(" · ")}</p>
      </div>
    </div>
  );
};

export default function Dashboard({ me }) {
  const api = useAuthApi();
  const [tab, setTab] = useState("overview");
  const [statusReq, setStatusReq] = useState(null);
  const [draftReq, setDraftReq] = useState(null);
  const [focusZone, setFocusZone] = useState("main-falls");
  const fetcher = useCallback(() => api.get("/authority/state"), [api]);
  const { data: state, lastSync, live, refresh, now } = useLiveState(fetcher, { pollMs: 5000, staleMs: 15000, streamUrl: `${API}/public/stream` });
  const canOperate = me.role === "admin" || me.role === "operator";
  const alerts = useMemo(() => state?.alerts || [], [state]);

  const ctx = {
    state, api, canOperate, refresh, alerts,
    openStatus: (zone, target, alert) => setStatusReq({ zone, target, alert }),
    draftFromAlert: (alert) => { setDraftReq({ zone_id: alert.zone_id, alert_id: alert.id, t: Date.now() }); setTab("announcements"); },
  };

  return (
    <div className="min-h-screen bg-slate-100 lg:flex" data-testid="authority-dashboard">
      <aside className="lg:w-60 lg:min-h-screen bg-[#0B1B3A] text-white lg:fixed lg:inset-y-0 flex lg:flex-col z-20">
        <div className="p-4 lg:p-5 flex items-center gap-2 shrink-0">
          <ShieldAlert className="h-7 w-7 text-[#FACC15]" />
          <div className="hidden sm:block">
            <p className="font-display font-bold leading-none">RockGuard AI</p>
            <p className="text-[11px] text-slate-400">Authority console</p>
          </div>
        </div>
        <nav className="flex lg:flex-col gap-1 px-2 overflow-x-auto flex-1">
          {TABS.filter((x) => !x.admin || me.role === "admin").map((x) => (
            <button key={x.id} data-testid={`nav-${x.id}`} onClick={() => setTab(x.id)}
              className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold whitespace-nowrap transition-colors ${tab === x.id ? "bg-white/15 text-white" : "text-slate-300 hover:bg-white/5"}`}>
              <x.icon className="h-4 w-4" /> <span className="hidden sm:inline">{x.label}</span>
            </button>
          ))}
        </nav>
        <div className="p-3 lg:p-4 flex items-center gap-2 border-l lg:border-l-0 lg:border-t border-white/10 shrink-0">
          <UserButton />
          <div className="hidden lg:block min-w-0">
            <p className="text-xs truncate" data-testid="authority-user-email">{me.email}</p>
            <p className="text-[11px] uppercase font-bold text-[#FACC15]" data-testid="authority-user-role">{me.role}</p>
          </div>
        </div>
      </aside>

      <main className="flex-1 lg:ml-60 p-4 lg:p-8 space-y-5 min-w-0">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl lg:text-3xl font-bold text-[#0B1B3A]">{TABS.find((x) => x.id === tab)?.label}</h1>
            <p className="text-sm text-slate-500">Courtallam Waterfalls · {me.role === "viewer" ? "read-only access" : "authorised operator controls enabled"}</p>
          </div>
          <TopBar live={live} lastSync={lastSync} state={state} now={now} />
        </div>
        {!state && <div className="text-slate-500" data-testid="authority-state-loading">Loading live data…</div>}
        {state && (
          <>
            <CriticalBanner alerts={alerts} />
            {tab === "overview" && (
              <div className="grid xl:grid-cols-12 gap-5">
                <div className="xl:col-span-8 space-y-5 min-w-0">
                  <ZoneBoard ctx={ctx} focusZone={focusZone} setFocusZone={setFocusZone} />
                  <SensorPanel state={state} zoneId={focusZone} setZoneId={setFocusZone} />
                </div>
                <div className="xl:col-span-4 space-y-5 min-w-0">
                  <AlertsPanel ctx={ctx} />
                  <SimControls ctx={ctx} focusZone={focusZone} setFocusZone={setFocusZone} />
                </div>
              </div>
            )}
            {tab === "reports" && <ReportsView ctx={ctx} />}
            {tab === "announcements" && <AnnouncementsView ctx={ctx} draftReq={draftReq} />}
            {tab === "audit" && <AuditView api={api} version={state.version} zones={state.zones} />}
            {tab === "users" && me.role === "admin" && <UsersView api={api} />}
            {tab === "qr" && <QrView />}
          </>
        )}
        <p className="text-xs text-slate-500 pt-4" data-testid="authority-disclaimer">
          Hackathon prototype. All sensor readings and thresholds are SIMULATED and illustrative. This system does not predict, prevent or guarantee detection of rockfalls or floods. Real deployment requires physical sensors, qualified geotechnical assessment, validated thresholds, reliable communications, field testing and coordination with authorised safety authorities.
        </p>
      </main>
      {statusReq && <StatusDialog req={statusReq} ctx={ctx} onClose={() => setStatusReq(null)} />}
    </div>
  );
}
