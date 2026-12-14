import { createAdminClient } from "@/lib/supabase/admin";
import { canEditFarmData, editorOrOwnerOnly, getCurrentUser, unauthorized } from "@/lib/server/current-user";
import { z } from "zod";
export const dynamic = "force-dynamic";
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const optionalText = z.string().trim().max(2000).optional().nullable().transform(v => v || null);
const optionalDate = z.union([date,z.literal(""),z.null()]).optional().transform(v => v || null);
const schema = z.object({
  id: z.string().uuid().optional(), kind: z.enum(["Sadqa","Aqiqa"]),
  customer_name: z.string().trim().min(1).max(200), customer_phone: optionalText, beneficiary_name: optionalText,
  animal_id: z.union([z.string().uuid(),z.literal(""),z.null()]).optional().transform(v=>v||null),
  species: z.enum(["Cow","Buffalo","Goat","Camel"]), quantity: z.coerce.number().int().min(1).max(1000),
  order_date: date, scheduled_date: optionalDate, completed_date: optionalDate,
  status: z.enum(["Pending","Confirmed","Completed","Cancelled"]),
  total_amount: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER), received_amount: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
  distribution_details: optionalText, notes: optionalText,
}).refine(v=>v.received_amount<=v.total_amount,{message:"Received amount cannot exceed total"})
.refine(v=>v.status!=="Completed" || !!v.completed_date,{message:"Completed date is required"});
export async function GET(request: Request) {
  const user=await getCurrentUser(); if(!user) return unauthorized();
  const kind=new URL(request.url).searchParams.get("kind");
  if(kind!=="Sadqa"&&kind!=="Aqiqa") return Response.json({error:"Invalid module"},{status:400});
  const admin=createAdminClient();
  const orders=[];
  for(let offset=0;;offset+=500){
    const {data,error}=await admin.from("welfare_orders").select("*").eq("farm_id",user.farmId).eq("kind",kind).order("created_at",{ascending:false}).order("id").range(offset,offset+499);
    if(error) return Response.json({error:"Welfare records unavailable. Check database upgrade."},{status:503});
    orders.push(...(data||[])); if(!data||data.length<500) break;
  }
  return Response.json({orders},{headers:{"cache-control":"no-store"}});
}
async function save(request:Request,edit:boolean){
  const user=await getCurrentUser(); if(!user) return unauthorized(); if(!canEditFarmData(user)) return editorOrOwnerOnly();
  const parsed=schema.safeParse(await request.json().catch(()=>null));
  if(!parsed.success) return Response.json({error:parsed.error.issues[0]?.message||"Invalid order"},{status:400});
  const {id,...values}=parsed.data; if(edit&&!id) return Response.json({error:"Order ID required"},{status:400});
  const admin=createAdminClient();
  if(values.animal_id){
    const {data,error}=await admin.from("animals").select("id,species").eq("farm_id",user.farmId).eq("id",values.animal_id).maybeSingle();
    if(error||!data||data.species!==values.species||values.quantity!==1) return Response.json({error:"Select one matching animal from this farm, or leave the link blank."},{status:400});
  }
  const now=new Date().toISOString();
  const query=edit ? admin.from("welfare_orders").update({...values,updated_at:now}).eq("id",id!).eq("farm_id",user.farmId).eq("kind",values.kind) : admin.from("welfare_orders").insert({...values,farm_id:user.farmId,created_by:user.id,created_by_email:user.email});
  const {data,error}=await query.select("*").single();
  if(error||!data) return Response.json({error:"Order could not be saved. Check the record and database setup."},{status:400});
  const {error: auditError}=await admin.from("activity_logs").insert({farm_id:user.farmId,actor_id:user.id,actor_email:user.email,action:edit?"welfare.updated":"welfare.created",entity_type:"welfare_order",entity_id:data.id,details:{kind:values.kind,status:values.status}});
  return Response.json({order:data,auditWarning:!!auditError},{status:edit?200:201});
}
export function POST(request:Request){return save(request,false);}
export function PATCH(request:Request){return save(request,true);}
