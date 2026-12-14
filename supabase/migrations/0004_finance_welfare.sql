-- Additive upgrade for an EXISTING database. Run only this new migration after backup.
begin;
create table if not exists public.welfare_orders (
  id uuid primary key default gen_random_uuid(),
  farm_id uuid not null references public.farms(id) on delete cascade,
  kind text not null check (kind in ('Sadqa','Aqiqa')),
  customer_name text not null check (length(trim(customer_name)) between 1 and 200),
  customer_phone text,
  beneficiary_name text,
  animal_id uuid references public.animals(id) on delete set null,
  species public.animal_species not null,
  quantity integer not null default 1 check (quantity between 1 and 1000),
  order_date date not null default current_date,
  scheduled_date date,
  completed_date date,
  status text not null default 'Pending' check (status in ('Pending','Confirmed','Completed','Cancelled')),
  total_amount bigint not null default 0 check (total_amount >= 0),
  received_amount bigint not null default 0 check (received_amount >= 0 and received_amount <= total_amount),
  distribution_details text,
  notes text,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_by_email text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'Completed' or completed_date is not null)
);
alter table public.welfare_orders enable row level security;
-- No client-side access: only authenticated, farm-scoped server routes use service_role.
revoke all on public.welfare_orders from anon, authenticated;
grant select, insert, update on public.welfare_orders to service_role;
create index if not exists welfare_orders_farm_kind_idx on public.welfare_orders(farm_id, kind, created_at desc);
create index if not exists finance_sale_farm_idx on public.sale_records(farm_id, animal_id);
create index if not exists finance_expense_farm_idx on public.expense_records(farm_id, animal_id);
create index if not exists finance_health_farm_idx on public.health_records(farm_id, animal_id);

-- Separate inventory investment and realized margin. Missing purchase costs are flagged,
-- not silently treated as zero-cost profit. Welfare bookings are not counted as livestock sales.
create or replace function public.livestock_finance(p_farm uuid)
returns jsonb language sql stable security invoker set search_path = public as $$
with sales as (select animal_id, sum(sale_price) amount, count(*) n from public.sale_records where farm_id=p_farm group by animal_id),
expenses as (select animal_id, sum(amount) amount from public.expense_records where farm_id=p_farm group by animal_id),
health as (select animal_id, sum(cost) amount from public.health_records where farm_id=p_farm group by animal_id),
base as (select a.*, s.amount revenue, s.n sale_count, coalesce(e.amount,0)+coalesce(h.amount,0) cost
from public.animals a left join sales s on s.animal_id=a.id left join expenses e on e.animal_id=a.id left join health h on h.animal_id=a.id where a.farm_id=p_farm)
select jsonb_build_object(
 'purchased', coalesce(sum(purchase_price),0),
 'soldValue', coalesce(sum(revenue),0),
 'expenses', coalesce(sum(cost),0),
 'realizedProfit', coalesce(sum(revenue-purchase_price-cost) filter(where status='Sold' and sale_count=1 and purchase_price is not null),0),
 'incompleteSales', count(*) filter(where (status='Sold' and (sale_count is distinct from 1::bigint or purchase_price is null)) or (status<>'Sold' and sale_count is not null))
) from base;
$$;
revoke all on function public.livestock_finance(uuid) from public, anon, authenticated;
grant execute on function public.livestock_finance(uuid) to service_role;

