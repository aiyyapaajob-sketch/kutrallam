import { useState } from "react";
import { toast } from "sonner";
import { Mountain, Waves, Check, CircleCheckBig, OctagonX, Sparkles, Repeat } from "lucide-react";
import { errMsg, fmtDateTime } from "@/lib/api";

const AlertCard = ({ a, ctx }) => {
  const [resolving, setResolving] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const critical = a.severity === "critical";
  const zone = ctx.state.zones.find((z) => z.id === a.zone_id);

  const act = async (fn, ok) => {
    setBusy(true);
    try {
      await fn();
      toast.success(ok);
      await ctx.refresh();
      setResolving(false);
    } catch (e) {
      toast.error(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div data-testid={`alert-card-${a.id}`} data-severity={a.severity} data-status={a.status} data-type={a.type}
      className={`rounded-xl border-2 p-3 ${a.status === "resolved" ? "border-slate-200 bg-slate-50 opacity-70" : critical ? "border-red-500 bg-red-50" : "border-amber-400 bg-amber-50"}`}>
      <div className="flex items-center gap-2 flex-wrap">
        {a.type === "rockfall" ? <Mountain className="h-5 w-5" /> : <Waves className="h-5 w-5" />}
        <span className="font-display font-bold">{a.type === "rockfall" ? "ROCKFALL" : "FLASH FLOOD"}</span>
        <span className={`text-[11px] font-extrabold rounded px-1.5 py-0.5 ${critical ? "bg-red-600 text-white" : "bg-amber-400 text-amber-950"}`}>{a.severity.toUpperCase()}</span>
        <span className="text-[11px] font-bold rounded px-1.5 py-0.5 bg-white border" data-testid={`alert-status-${a.id}`}>{a.status.toUpperCase()}</span>
        {a.occurrences > 1 && <span className="text-[11px] font-bold inline-flex items-center gap-0.5" data-testid={`alert-occurrences-${a.id}`}><Repeat className="h-3 w-3" />×{a.occurrences}</span>}
      </div>
      <p className="text-sm font-semibold mt-1">{a.zone_name} · zone now <span data-testid={`alert-zone-status-${a.id}`}>{zone?.status}</span></p>
      <p className="text-xs text-slate-600 font-mono-num">First {fmtDateTime(a.created_at)} · last {fmtDateTime(a.last_triggered_at)}</p>
      <ul className="text-xs mt-1 list-disc ps-4">{a.triggers.map((x) => <li key={x}>{x}</li>)}</ul>
      <p className="text-xs mt-2"><b>Recommended response:</b> {a.recommended_response}</p>
      {a.acknowledged_by && <p className="text-[11px] mt-1 text-slate-600">Acknowledged by {a.acknowledged_by} at {fmtDateTime(a.acknowledged_at)}</p>}
      {a.resolved_by && <p className="text-[11px] mt-1 text-slate-600">Resolved by {a.resolved_by} at {fmtDateTime(a.resolved_at)} — {a.resolution_note}</p>}
      {a.status !== "resolved" && ctx.canOperate && (
        <div className="flex flex-wrap gap-1.5 mt-3">
          {a.status === "active" && (
            <button data-testid={`alert-ack-${a.id}`} disabled={busy} onClick={() => act(() => ctx.api.post(`/alerts/${a.id}/ack`), "Alert acknowledged")}
              className="h-8 px-3 rounded-lg bg-[#0B1B3A] text-white text-xs font-bold inline-flex items-center gap-1"><Check className="h-3.5 w-3.5" /> Acknowledge</button>
          )}
          {zone?.status !== "CLOSED" && (
            <button data-testid={`alert-close-zone-${a.id}`} onClick={() => ctx.openStatus(zone, "CLOSED", a)}
              className="h-8 px-3 rounded-lg bg-red-600 text-white text-xs font-bold inline-flex items-center gap-1"><OctagonX className="h-3.5 w-3.5" /> Close zone</button>
          )}
          <button data-testid={`alert-draft-${a.id}`} onClick={() => ctx.draftFromAlert(a)}
            className="h-8 px-3 rounded-lg border-2 border-[#0B1B3A] text-xs font-bold inline-flex items-center gap-1"><Sparkles className="h-3.5 w-3.5" /> AI warning</button>
          <button data-testid={`alert-resolve-${a.id}`} onClick={() => setResolving((r) => !r)}
            className="h-8 px-3 rounded-lg border text-xs font-bold inline-flex items-center gap-1"><CircleCheckBig className="h-3.5 w-3.5" /> Resolve</button>
        </div>
      )}
      {resolving && (
        <div className="mt-2 flex gap-1.5">
          <input data-testid={`alert-resolve-note-${a.id}`} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Inspection note (required)" className="flex-1 h-8 rounded-lg border px-2 text-xs" />
          <button data-testid={`alert-resolve-submit-${a.id}`} disabled={busy || note.trim().length < 3}
            onClick={() => act(() => ctx.api.post(`/alerts/${a.id}/resolve`, { note }), "Alert resolved")}
            className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold disabled:opacity-50">Confirm</button>
        </div>
      )}
    </div>
  );
};

export const AlertsPanel = ({ ctx }) => {
  const order = { critical: 0, high: 1 };
  const open = ctx.alerts.filter((a) => a.status !== "resolved").sort((a, b) => order[a.severity] - order[b.severity] || (a.status === "active" ? -1 : 1));
  const resolved = ctx.alerts.filter((a) => a.status === "resolved").slice(0, 5);
  return (
    <section className="bg-white rounded-2xl border shadow-sm" data-testid="alerts-panel">
      <div className="px-5 py-4 border-b flex items-center justify-between">
        <h2 className="font-display font-bold text-lg text-[#0B1B3A]">Alerts</h2>
        <span className="text-xs font-bold rounded-full bg-slate-100 px-2 py-0.5" data-testid="alerts-open-count">{open.length} open</span>
      </div>
      <div className="p-4 space-y-3 max-h-[640px] overflow-y-auto">
        {open.length === 0 && <p className="text-sm text-slate-500" data-testid="alerts-empty">No open alerts. Thresholds not crossed.</p>}
        {open.map((a) => <AlertCard key={a.id} a={a} ctx={ctx} />)}
        {resolved.length > 0 && <p className="text-xs font-bold text-slate-500 pt-2">Recently resolved</p>}
        {resolved.map((a) => <AlertCard key={a.id} a={a} ctx={ctx} />)}
      </div>
    </section>
  );
};
