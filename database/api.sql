-- Apply once to upmo ONLY, after schema.sql and hardening.sql.
begin;
create role upmo_runtime nologin noinherit nobypassrls;
grant upmo_runtime to postgres;
grant authenticated to upmo_runtime;
grant usage on schema public, private, auth to upmo_runtime;
create table private.identity_links(issuer text not null,subject text not null,user_id uuid not null unique references public.users(id),verified_email text not null,enabled boolean not null default true,primary key(issuer,subject));
create table private.login_flows(browser_hash text primary key,state_hash text not null unique,verifier text not null,nonce text not null,expires_at timestamptz not null default now()+interval '10 minutes');
create table private.sessions(token_hash text primary key,user_id uuid not null references public.users(id),issuer text not null,subject text not null,email text not null,access_token text not null,created_at timestamptz not null default now(),last_seen_at timestamptz not null default now(),expires_at timestamptz not null,revoked_at timestamptz);
create index sessions_user on private.sessions(user_id);
create table private.auth_events(id bigint generated always as identity primary key,code text not null,created_at timestamptz not null default now());
create table private.rate_limits(key text primary key,hits int not null default 1,expires_at timestamptz not null);
alter table private.identity_links enable row level security;
alter table private.login_flows enable row level security;
alter table private.sessions enable row level security;
alter table private.auth_events enable row level security;
alter table private.rate_limits enable row level security;
revoke all on all tables in schema private from public,anon,authenticated;
grant select on private.identity_links to upmo_runtime;
grant select,insert,update,delete on private.login_flows,private.sessions,private.rate_limits to upmo_runtime;
grant insert on private.auth_events to upmo_runtime;
grant usage on sequence private.auth_events_id_seq to upmo_runtime;
create policy runtime_identity on private.identity_links for select to upmo_runtime using(true);
create policy runtime_flows on private.login_flows for all to upmo_runtime using(true) with check(true);
create policy runtime_sessions on private.sessions for all to upmo_runtime using(true) with check(true);
create policy runtime_limits on private.rate_limits for all to upmo_runtime using(true) with check(true);
create policy runtime_events on private.auth_events for insert to upmo_runtime with check(true);
-- Only returns the CURRENT, enabled explicit identity binding. No email-based auto-enrolment.
create function private.identity(issuer_input text,subject_input text,email_input text) returns table(id uuid,company_id uuid,name text,email text,role text) language sql stable security definer set search_path='' as $$
 select u.id,u.company_id,u.name,u.email,u.role from private.identity_links l join public.users u on u.id=l.user_id where l.issuer=issuer_input and l.subject=subject_input and l.enabled and not u.invited and lower(l.verified_email)=lower(email_input) and lower(u.email)=lower(email_input)
$$;
revoke all on function private.identity(text,text,text) from public,anon,authenticated;
grant execute on function private.identity(text,text,text) to upmo_runtime;
-- Trigger and explicit read audit use the current DB identity, never request-supplied company/actor.
create function private.record_access(action_input text,target_input text) returns void language plpgsql security definer set search_path='' as $$
declare actor public.users;begin
 select * into actor from public.users where id=auth.uid() and not invited;
 if actor.id is null then raise exception 'not_authenticated' using errcode='42501';end if;
 if action_input not in('login','logout','view','search') then raise exception 'invalid_audit_action';end if;
 insert into public.access_logs(company_id,user_id,action,target) values(actor.company_id,actor.id,action_input,left(target_input,500));
end $$;
revoke all on function private.record_access(text,text) from public,anon;
grant execute on function private.record_access(text,text) to authenticated;
create function private.audit_mutation() returns trigger language plpgsql security definer set search_path='' as $$
declare actor public.users;begin
 select * into actor from public.users where id=auth.uid() and not invited;
 if actor.id is null or actor.company_id<>new.company_id then raise exception 'invalid_audit_actor' using errcode='42501';end if;
 insert into public.access_logs(company_id,user_id,action,target) values(actor.company_id,actor.id,TG_TABLE_NAME||'.'||lower(TG_OP),new.id::text);
 return new;
end $$;
revoke all on function private.audit_mutation() from public,anon,authenticated;
create function private.folder_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare p public.folders;begin
 if TG_OP='UPDATE' and (new.company_id,new.kind,new.owner_id,new.parent_id) is distinct from (old.company_id,old.kind,old.owner_id,old.parent_id) then raise exception 'folder_scope_is_immutable' using errcode='42501';end if;
 if new.parent_id is not null then
 select * into p from public.folders where id=new.parent_id and company_id=new.company_id;
 if p.id is null or (new.kind,new.owner_id) is distinct from (p.kind,p.owner_id) then raise exception 'parent_scope_mismatch' using errcode='42501';end if;
 end if;return new;