-- Row lock serializes sale writes for an animal. Keep existing historical records; never delete them.
create or replace function public.livestock_save_sale(p_farm uuid,p_animal uuid,p_actor uuid,p_email text,p_sale jsonb,p_allow_edit boolean default false)
returns void language plpgsql security invoker set search_path = public as $$
declare a public.animals%rowtype; s public.sale_records%rowtype; n bigint; amount bigint; sold_on date;
begin
 if not exists(select 1 from public.profiles where id=p_actor and farm_id=p_farm and active and role::text in ('owner','editor')) then raise exception 'Not authorized'; end if;
 select * into a from public.animals where id=p_animal and farm_id=p_farm for update;
 if not found then raise exception 'Animal not found'; end if;
 if a.status='Deceased' then raise exception 'A deceased animal cannot be sold'; end if;
 amount := (p_sale->>'salePrice')::bigint; sold_on := (p_sale->>'saleDate')::date;
 if amount is null or amount<0 or sold_on is null then raise exception 'Valid sale date and price are required'; end if;
 if a.purchase_date is not null and sold_on<a.purchase_date then raise exception 'Sale date cannot precede purchase date'; end if;
 select count(*) into n from public.sale_records where farm_id=p_farm and animal_id=p_animal;
 if n>1 then raise exception 'Multiple historical sales exist; review these records before editing'; end if;
 if n=1 then
   if not p_allow_edit then raise exception 'Sale already recorded. Use Edit animal to correct it'; end if;
   select * into s from public.sale_records where farm_id=p_farm and animal_id=p_animal;
   if (p_sale->>'saleId') is distinct from s.id::text then raise exception 'Sale changed. Refresh the animal and try again'; end if;
   update public.sale_records set sale_price=amount,sale_date=sold_on,sale_weight_kg=case when p_sale ? 'saleWeightKg' then nullif(p_sale->>'saleWeightKg','')::numeric else s.sale_weight_kg end,
     buyer_name=case when p_sale ? 'buyerName' then nullif(p_sale->>'buyerName','') else s.buyer_name end,
     buyer_phone=case when p_sale ? 'buyerPhone' then nullif(p_sale->>'buyerPhone','') else s.buyer_phone end,
     notes=case when p_sale ? 'notes' then nullif(p_sale->>'notes','') else s.notes end where id=s.id and farm_id=p_farm;
 else
   if nullif(p_sale->>'saleId','') is not null then raise exception 'Sale changed. Refresh and try again'; end if;
   insert into public.sale_records(farm_id,animal_id,sale_date,sale_price,sale_weight_kg,buyer_name,buyer_phone,notes,created_by,created_by_email)
   values(p_farm,p_animal,sold_on,amount,nullif(p_sale->>'saleWeightKg','')::numeric,nullif(p_sale->>'buyerName',''),nullif(p_sale->>'buyerPhone',''),nullif(p_sale->>'notes',''),p_actor,p_email);
 end if;
 update public.animals set status='Sold',updated_at=now() where id=p_animal and farm_id=p_farm;
 insert into public.activity_logs(farm_id,actor_id,actor_email,action,entity_type,entity_id,details)
 values(p_farm,p_actor,p_email,case when n=1 then 'animal.sale.updated' else 'animal.sale.added' end,'animal',p_animal::text,jsonb_build_object('saleDate',sold_on,'salePrice',amount,'previousPrice',s.sale_price,'previousDate',s.sale_date));
end; $$;
revoke all on function public.livestock_save_sale(uuid,uuid,uuid,text,jsonb,boolean) from public, anon, authenticated;
grant execute on function public.livestock_save_sale(uuid,uuid,uuid,text,jsonb,boolean) to service_role;

-- Profile and sale changes succeed or roll back together.
create or replace function public.livestock_edit_animal(p_farm uuid,p_animal uuid,p_actor uuid,p_email text,p_updates jsonb,p_sale jsonb default null)
returns jsonb language plpgsql security invoker set search_path = public as $$
declare a public.animals%rowtype; u public.animals%rowtype; n bigint;
begin
 if not exists(select 1 from public.profiles where id=p_actor and farm_id=p_farm and active and role::text in ('owner','editor')) then raise exception 'Not authorized'; end if;
 select * into a from public.animals where id=p_animal and farm_id=p_farm for update;
 if not found then raise exception 'Animal not found'; end if;
 u := jsonb_populate_record(a,p_updates);
 select count(*) into n from public.sale_records where farm_id=p_farm and animal_id=p_animal;
 if n>0 and u.status<>'Sold' then raise exception 'A recorded sale must remain Sold; no history is removed'; end if;
 if u.status='Sold' and n=0 and p_sale is null then raise exception 'Enter sale date and price before marking as Sold'; end if;
 if p_sale is not null and (u.status<>'Sold' or a.status='Deceased') then raise exception 'Sale details require Sold status and a non-deceased animal'; end if;
 update public.animals set tag_number=u.tag_number,name=u.name,species=u.species,breed=u.breed,sex=u.sex,status=u.status,date_of_birth=u.date_of_birth,color=u.color,location=u.location,seller_name=u.seller_name,seller_phone=u.seller_phone,purchase_date=u.purchase_date,purchase_price=u.purchase_price,purchase_weight_kg=u.purchase_weight_kg,record_source=u.record_source,notes=u.notes,photo_path=u.photo_path,photo_name=u.photo_name,updated_at=now() where id=p_animal and farm_id=p_farm;
 if p_sale is not null then perform public.livestock_save_sale(p_farm,p_animal,p_actor,p_email,p_sale,true); end if;
 insert into public.activity_logs(farm_id,actor_id,actor_email,action,entity_type,entity_id,details) values(p_farm,p_actor,p_email,'animal.updated','animal',p_animal::text,jsonb_build_object('tagNumber',u.tag_number));
 select * into a from public.animals where id=p_animal and farm_id=p_farm;
 return to_jsonb(a);
end; $$;
revoke all on function public.livestock_edit_animal(uuid,uuid,uuid,text,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.livestock_edit_animal(uuid,uuid,uuid,text,jsonb,jsonb) to service_role;
commit;
