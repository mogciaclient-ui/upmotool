-- Local-tested additive policy change. Not applied to any hosted database.
-- Existing shared/owner folders and their data are retained for owners; no data is deleted.
begin;
create or replace function private.folder_read(fid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.folders f where f.id=fid and f.company_id=private.company() and (private.is_owner() or (f.kind='personal' and f.owner_id=auth.uid())))
$$;
create or replace function private.folder_write(fid uuid) returns boolean language sql stable security definer set search_path='' as $$
 select auth.uid() is not null and exists(select 1 from public.folders f where f.id=fid and f.company_id=private.company() and ((f.kind='personal' and f.owner_id=auth.uid()) or (private.is_owner() and f.kind in('shared','owner'))))
$$;
alter policy folders_read on public.folders using(company_id=(select private.company()) and ((select private.is_owner()) or (kind='personal' and owner_id=(select auth.uid()))));
-- New folders are personal. Legacy shared/owner folders can no longer be created by employees.
alter policy folder_insert on public.folders with check(company_id=(select private.company()) and ((kind='personal' and owner_id=(select auth.uid())) or ((select private.is_owner()) and kind in('shared','owner'))) and (parent_id is null or private.folder_write(parent_id)));
commit;
