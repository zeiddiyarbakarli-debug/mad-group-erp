import { useQuery } from "@tanstack/react-query";
import { fs, useStudio } from "@/lib/studio";
import { Empty } from "./kit";

type Row = {
  id: string;
  action: string;
  entity_type: string;
  entity_key: string | null;
  actor_id: string | null;
  created_at: string;
  old_values: Record<string, unknown> | null;
  new_values: Record<string, unknown> | null;
};

const SKIP = new Set(["updated_at", "created_at", "snapshot"]);
const changed = (r: Row) => {
  if (r.action !== "UPDATE" && r.action !== "update") return "";
  const a = r.old_values ?? {};
  const b = r.new_values ?? {};
  return Object.keys(b)
    .filter((k) => !SKIP.has(k) && JSON.stringify(a[k]) !== JSON.stringify(b[k]))
    .join(", ");
};

/** Reads audit_logs, which only the super admin can see (database policy). */
export function HistoryTab({ fsId, allowed }: { fsId: string; allowed: boolean }) {
  const { s } = useStudio();
  const q = useQuery({
    queryKey: ["studio", "history", fsId],
    enabled: allowed,
    queryFn: async () => {
      const { data, error } = await fs
        .from("audit_logs")
        .select("id,action,entity_type,entity_key,actor_id,created_at,old_values,new_values")
        .like("entity_type", "fs_%")
        .or(
          `entity_id.eq.${fsId},new_values->>fs_project_id.eq.${fsId},old_values->>fs_project_id.eq.${fsId}`,
        )
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []) as Row[];
    },
  });
  if (!allowed) return <Empty text={s("historyOnly")} />;
  const rows = q.data ?? [];
  if (rows.length === 0) return <Empty text={s("noHistory")} />;
  return (
    <div className="card-surface overflow-x-auto">
      <table className="min-w-full text-sm">
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b last:border-0">
              <td
                className="numeric whitespace-nowrap px-3 py-2 text-xs text-muted-foreground"
                dir="ltr"
              >
                {r.created_at.slice(0, 16).replace("T", " ")}
              </td>
              <td className="px-3 py-2 text-xs">{r.action}</td>
              <td className="numeric px-3 py-2 text-xs" dir="ltr">
                {r.entity_type.replace("fs_", "")}
                {r.entity_key ? ` · ${r.entity_key}` : ""}
              </td>
              <td className="px-3 py-2 text-xs text-muted-foreground">{changed(r)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
