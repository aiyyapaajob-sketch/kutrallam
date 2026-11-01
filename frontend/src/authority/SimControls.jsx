import { useState } from "react";
import { toast } from "sonner";
import { Mountain, Waves, RotateCcw, Pause, Play } from "lucide-react";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { errMsg } from "@/lib/api";

const FIELDS = [
  ["displacement_mm", "Displacement (mm)"],
  ["vibration_mm_s", "Vibration (mm/s)"],
  ["rainfall_mm_h", "Rainfall (mm/h)"],
  ["water_level_m", "Water level (m)"],
];

const MAX = { displacement_mm: 500, vibration_mm_s: 200, rainfall_mm_h: 500, water_level_m: 15 };

const ManualReading = ({ ctx, zoneId }) => {
  const [vals, setVals] = useState({ displacement_mm: "", vibration_mm_s: "", rainfall_mm_h: "", water_level_m: "" });
  const [error, setError] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    setError("");
    const body = { zone_id: zoneId };
    for (const [k, label] of FIELDS) {
      if (vals[k] === "" || Number.isNaN(Number(vals[k]))) return setError(`${label} must be a number`);
      if (Number(vals[k]) < 0 || Number(vals[k]) > MAX[k]) return setError(`${label} must be between 0 and ${MAX[k]}`);
      body[k] = Number(vals[k]);
    }
    try {
      const r = await ctx.api.post("/sensors/reading", body);
      toast.success(r.alerts.length ? "Reading saved — threshold crossed, alert raised" : "Reading saved");
      ctx.refresh();
    } catch (err) {
      setError(FIELDS.reduce((s, [k, label]) => s.replaceAll(k, label), errMsg(err, "Reading rejected")));
    }
  };
  return (
    <form onSubmit={submit} className="space-y-2" data-testid="manual-reading-form" noValidate>
      <p className="text-xs font-bold text-slate-500 uppercase">Enter a test reading (validated)</p>
      <div className="grid grid-cols-2 gap-2">
        {FIELDS.map(([k, label]) => (
          <label key={k} className="text-[11px] font-semibold">{label}
            <input data-testid={`manual-${k}`} inputMode="decimal" value={vals[k]} onChange={(e) => setVals({ ...vals, [k]: e.target.value })} className="mt-0.5 w-full h-9 rounded-lg border px-2 text-sm font-mono-num" />
          </label>
        ))}
      </div>
      {error && <p data-testid="manual-reading-error" className="text-xs text-red-700 font-semibold">{error}</p>}
      <button data-testid="manual-reading-submit" disabled={!ctx.canOperate} className="w-full h-9 rounded-lg border-2 border-[#0B1B3A] text-sm font-bold disabled:opacity-40">Submit reading</button>
    </form>
  );
};

export const SimControls = ({ ctx, focusZone, setFocusZone }) => {
  const [busy, setBusy] = useState("");
  const [resetOpen, setResetOpen] = useState(false);
  const run = async (key, fn, ok) => {
    setBusy(key);
    try {
      const r = await fn();
      toast.success(typeof ok === "function" ? ok(r) : ok);
      await ctx.refresh();
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy("");
    }
  };
  const alertMsg = (r) => (r.alerts?.length ? `Alert ${r.alerts.some((a) => a.repeated) ? "re-triggered" : "raised"} for ${focusZone}` : "Readings updated");
  const dis = !ctx.canOperate || Boolean(busy);
  return (
    <section className="bg-white rounded-2xl border shadow-sm" data-testid="sim-controls">
      <div className="px-5 py-4 border-b">
        <h2 className="font-display font-bold text-lg text-[#0B1B3A]">Demonstration controls</h2>
        <p className="text-xs text-slate-500">Generates SIMULATED sensor readings for the selected zone.</p>
      </div>
      <div className="p-4 space-y-3">
        <select data-testid="sim-zone-select" value={focusZone} onChange={(e) => setFocusZone(e.target.value)} className="w-full h-10 rounded-lg border px-2 text-sm">
          {ctx.state.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </select>
        <button data-testid="demo-simulate-rock-movement-btn" disabled={dis} onClick={() => run("rock", () => ctx.api.post("/sim/rock", { zone_id: focusZone }), alertMsg)}
          className="w-full h-11 rounded-xl bg-[#7C2D12] text-white font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40"><Mountain className="h-4 w-4" /> Simulate Rock Movement</button>
        <button data-testid="demo-simulate-water-surge-btn" disabled={dis} onClick={() => run("water", () => ctx.api.post("/sim/water", { zone_id: focusZone }), alertMsg)}
          className="w-full h-11 rounded-xl bg-[#0369A1] text-white font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40"><Waves className="h-4 w-4" /> Simulate Rising Water</button>
        <div className="grid grid-cols-2 gap-2">
          <button data-testid="demo-reset-sim-btn" disabled={dis} onClick={() => setResetOpen(true)}
            className="h-10 rounded-xl border-2 border-slate-300 font-bold text-sm inline-flex items-center justify-center gap-1 disabled:opacity-40"><RotateCcw className="h-4 w-4" /> Reset Simulation</button>
          <button data-testid="feed-toggle-btn" disabled={dis} onClick={() => run("feed", () => ctx.api.post("/sim/feed", { paused: !ctx.state.feed_paused }), ctx.state.feed_paused ? "Sensor feed resumed" : "Sensor feed paused")}
            className="h-10 rounded-xl border-2 border-slate-300 font-bold text-sm inline-flex items-center justify-center gap-1 disabled:opacity-40">
            {ctx.state.feed_paused ? <><Play className="h-4 w-4" /> Resume feed</> : <><Pause className="h-4 w-4" /> Pause feed</>}
          </button>
        </div>
        <ManualReading ctx={ctx} zoneId={focusZone} />
      </div>
      <AlertDialog open={resetOpen} onOpenChange={setResetOpen}>
        <AlertDialogContent data-testid="reset-confirm-dialog">
          <AlertDialogHeader>
            <AlertDialogTitle>Reset the simulation?</AlertDialogTitle>
            <AlertDialogDescription>All zones, sensor readings, alerts, visitor reports and announcements return to the initial demo state. The audit history is kept.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="reset-cancel-btn">Cancel</AlertDialogCancel>
            <AlertDialogAction data-testid="reset-confirm-btn" onClick={() => run("reset", () => ctx.api.post("/sim/reset"), "Simulation reset")}>Reset</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
};
