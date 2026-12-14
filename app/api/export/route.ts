import { createAdminClient } from "@/lib/supabase/admin";
import { canEditFarmData, editorOrOwnerOnly, getCurrentUser, unauthorized } from "@/lib/server/current-user";

export const dynamic = "force-dynamic";

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  if (!canEditFarmData(user)) return editorOrOwnerOnly();
  const admin = createAdminClient();
  const tables = ["farms", "profiles", "staff_invitations", "animals", "weight_records", "health_records", "expense_records", "sale_records", "attachments", "activity_logs", "welfare_orders"] as const;
  const entries = await Promise.all(tables.map(async (table) => {
    const rows: unknown[] = [];
    for (let offset = 0; ; offset += 500) {
      const query = table === "farms" ? admin.from(table).select("*").eq("id", user.farmId) : admin.from(table).select("*").eq("farm_id", user.farmId);
      const { data, error } = await query.order("id").range(offset, offset + 499);
      if (error) throw new Error(error.message);
      rows.push(...(data || []));
      if (!data || data.length < 500) break;
    }
    return [table, rows] as const;
  }));
  const backup = {
    format: "livestock-record-manager-backup",
    version: 1,
    exportedAt: new Date().toISOString(),
    farmId: user.farmId,
    exportedBy: user.email,
    data: Object.fromEntries(entries),
    note: "File bytes in private storage are referenced by path. Keep Supabase Storage backups enabled as documented.",
  };
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response(JSON.stringify(backup, null, 2), {
    headers: {
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="livestock-backup-${stamp}.json"`,
      "cache-control": "no-store",
    },
  });
}
