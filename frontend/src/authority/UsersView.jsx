import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { errMsg } from "@/lib/api";

export const UsersView = ({ api }) => {
  const [data, setData] = useState(null);
  const load = useCallback(() => api.get("/users").then(setData).catch((e) => toast.error(errMsg(e))), [api]);
  useEffect(() => { load(); }, [load]);
  const change = async (uid, role) => {
    try {
      await api.patch(`/users/${uid}/role`, { role });
      toast.success("Role updated");
      load();
    } catch (e) {
      toast.error(errMsg(e));
    }
  };
  if (!data) return <p className="text-slate-500">Loading…</p>;
  return (
    <div className="bg-white rounded-2xl border shadow-sm overflow-x-auto">
      <p className="p-4 text-sm text-slate-500 border-b">New sign-ups start as <b>pending</b> with no access. Operators can act on alerts and zones; viewers are read-only.</p>
      <table className="w-full text-sm" data-testid="users-table">
        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500"><tr><th className="p-3">Email</th><th className="p-3">Role</th></tr></thead>
        <tbody>
          {data.users.map((u) => (
            <tr key={u.user_id} className="border-t" data-testid={`user-row-${u.user_id}`}>
              <td className="p-3">{u.email || u.user_id}</td>
              <td className="p-3">
                <select data-testid={`user-role-select-${u.user_id}`} value={u.role} onChange={(e) => change(u.user_id, e.target.value)} className="h-9 rounded-lg border px-2">
                  {data.roles.map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};
