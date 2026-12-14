import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
const read = path => readFile(new URL(`../${path}`, import.meta.url), 'utf8');
test('finance migration is additive and finance RPC is restricted', async () => {
 const sql=await read('supabase/migrations/0004_finance_welfare.sql');
 assert.doesNotMatch(sql,/\b(drop\s+table|truncate|delete\s+from)\b/i);
 assert.match(sql,/welfare_orders enable row level security/);
 assert.match(sql,/revoke all on function public\.livestock_finance\(uuid\) from public, anon, authenticated/);
 assert.match(sql,/sale_count=1 and purchase_price is not null/);
});
test('animal profile and sale saved together by farm-scoped RPC',async()=>{
 const sql=await read('supabase/migrations/0004_finance_welfare.sql');
 const route=await read('app/api/animals/[id]/route.ts');
 const records=await read('app/api/animals/[id]/records/route.ts');
 assert.match(sql,/where id=p_animal and farm_id=p_farm for update/);
 assert.match(sql,/if p_sale is not null then perform public\.livestock_save_sale/);
 assert.match(route,/rpc\("livestock_edit_animal"/);
 assert.match(records,/rpc\("livestock_save_sale"/);
 assert.match(sql,/Sale changed\. Refresh/);
});
test('welfare routes verify user, role and farm; backups include new table',async()=>{
 const route=await read('app/api/welfare/route.ts');
 const backup=await read('app/api/export/route.ts');
 assert.match(route,/canEditFarmData\(user\)/);
 assert.match(route,/\.eq\("farm_id",user\.farmId\)/);
 assert.match(route,/received_amount<=v\.total_amount/);
 assert.match(backup,/"welfare_orders"/);
});