end $$;
revoke all on function private.folder_guard() from public,anon,authenticated;
create trigger folder_scope_guard before insert or update on public.folders for each row execute function private.folder_guard();
create trigger folders_audit after insert or update on public.folders for each row execute function private.audit_mutation();
create function private.page_guard() returns trigger language plpgsql set search_path='' as $$ begin
 if new.updated_by is distinct from auth.uid() then raise exception 'invalid_page_actor' using errcode='42501';end if;
 if TG_OP='INSERT' then new.current_version:=1;
 else
 if (new.company_id,new.folder_id) is distinct from (old.company_id,old.folder_id) then raise exception 'page_scope_is_immutable' using errcode='42501';end if;
 new.current_version:=old.current_version+1;
 end if;
 new.updated_at:=now();return new;
end $$;
revoke all on function private.page_guard() from public,anon,authenticated;
create function private.page_snapshot() returns trigger language plpgsql security definer set search_path='' as $$
declare content text;offset_number int;begin
 insert into public.page_versions(company_id,page_id,version,body,updated_by,updated_at) values(new.company_id,new.id,new.current_version,new.body,new.updated_by,new.updated_at);
 delete from public.file_chunks where company_id=new.company_id and page_id=new.id;
 content:=coalesce(new.body->>'text','');
 for offset_number in 0..greatest(0,(length(content)-1)/1200) loop
 insert into public.file_chunks(company_id,page_id,version,page_number,body) values(new.company_id,new.id,new.current_version,offset_number+1,substring(content from offset_number*1200+1 for 1200));
 end loop;return new;
end $$;
revoke all on function private.page_snapshot() from public,anon,authenticated;
create trigger page_guard before insert or update on public.pages for each row execute function private.page_guard();
create trigger pages_snapshot after insert or update on public.pages for each row execute function private.page_snapshot();
create trigger pages_audit after insert or update on public.pages for each row execute function private.audit_mutation();
create trigger questions_audit after insert on public.questions for each row execute function private.audit_mutation();
grant insert on public.folders,public.pages,public.questions to authenticated;
grant update(name,color) on public.folders to authenticated;
grant update(title,body,updated_by) on public.pages to authenticated;
create policy folder_insert on public.folders for insert to authenticated with check(company_id=(select private.company()) and ((kind='personal' and owner_id=(select auth.uid())) or (kind='shared' and owner_id is null) or (kind='owner' and (select private.is_owner()))) and (parent_id is null or private.folder_write(parent_id)));
create policy folder_update on public.folders for update to authenticated using(company_id=(select private.company()) and private.folder_write(id)) with check(company_id=(select private.company()) and private.folder_write(id));
create policy page_insert on public.pages for insert to authenticated with check(company_id=(select private.company()) and private.folder_write(folder_id) and updated_by=(select auth.uid()));
create policy page_update on public.pages for update to authenticated using(company_id=(select private.company()) and private.folder_write(folder_id)) with check(company_id=(select private.company()) and private.folder_write(folder_id) and updated_by=(select auth.uid()));
create policy question_insert on public.questions for insert to authenticated with check(company_id=(select private.company()) and user_id=(select auth.uid()));
create function private.upmo_change_role(target_user uuid,new_role text) returns void language plpgsql security definer set search_path='' as $$
declare actor public.users;target public.users;begin
 select * into actor from public.users where id=auth.uid() and not invited;
 if actor.role is distinct from 'owner' then raise exception 'owner_required' using errcode='42501';end if;
 if new_role not in('owner','member') then raise exception 'invalid_role';end if;
 perform 1 from public.companies where id=actor.company_id for update;
 select * into target from public.users where id=target_user and company_id=actor.company_id and not invited for update;
 if target.id is null then raise exception 'member_not_found' using errcode='42501';end if;
 if target.id=actor.id then raise exception 'self_role_change_denied' using errcode='42501';end if;
 update public.users set role=new_role where id=target.id;
 insert into public.access_logs(company_id,user_id,action,target) values(actor.company_id,actor.id,'role.change',target.id::text||':'||target.role||'->'||new_role);
end $$;
revoke all on function private.upmo_change_role(uuid,text) from public,anon;
grant execute on function private.upmo_change_role(uuid,text) to authenticated;
-- Free-plan friendly: no new compute, worker or external paid service.
commit;

-- Historical answers must disappear if their source chunks are no longer visible/current.
begin;
alter policy questions_read on public.questions using(
 company_id=(select private.company()) and user_id=(select auth.uid())
 and not exists(select 1 from jsonb_array_elements(public.questions.sources) source where not exists(select 1 from public.file_chunks c where c.id::text=source->>'id'))
);
commit;
