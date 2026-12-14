import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser, unauthorized } from "@/lib/server/current-user";
export const dynamic = "force-dynamic";
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return unauthorized();
  const { data, error } = await createAdminClient().rpc("livestock_finance", { p_farm: user.farmId });
  if (error) return Response.json({ error: "Financial summary unavailable. Check database upgrade." }, { status: 503 });
  return Response.json(data, { headers: { "cache-control": "no-store" } });
}
