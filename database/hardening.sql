begin;
-- The dashboard creates this event-trigger function when automatic RLS is enabled.
-- Only its event trigger / database owner needs to execute it, never API users.
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
alter policy users_read on public.users using(company_id=(select private.company()) and (id=(select auth.uid()) or (select private.is_owner())));
alter policy questions_read on public.questions using(company_id=(select private.company()) and user_id=(select auth.uid()));
revoke execute on function public.match_chunks(extensions.vector,integer) from public,anon;
revoke execute on function private.immutable_log() from public,anon,authenticated;
create index logs_actor on public.access_logs(company_id,user_id);
create index backups_company on public.backups(company_id);
create index file_versions_parent on public.file_versions(company_id,file_id);
create index file_versions_actor on public.file_versions(company_id,updated_by);
create index files_actor on public.files(company_id,updated_by);
create index folders_owner on public.folders(company_id,owner_id);
create index folders_parent on public.folders(company_id,parent_id);
create index page_versions_parent on public.page_versions(company_id,page_id);
create index page_versions_actor on public.page_versions(company_id,updated_by);
create index pages_folder on public.pages(company_id,folder_id);
create index pages_actor on public.pages(company_id,updated_by);
create index questions_actor on public.questions(company_id,user_id);
create index scans_company on public.scans(company_id);
commit;
