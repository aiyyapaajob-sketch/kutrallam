import { Mountain, Waves, Flag } from "lucide-react";
import { StatusPill } from "@/components/StatusPill";
import { fmtDateTime } from "@/lib/api";

const SENSOR_KEYS = [
  ["displacement_mm", "Disp", "mm"],
  ["vibration_mm_s", "Vib", "mm/s"],
  ["rainfall_mm_h", "Rain", "mm/h"],
  ["water_level_m", "Water", "m"],
];

const levelClass = (v, th) => (v >= th.critical ? "bg-red-600 text-white" : v >= th.high ? "bg-amber-300 text-amber-950" : "bg-slate-100 text-slate-800");

const Controls = ({ zone, ctx }) => {
  const btn = "h-9 px-3 rounded-lg text-xs font-bold border-2 transition-colors disabled:opacity-40 disabled:cursor-not-allowed";
  const opts = [
    ["GREEN", "Safe", "border-emerald-600 text-emerald-800 hover:bg-emerald-50", "green"],
    ["CAUTION", "Caution", "border-amber-500 text-amber-900 hover:bg-amber-50", "caution"],
    ["CLOSED", "Close", "border-red-600 text-red-700 hover:bg-red-50", "closed"],
  ];
  return (
    <div className="flex gap-1.5">
      {opts.map(([st, label, cls, id]) => (
        <button key={st} data-testid={`zone-${zone.id}-set-${id}`} disabled={!ctx.canOperate || zone.status === st}
          onClick={() => ctx.openStatus(zone, st, null)} className={`${btn} ${cls}`}>
          {label}
        </button>
      ))}
    </div>
  );
};

export const ZoneBoard = ({ ctx, focusZone, setFocusZone }) => {
  const { state, alerts } = ctx;
  const th = state.thresholds;
  return (
    <section className="bg-white rounded-2xl border shadow-sm" data-testid="zone-board">
      <div className="px-5 py-4 border-b flex items-center justify-between">
        <h2 className="font-display font-bold text-lg text-[#0B1B3A]">Designated zones</h2>
        <span className="text-xs text-slate-500">Sensor values: latest SIMULATED readings</span>
      </div>
      <div className="divide-y">
        {state.zones.map((z) => {
          const za = alerts.filter((a) => a.zone_id === z.id && a.status !== "resolved");
          const newReports = state.reports.filter((r) => r.zone_id === z.id && r.status === "new").length;
          return (
            <div key={z.id} data-testid={`authority-zone-row-${z.id}`} data-status={z.status}
              className={`px-5 py-4 grid md:grid-cols-[1.4fr_1.6fr_auto] gap-3 items-center cursor-pointer transition-colors ${focusZone === z.id ? "bg-sky-50/70" : "hover:bg-slate-50"}`}
              onClick={() => setFocusZone(z.id)}>
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <p className="font-display font-bold text-[#0B1B3A]">{z.name}</p>
                  <StatusPill status={z.status} size="sm" testId={`authority-zone-status-${z.id}`} />
                </div>
                <p className="text-xs text-slate-500 mt-1">
                  {z.status !== "GREEN" && z.hazard_type !== "none" ? `${z.hazard_type.replace("_", "-")} · ` : ""}since {fmtDateTime(z.status_changed_at)} · by {z.status_changed_by}
                </p>
                <div className="flex gap-1.5 mt-1.5 flex-wrap">
                  {za.map((a) => (
                    <span key={a.id} className={`inline-flex items-center gap-1 text-[11px] font-bold rounded px-1.5 py-0.5 ${a.severity === "critical" ? "bg-red-600 text-white" : "bg-amber-300 text-amber-950"}`}>
                      {a.type === "rockfall" ? <Mountain className="h-3 w-3" /> : <Waves className="h-3 w-3" />} {a.severity} · {a.status}
                    </span>
                  ))}
                  {newReports > 0 && <span className="inline-flex items-center gap-1 text-[11px] font-bold rounded px-1.5 py-0.5 bg-sky-100 text-sky-900" data-testid={`zone-report-count-${z.id}`}><Flag className="h-3 w-3" /> {newReports} new report{newReports > 1 ? "s" : ""}</span>}
                </div>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {SENSOR_KEYS.map(([k, label, unit]) => (
                  <div key={k} className={`rounded-lg px-2 py-1.5 ${levelClass(z.sensors[k], th[k])}`}>
                    <p className="text-[10px] font-semibold opacity-80">{label}</p>
                    <p className="font-mono-num text-sm font-bold" data-testid={`zone-${z.id}-${k}`}>{z.sensors[k]}<span className="text-[10px] ms-0.5">{unit}</span></p>
                  </div>
                ))}
              </div>
              <div onClick={(e) => e.stopPropagation()}><Controls zone={z} ctx={ctx} /></div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
