import { useState } from "react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { StatusPill } from "@/components/StatusPill";
import { errMsg } from "@/lib/api";

export const StatusDialog = ({ req, ctx, onClose }) => {
  const { zone, target, alert } = req;
  const zoneAlerts = ctx.alerts.filter((a) => a.zone_id === zone.id && a.status !== "resolved");
  const [hazard, setHazard] = useState(alert?.type || zoneAlerts[0]?.type || (target === "GREEN" ? "none" : "other"));
  const [alertId, setAlertId] = useState(alert?.id || zoneAlerts[0]?.id || "");
  const [note, setNote] = useState(target === "CLOSED" ? "Zone closed by authorities. Move away and follow authorised personnel." : "");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const needsConfirm = target === "CLOSED" || zone.status === "CLOSED";
  const reopening = zone.status === "CLOSED" && target !== "CLOSED";
  const th = ctx.state.thresholds;
  const overCritical = target !== "CLOSED" ? Object.keys(th).filter((k) => zone.sensors[k] >= th[k].critical).map((k) => th[k].label) : [];

  const submit = async () => {
    setError("");
    if (needsConfirm && !confirmed) return setError("Tick the confirmation box first.");
    if (target === "CLOSED" && hazard === "none") return setError("Choose the hazard type.");
    setBusy(true);
    try {
      await ctx.api.post(`/zones/${zone.id}/status`, { status: target, hazard_type: target === "GREEN" ? "none" : hazard, note, confirm: confirmed, alert_id: alertId || null });
      toast.success(`${zone.name} is now ${target}`);
      await ctx.refresh();
      onClose();
    } catch (e) {
      setError(errMsg(e, "Status change failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg" data-testid="zone-status-dialog">
        <DialogHeader>
          <DialogTitle className="font-display text-xl">
            {target === "CLOSED" ? "Close zone" : reopening ? "Reopen zone" : "Change zone status"}: {zone.name}
          </DialogTitle>
          <DialogDescription className="flex items-center gap-2 pt-1">
            <StatusPill status={zone.status} size="sm" /> → <StatusPill status={target} size="sm" testId="status-dialog-target" />
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          {target !== "GREEN" && (
            <label className="block text-sm font-semibold">Hazard type {target === "CLOSED" && "*"}
              <select data-testid="status-hazard-select" value={hazard} onChange={(e) => setHazard(e.target.value)} className="mt-1 w-full h-10 rounded-lg border px-2 font-normal">
                {target === "CAUTION" && <option value="none">None specified</option>}
                <option value="rockfall">Rockfall</option>
                <option value="flash_flood">Flash flood</option>
                <option value="other">Other hazard</option>
              </select>
            </label>
          )}
          {zoneAlerts.length > 0 && (
            <label className="block text-sm font-semibold">Link to sensor alert
              <select data-testid="status-alert-select" value={alertId} onChange={(e) => setAlertId(e.target.value)} className="mt-1 w-full h-10 rounded-lg border px-2 font-normal">
                <option value="">No linked alert (manual decision)</option>
                {zoneAlerts.map((a) => <option key={a.id} value={a.id}>{a.severity.toUpperCase()} {a.type} · {a.status}</option>)}
              </select>
            </label>
          )}
          <label className="block text-sm font-semibold">Public message shown to visitors (optional)
            <textarea data-testid="status-note-input" value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} className="mt-1 w-full rounded-lg border p-2 font-normal" />
          </label>
          {needsConfirm && (
            <label className={`flex gap-3 items-start rounded-xl p-3 border-2 ${target === "CLOSED" ? "border-red-500 bg-red-50" : "border-emerald-500 bg-emerald-50"}`}>
              <input type="checkbox" data-testid="status-confirm-checkbox" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} className="mt-1 h-5 w-5" />
              <span className="text-sm font-semibold">
                {target === "CLOSED"
                  ? `I confirm ${zone.name} must be CLOSED. Visitors will immediately see a red emergency warning. Other zones are not affected.`
                  : `I confirm ${zone.name} has been inspected and is safe to reopen as ${target}.`}
              </span>
            </label>
          )}
          {overCritical.length > 0 && (
            <p data-testid="status-dialog-sensor-warning" className="rounded-lg bg-amber-100 border border-amber-400 text-amber-950 p-3 text-sm font-semibold">
              Warning: latest simulated readings are still above the critical threshold ({overCritical.join(", ")}). Only proceed if an on-site inspection confirms it is safe.
            </p>
          )}
          {error && <p data-testid="status-dialog-error" className="rounded-lg bg-red-50 border border-red-300 text-red-800 p-3 text-sm font-semibold">{error}</p>}
          <div className="flex justify-end gap-2">
            <button onClick={onClose} data-testid="status-cancel-btn" className="h-10 px-4 rounded-lg border font-semibold">Cancel</button>
            <button onClick={submit} disabled={busy} data-testid="status-confirm-submit"
              className={`h-10 px-5 rounded-lg font-bold text-white disabled:opacity-50 ${target === "CLOSED" ? "bg-red-600" : target === "CAUTION" ? "bg-amber-500" : "bg-emerald-600"}`}>
              {busy ? "Saving…" : target === "CLOSED" ? "Confirm closure" : reopening ? "Confirm reopen" : `Set ${target}`}
            </button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};
