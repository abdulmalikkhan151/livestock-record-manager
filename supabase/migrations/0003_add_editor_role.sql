-- Add Editor access to an existing Livestock Record Manager database.
-- Safe to run once from the Supabase SQL Editor.

alter type public.app_role add value if not exists 'editor';

alter table public.staff_invitations
  add column if not exists role public.app_role not null default 'staff';

drop policy if exists invitations_owner_all on public.staff_invitations;
drop policy if exists invitations_manager_select on public.staff_invitations;
drop policy if exists invitations_manager_insert on public.staff_invitations;
drop policy if exists invitations_manager_update on public.staff_invitations;
drop policy if exists invitations_manager_delete on public.staff_invitations;

create policy invitations_manager_select on public.staff_invitations for select to authenticated
using (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'));
create policy invitations_manager_insert on public.staff_invitations for insert to authenticated
with check (farm_id = public.current_farm_id() and (public.current_app_role()::text = 'owner' or (public.current_app_role()::text = 'editor' and role::text = 'staff')));
create policy invitations_manager_update on public.staff_invitations for update to authenticated
using (farm_id = public.current_farm_id() and (public.current_app_role()::text = 'owner' or (public.current_app_role()::text = 'editor' and role::text = 'staff')))
with check (farm_id = public.current_farm_id() and (public.current_app_role()::text = 'owner' or (public.current_app_role()::text = 'editor' and role::text = 'staff')));
create policy invitations_manager_delete on public.staff_invitations for delete to authenticated
using (farm_id = public.current_farm_id() and (public.current_app_role()::text = 'owner' or (public.current_app_role()::text = 'editor' and role::text = 'staff')));

drop policy if exists animals_owner_insert on public.animals;
drop policy if exists animals_owner_update on public.animals;
drop policy if exists animals_owner_delete on public.animals;
create policy animals_owner_insert on public.animals for insert to authenticated
with check (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'));
create policy animals_owner_update on public.animals for update to authenticated
using (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'))
with check (farm_id = public.current_farm_id());
create policy animals_owner_delete on public.animals for delete to authenticated
using (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'));

drop policy if exists weights_owner_write on public.weight_records;
create policy weights_owner_write on public.weight_records for all to authenticated
using (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'))
with check (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'));

drop policy if exists health_owner_write on public.health_records;
create policy health_owner_write on public.health_records for all to authenticated
using (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'))
with check (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'));

drop policy if exists expenses_owner_write on public.expense_records;
create policy expenses_owner_write on public.expense_records for all to authenticated
using (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'))
with check (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'));

drop policy if exists sales_owner_write on public.sale_records;
create policy sales_owner_write on public.sale_records for all to authenticated
using (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'))
with check (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'));

drop policy if exists attachments_owner_write on public.attachments;
create policy attachments_owner_write on public.attachments for all to authenticated
using (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'))
with check (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'));

drop policy if exists logs_owner_select on public.activity_logs;
create policy logs_owner_select on public.activity_logs for select to authenticated
using (farm_id = public.current_farm_id() and public.current_app_role()::text in ('owner', 'editor'));

drop policy if exists animal_files_owner_insert on storage.objects;
drop policy if exists animal_files_owner_update on storage.objects;
drop policy if exists animal_files_owner_delete on storage.objects;
create policy animal_files_owner_insert on storage.objects for insert to authenticated
with check (bucket_id = 'animal-files' and split_part(name, '/', 1) = public.current_farm_id()::text and public.current_app_role()::text in ('owner', 'editor'));
create policy animal_files_owner_update on storage.objects for update to authenticated
using (bucket_id = 'animal-files' and split_part(name, '/', 1) = public.current_farm_id()::text and public.current_app_role()::text in ('owner', 'editor'));
create policy animal_files_owner_delete on storage.objects for delete to authenticated
using (bucket_id = 'animal-files' and split_part(name, '/', 1) = public.current_farm_id()::text and public.current_app_role()::text in ('owner', 'editor'));
