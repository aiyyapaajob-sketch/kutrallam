import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Sparkles, Send } from "lucide-react";
import { errMsg, fmtDateTime } from "@/lib/api";

export const AnnouncementsView = ({ ctx, draftReq }) => {
  const { state, api, canOperate, refresh } = ctx;
  const [zoneId, setZoneId] = useState(draftReq?.zone_id || state.zones[0].id);
  const [alertId, setAlertId] = useState(draftReq?.alert_id || "");
  const [form, setForm] = useState({ title: "", message: "", severity: "warning" });
  const [drafting, setDrafting] = useState(false);
  const [error, setError] = useState("");
  const zoneAlerts = state.alerts.filter((a) => a.zone_id === zoneId && a.status !== "resolved");

  const draft = async (zid = zoneId, aid = alertId) => {
    setError("");
    setDrafting(true);
    try {
      const r = await api.post("/ai/warning", { zone_id: zid, alert_id: aid || null });
      setForm({ title: r.title, message: r.message, severity: r.severity });
      toast.success("AI draft ready — review before publishing");
    } catch (e) {
      setError(errMsg(e, "AI draft failed"));
    } finally {
      setDrafting(false);
    }
  };

  useEffect(() => {
    if (draftReq) {
      setZoneId(draftReq.zone_id);
      setAlertId(draftReq.alert_id);
      draft(draftReq.zone_id, draftReq.alert_id);
    }
  }, [draftReq]); // eslint-disable-line react-hooks/exhaustive-deps

  const publish = async (e) => {
    e.preventDefault();
    setError("");
    if (form.title.trim().length < 3) return setError("Title needs at least 3 characters.");
    if (form.message.trim().length < 10) return setError("Message needs at least 10 characters.");
    try {
      await api.post("/announcements", { ...form, zone_ids: [zoneId] });
      toast.success("Announcement published to visitors");
      setForm({ title: "", message: "", severity: "warning" });
      refresh();
    } catch (err) {
      setError(errMsg(err, "Publish failed"));
    }
  };

  const withdraw = async (id) => {
    try {
      await api.post(`/announcements/${id}/withdraw`);
      toast.success("Announcement withdrawn");
      refresh();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <div className="grid xl:grid-cols-2 gap-5">
      <form onSubmit={publish} className="bg-white rounded-2xl border shadow-sm p-5 space-y-3" data-testid="announcement-composer" noValidate>
        <h2 className="font-display font-bold text-lg text-[#0B1B3A]">Emergency warning composer</h2>
        <p className="text-xs text-slate-500">The AI draft uses only the verified zone status and alert data. Review and edit before publishing.</p>
        <div className="grid sm:grid-cols-2 gap-2">
          <select data-testid="announcement-zone-select" value={zoneId} onChange={(e) => { setZoneId(e.target.value); setAlertId(""); }} className="h-10 rounded-lg border px-2 text-sm">
            {state.zones.map((z) => <option key={z.id} value={z.id}>{z.name} · {z.status}</option>)}
          </select>
          <select data-testid="announcement-alert-select" value={alertId} onChange={(e) => setAlertId(e.target.value)} className="h-10 rounded-lg border px-2 text-sm">
            <option value="">No alert (zone status only)</option>
            {zoneAlerts.map((a) => <option key={a.id} value={a.id}>{a.severity} {a.type}</option>)}
          </select>
        </div>
        <button type="button" data-testid="ai-draft-announcement-btn" disabled={!canOperate || drafting} onClick={() => draft()}
          className="h-10 px-4 rounded-lg border-2 border-[#0B1B3A] font-bold text-sm inline-flex items-center gap-2 disabled:opacity-40">
          <Sparkles className="h-4 w-4" /> {drafting ? "Drafting with AI…" : "Draft with AI"}
        </button>
        <input data-testid="announcement-title-input" value={form.title} maxLength={120} onChange={(e) => setForm({ ...form, title: e.target.value })} placeholder="Title" className="w-full h-10 rounded-lg border px-3" />
        <textarea data-testid="announcement-message-input" value={form.message} maxLength={1500} rows={5} onChange={(e) => setForm({ ...form, message: e.target.value })} placeholder="Message to visitors" className="w-full rounded-lg border p-3" />
        <select data-testid="announcement-severity-select" value={form.severity} onChange={(e) => setForm({ ...form, severity: e.target.value })} className="h-10 rounded-lg border px-2 text-sm">
          <option value="info">Info</option>
          <option value="warning">Warning</option>
          <option value="emergency">Emergency</option>
        </select>
        {error && <p data-testid="announcement-error" className="text-sm text-red-700 font-semibold">{error}</p>}
        <button data-testid="publish-announcement-btn" disabled={!canOperate} className="w-full h-11 rounded-xl bg-red-600 text-white font-bold inline-flex items-center justify-center gap-2 disabled:opacity-40">
          <Send className="h-4 w-4" /> Publish to visitors
        </button>
      </form>
      <div className="bg-white rounded-2xl border shadow-sm p-5" data-testid="announcement-list">
        <h2 className="font-display font-bold text-lg text-[#0B1B3A] mb-3">Published announcements</h2>
        {state.announcements.length === 0 && <p className="text-sm text-slate-500">None yet.</p>}
        <div className="space-y-3">
          {state.announcements.map((a) => (
            <div key={a.id} data-testid={`announcement-item-${a.id}`} className={`rounded-xl border p-3 ${a.active ? "" : "opacity-50"}`}>
              <div className="flex justify-between gap-2">
                <p className="font-bold">{a.title}</p>
                <span className="text-[11px] font-bold uppercase">{a.severity}{a.active ? "" : " · withdrawn"}</span>
              </div>
              <p className="text-sm text-slate-700 mt-1">{a.message}</p>
              <div className="flex justify-between items-center mt-2">
                <p className="text-[11px] text-slate-500">{a.created_by} · {fmtDateTime(a.created_at)}</p>
                {a.active && canOperate && <button data-testid={`announcement-withdraw-${a.id}`} onClick={() => withdraw(a.id)} className="text-xs font-bold underline">Withdraw</button>}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
