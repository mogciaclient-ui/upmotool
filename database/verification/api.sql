-- Run ONLY on upmo after api.sql. All fixtures are rolled back.
begin;
insert into public.companies(id,name) values('a0000000-0000-4000-8000-000000000001','upmo-api-test');
insert into auth.users(id) values('a1000000-0000-4000-8000-000000000001'),('a1000000-0000-4000-8000-000000000002');
insert into public.users(id,company_id,kagimo_id,name,email,role,invited) values
('a1000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','upmo-api-owner','API test owner','api-owner@example.invalid','owner',false),
('a1000000-0000-4000-8000-000000000002','a0000000-0000-4000-8000-000000000001','upmo-api-member','API test member','api-member@example.invalid','member',false);
select set_config('request.jwt.claim.sub','a1000000-0000-4000-8000-000000000002',true);
set local role authenticated;
insert into public.folders(id,company_id,name,kind) values('a2000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','API shared','shared');
insert into public.pages(id,company_id,folder_id,title,body,updated_by) values('a3000000-0000-4000-8000-000000000001','a0000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','API rule','{"text":"before"}','a1000000-0000-4000-8000-000000000002');
do $$ begin
if (select current_version from public.pages where id='a3000000-0000-4000-8000-000000000001')<>1 then raise exception 'initial_version_failed';end if;
if (select count(*) from public.page_versions where page_id='a3000000-0000-4000-8000-000000000001')<>1 then raise exception 'snapshot_failed';end if;
end $$;
insert into public.questions(company_id,user_id,question,answer,sources) select 'a0000000-0000-4000-8000-000000000001','a1000000-0000-4000-8000-000000000002','test','before',jsonb_build_array(jsonb_build_object('id',id)) from public.file_chunks where page_id='a3000000-0000-4000-8000-000000000001';
update public.pages set body='{"text":"after"}',updated_by='a1000000-0000-4000-8000-000000000002' where id='a3000000-0000-4000-8000-000000000001' and current_version=1;
do $$ declare changed int;begin
if (select current_version from public.pages where id='a3000000-0000-4000-8000-000000000001')<>2 then raise exception 'version_update_failed';end if;
if (select count(*) from public.page_versions where page_id='a3000000-0000-4000-8000-000000000001')<>2 then raise exception 'version_history_failed';end if;
if exists(select 1 from public.questions where question='test') then raise exception 'old_answer_leaked';end if;
update public.pages set title='stale' where id='a3000000-0000-4000-8000-000000000001' and current_version=1;
get diagnostics changed=row_count;
if changed<>0 then raise exception 'optimistic_lock_failed';end if;
begin perform private.upmo_change_role('a1000000-0000-4000-8000-000000000002','owner');raise exception 'member_escalation_allowed';exception when insufficient_privilege then null;end;
end $$;
reset role;
do $$ begin
if (select count(*) from public.access_logs where target='a3000000-0000-4000-8000-000000000001')<>2 then raise exception 'atomic_audit_failed';end if;
end $$;
alter table public.access_logs add constraint api_test_reject_target check(target<>'a3000000-0000-4000-8000-000000000009');
set local role authenticated;
do $$ begin
begin insert into public.pages(id,company_id,folder_id,title,body,updated_by) values('a3000000-0000-4000-8000-000000000009','a0000000-0000-4000-8000-000000000001','a2000000-0000-4000-8000-000000000001','must roll back','{}','a1000000-0000-4000-8000-000000000002');raise exception 'audit_failure_did_not_abort';exception when check_violation then null;end;
if exists(select 1 from public.pages where id='a3000000-0000-4000-8000-000000000009') then raise exception 'audit_rollback_failed';end if;
end $$;
reset role;
set local role upmo_runtime;
do $$ begin
perform count(*) from private.sessions;
begin perform count(*) from public.pages;raise exception 'runtime_can_read_without_identity';exception when insufficient_privilege then null;end;
end $$;
reset role;
rollback;
select json_build_object('status','PASS','checks',array['audited_folder_insert','page_snapshot','atomic_audit','optimistic_lock','old_answer_hidden','member_escalation_denied','audit_failure_rolls_back','runtime_requires_identity'],'fixture_companies_remaining',(select count(*) from public.companies where name='upmo-api-test')) as api_verification;
