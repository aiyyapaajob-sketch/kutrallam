import { useState } from "react";
import { toast } from "sonner";
import { Image as ImageIcon } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { errMsg, fmtDateTime } from "@/lib/api";

export const ReportsView = ({ ctx }) => {
  const { state, api, canOperate, refresh } = ctx;
  const [photo, setPhoto] = useState(null);
  const counts = state.zones.map((z) => ({ z, n: state.reports.filter((r) => r.zone_id === z.id).length }));

  const viewPhoto = async (r) => {
    try {
      const blob = await api.get(`/reports/${r.id}/photo`, { responseType: "blob" });
      setPhoto({ url: URL.createObjectURL(blob), r });
    } catch (e) {
      toast.error(errMsg(e, "Could not load photo"));
    }
  };
  const review = async (id) => {
    try {
      await api.post(`/reports/${id}/review`);
      toast.success("Marked as reviewed");
      refresh();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
        {counts.map(({ z, n }) => (
          <div key={z.id} className="bg-white rounded-xl border p-3" data-testid={`reports-count-${z.id}`}>
            <p className="text-xs text-slate-500 truncate">{z.name}</p>
            <p className="font-mono-num text-2xl font-bold">{n}</p>
          </div>
        ))}
      </div>
      <div className="bg-white rounded-2xl border shadow-sm overflow-x-auto">
        <table className="w-full text-sm" data-testid="reports-table">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr><th className="p-3">Received</th><th className="p-3">Zone</th><th className="p-3">Type</th><th className="p-3">Description</th><th className="p-3">Photo</th><th className="p-3">Status</th></tr>
          </thead>
          <tbody>
            {state.reports.length === 0 && <tr><td colSpan={6} className="p-6 text-center text-slate-500">No visitor reports yet.</td></tr>}
            {state.reports.map((r) => (
              <tr key={r.id} className="border-t align-top" data-testid={`report-row-${r.id}`}>
                <td className="p-3 whitespace-nowrap font-mono-num text-xs">{fmtDateTime(r.created_at)}</td>
                <td className="p-3">{r.zone_name}</td>
                <td className="p-3 capitalize">{r.hazard_type}</td>
                <td className="p-3 max-w-md">{r.description}</td>
                <td className="p-3">
                  {r.photo_path ? <button data-testid={`report-photo-btn-${r.id}`} onClick={() => viewPhoto(r)} className="inline-flex items-center gap-1 text-xs font-bold underline"><ImageIcon className="h-4 w-4" /> View</button> : <span className="text-xs text-slate-400">None</span>}
                </td>
                <td className="p-3">
                  {r.status === "new" ? (
                    canOperate ? <button data-testid={`report-review-btn-${r.id}`} onClick={() => review(r.id)} className="h-8 px-3 rounded-lg bg-[#0B1B3A] text-white text-xs font-bold">Mark reviewed</button> : <span className="text-xs font-bold">NEW</span>
                  ) : <span className="text-xs text-emerald-700 font-bold">Reviewed · {r.reviewed_by}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Dialog open={Boolean(photo)} onOpenChange={(o) => { if (!o) { URL.revokeObjectURL(photo?.url); setPhoto(null); } }}>
        <DialogContent className="max-w-2xl" data-testid="report-photo-dialog">
          <DialogHeader>
            <DialogTitle>Visitor photo</DialogTitle>
            <DialogDescription>{photo?.r.zone_name} · {fmtDateTime(photo?.r.created_at)}</DialogDescription>
          </DialogHeader>
          {photo && <img src={photo.url} alt="Visitor hazard report" className="w-full rounded-lg max-h-[70vh] object-contain" />}
        </DialogContent>
      </Dialog>
    </div>
  );
};
