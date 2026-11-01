import { useEffect, useState } from "react";
import { errMsg } from "@/lib/api";

export const AuditView = ({ api, version, zones }) => {
  const [rows, setRows] = useState([]);
  const [zone, setZone] = useState("");
  const [error, setError] = useState("");
  useEffect(() => {
    api.get(`/audit?limit=500${zone ? `&zone_id=${zone}` : ""}`).then((r) => { setRows(r); setError(""); }).catch((e) => setError(errMsg(e)));
  }, [api, version, zone]);
  const zName = Object.fromEntries(zones.map((z) => [z.id, z.name]));
  return (
    <div className="bg-white rounded-2xl border shadow-sm">
      <div className="p-4 border-b flex flex-wrap gap-3 items-center justify-between">
        <p className="text-sm text-slate-500">Every alert, acknowledgement, status change and simulation action. Times shown in your local time zone (UTC stored).</p>
        <select data-testid="audit-zone-filter" value={zone} onChange={(e) => setZone(e.target.value)} className="h-9 rounded-lg border px-2 text-sm">
          <option value="">All zones</option>
          {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
        </select>
      </div>
      {error && <p className="p-4 text-red-700 text-sm">{error}</p>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm" data-testid="audit-log-table">
          <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500">
            <tr><th className="p-3">Timestamp</th><th className="p-3">Action</th><th className="p-3">Zone</th><th className="p-3">Actor</th><th className="p-3">Details</th></tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t align-top" data-testid={`audit-row-${r.id}`} data-action={r.action}>
                <td className="p-3 whitespace-nowrap font-mono-num text-xs" title={r.created_at}>{new Date(r.created_at).toLocaleString()}</td>
                <td className="p-3"><span className="text-[11px] font-bold uppercase rounded bg-slate-100 px-1.5 py-0.5">{r.action.replaceAll("_", " ")}</span></td>
                <td className="p-3 text-xs">{zName[r.zone_id] || "—"}</td>
                <td className="p-3 text-xs">{r.actor_email}<br /><span className="text-slate-500 uppercase">{r.actor_role}</span></td>
                <td className="p-3 text-xs max-w-lg">{r.details}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
