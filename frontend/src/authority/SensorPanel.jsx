import { LineChart, Line, ResponsiveContainer, ReferenceLine, YAxis, Tooltip } from "recharts";
import { fmtDateTime } from "@/lib/api";

const CARDS = [
  ["displacement_mm", "Rock displacement", "mm", "rock-displacement", "#7C2D12"],
  ["vibration_mm_s", "Ground vibration", "mm/s", "ground-vibration", "#9A3412"],
  ["rainfall_mm_h", "Rainfall", "mm/h", "rainfall", "#0369A1"],
  ["water_level_m", "Water level", "m", "water-level", "#1D4ED8"],
];

export const SensorPanel = ({ state, zoneId, setZoneId }) => {
  const zone = state.zones.find((z) => z.id === zoneId) || state.zones[0];
  const rows = state.readings[zone.id] || [];
  const age = Date.now() - new Date(zone.sensors_updated_at).getTime();
  const stale = state.feed_paused || age > 30000;
  return (
    <section className="bg-white rounded-2xl border shadow-sm" data-testid="sensor-panel">
      <div className="px-5 py-4 border-b flex flex-wrap items-center gap-3 justify-between">
        <div>
          <h2 className="font-display font-bold text-lg text-[#0B1B3A]">Sensor readings · {zone.name}</h2>
          <p className="text-xs text-slate-500">SIMULATED data · illustrative thresholds · last reading {fmtDateTime(zone.sensors_updated_at)}</p>
        </div>
        <div className="flex gap-1 flex-wrap">
          {state.zones.map((z) => (
            <button key={z.id} data-testid={`sensor-zone-tab-${z.id}`} onClick={() => setZoneId(z.id)}
              className={`h-8 px-2.5 rounded-lg text-xs font-bold ${z.id === zone.id ? "bg-[#0B1B3A] text-white" : "bg-slate-100"}`}>{z.name.split(" (")[0]}</button>
          ))}
        </div>
      </div>
      {stale && <p data-testid="sensor-stale-warning" className="mx-5 mt-4 rounded-lg bg-amber-100 text-amber-950 text-sm font-semibold px-3 py-2">Sensor data unavailable — values below are the last received and may be outdated.</p>}
      <div className="p-5 grid sm:grid-cols-2 gap-4">
        {CARDS.map(([k, label, unit, tid, color]) => {
          const th = state.thresholds[k];
          const v = zone.sensors[k];
          const lvl = v >= th.critical ? "CRITICAL" : v >= th.high ? "HIGH" : "NORMAL";
          return (
            <div key={k} data-testid={`sensor-card-${tid}`} data-level={lvl} className={`rounded-xl border-2 p-4 ${lvl === "CRITICAL" ? "border-red-500" : lvl === "HIGH" ? "border-amber-400" : "border-slate-200"}`}>
              <div className="flex items-center justify-between">
                <p className="text-sm font-semibold text-slate-600">{label}</p>
                <span className="text-[10px] font-bold rounded bg-[#0B1B3A] text-[#FACC15] px-1.5 py-0.5">SIMULATED</span>
              </div>
              <div className="flex items-end gap-2 mt-1">
                <p className={`font-mono-num text-3xl font-bold ${stale ? "text-slate-400" : ""}`}>{v}</p>
                <p className="text-sm text-slate-500 mb-1">{unit}</p>
                <span className={`ms-auto text-[11px] font-extrabold rounded px-1.5 py-0.5 ${lvl === "CRITICAL" ? "bg-red-600 text-white" : lvl === "HIGH" ? "bg-amber-300" : "bg-emerald-100 text-emerald-900"}`}>{lvl}</span>
              </div>
              <p className="text-[11px] text-slate-500">High ≥ {th.high} · Critical ≥ {th.critical} {unit}</p>
              <div className="h-20 mt-2">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={rows}>
                    <YAxis hide domain={[0, (max) => Math.max(max, th.critical) * 1.15]} />
                    <Tooltip formatter={(val) => `${val} ${unit}`} labelFormatter={() => ""} />
                    <ReferenceLine y={th.high} stroke="#F59E0B" strokeDasharray="4 3" />
                    <ReferenceLine y={th.critical} stroke="#DC2626" strokeDasharray="4 3" />
                    <Line type="monotone" dataKey={k} stroke={color} strokeWidth={2} dot={false} isAnimationActive={false} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
};
