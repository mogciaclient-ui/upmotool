-- Production AI uses a durable company-wide monthly ceiling, without resetting usage.
begin;
create table private.ai_monthly_budgets(
 company_id uuid primary key references public.companies(id),
 monthly_limit_usd numeric(12,9) not null check(monthly_limit_usd>0 and monthly_limit_usd<=5)
);
alter table private.ai_monthly_budgets enable row level security;
alter table private.ai_monthly_budgets force row level security;
revoke all on private.ai_monthly_budgets from public,anon,authenticated,upmo_runtime,upmo_api;
alter table private.ai_runs add column reserved_usd numeric(12,9) not null default 0.04 check(reserved_usd=0.04);
alter table private.ai_runs add column charged_usd numeric(12,9) check(charged_usd>=0 and charged_usd<=reserved_usd);
alter table private.ai_runs add column input_tokens int check(input_tokens between 1 and 32000);
alter table private.ai_runs add column output_tokens int check(output_tokens between 1 and 2000);
alter table private.ai_runs add column settled_at timestamptz;
alter table private.ai_runs add constraint ai_budget_settled check((charged_usd is null)=(settled_at is null));
create function private.ai_budget_check(company uuid) returns void language plpgsql security definer set search_path='' as $$
declare ceiling numeric; used numeric;
begin
 if auth.uid() is null or company<>(select private.company()) then raise exception 'budget_scope_denied' using errcode='42501';end if;
 perform pg_advisory_xact_lock(hashtextextended('upmo-ai:'||company::text,0));
 select b.monthly_limit_usd into ceiling from private.ai_monthly_budgets b where b.company_id=company;
 if ceiling is null then raise exception 'ai_budget_not_configured' using errcode='P0503';end if;
 select coalesce(sum(coalesce(r.charged_usd,r.reserved_usd)),0) into used from private.ai_runs r where r.company_id=company and r.created_at>=date_trunc('month',now() at time zone 'Asia/Tokyo') at time zone 'Asia/Tokyo';
 if used+0.04>ceiling then raise exception 'ai_monthly_budget' using errcode='P0429';end if;
end $$;
revoke all on function private.ai_budget_check(uuid) from public,anon;
grant execute on function private.ai_budget_check(uuid) to authenticated;
do $migration$
declare definition text; guard text; settlement text;
begin
 select pg_get_functiondef('public.upmo_rpc(text,text,bigint,uuid,text)'::regprocedure) into definition;
 guard:='if (select count(*) from private.ai_runs where company_id=actor.company_id and created_at>=date_trunc(''day'',now() at time zone ''UTC'') at time zone ''UTC'')>=20';
 if position(guard in definition)=0 then raise exception 'Unexpected daily quota guard';end if;
 definition:=replace(definition,guard,'if nullif(args->>''verificationKey'','''') is not null and (select count(*) from private.ai_runs where company_id=actor.company_id and created_at>=date_trunc(''day'',now() at time zone ''UTC'') at time zone ''UTC'')>=20');
 guard:='perform private.api_limit(''ai-user:''||actor.id::text,5);';
 if position(guard in definition)=0 then raise exception 'Unexpected AI reservation guard';end if;
 definition:=replace(definition,guard,'if nullif(args->>''verificationKey'','''') is null then perform private.ai_budget_check(actor.company_id);end if; '||guard);
 settlement:='update private.ai_runs set question_id=(result->>''id'')::uuid where id=ai_row.id;';
 if position(settlement in definition)=0 then raise exception 'Unexpected AI settlement';end if;
 definition:=replace(definition,settlement,'update private.ai_runs set question_id=(result->>''id'')::uuid,input_tokens=(args->>''inputTokens'')::int,output_tokens=(args->>''outputTokens'')::int,charged_usd=((args->>''inputTokens'')::numeric*0.75+(args->>''outputTokens'')::numeric*4.50)/1000000,settled_at=now() where id=ai_row.id;');
 execute definition;
end $migration$;
commit;
