-- Explicit, company-specific extensions. Default verification limit stays two requests.
begin;
create table private.ai_verification_quotas(
 company_id uuid not null references public.companies(id),
 verification_key text not null,
 max_requests int not null check(max_requests between 2 and 4),
 approved_ceiling_usd numeric not null check(approved_ceiling_usd>0 and approved_ceiling_usd<=0.10),
 primary key(company_id,verification_key)
);
alter table private.ai_verification_quotas enable row level security;
alter table private.ai_verification_quotas force row level security;
revoke all on private.ai_verification_quotas from public,anon,authenticated,upmo_runtime,upmo_api;
create function private.ai_verification_max(company uuid,verification text) returns int language sql stable security definer set search_path='' as $$
 select case when company=(select private.company()) then coalesce((select q.max_requests from private.ai_verification_quotas q where q.company_id=company and q.verification_key=verification),2) else 2 end
$$;
revoke all on function private.ai_verification_max(uuid,text) from public,anon;
grant execute on function private.ai_verification_max(uuid,text) to authenticated;
do $migration$
declare definition text; old_guard text; new_guard text;
begin
 select pg_get_functiondef('public.upmo_rpc(text,text,bigint,uuid,text)'::regprocedure) into definition;
 old_guard:='verification_key=args->>''verificationKey'')>=2 then raise exception ''ai_verification_limit''';
 new_guard:='verification_key=args->>''verificationKey'')>=private.ai_verification_max(actor.company_id,args->>''verificationKey'') then raise exception ''ai_verification_limit''';
 if position(old_guard in definition)=0 then raise exception 'Unexpected verification quota guard'; end if;
 execute replace(definition,old_guard,new_guard);
end $migration$;
commit;
