-- Local verification first. Apply only to the upmo database when deploying this feature.
begin;
grant update(helpful) on public.questions to authenticated;
create policy question_feedback_update on public.questions for update to authenticated
 using(company_id=(select private.company()) and user_id=(select auth.uid()))
 with check(company_id=(select private.company()) and user_id=(select auth.uid()));
-- Administrators can inspect explicitly reported questions, still subject to source visibility and archive RLS.
do $policy$
declare expression text;
begin
 select pg_get_expr(polqual,polrelid) into expression from pg_policy where polrelid='public.questions'::regclass and polname='questions_read';
 if expression is null or position('(user_id = ( SELECT auth.uid() AS uid))' in expression)=0 then raise exception 'Unexpected question read policy';end if;
 expression:=replace(expression,'(user_id = ( SELECT auth.uid() AS uid))','((user_id = ( SELECT auth.uid() AS uid)) OR (helpful = false AND private.is_owner()))');
 execute 'alter policy questions_read on public.questions using ('||expression||')';
end $policy$;
create trigger questions_feedback_audit after update of helpful on public.questions for each row when (old.helpful is distinct from new.helpful) execute function private.audit_mutation();
create function private.question_feedback(question_id uuid) returns jsonb language plpgsql security invoker set search_path='' as $$
declare previous boolean;
begin
 select helpful into previous from public.questions where id=question_id and user_id=auth.uid() for update;
 if not found then raise exception 'not_found' using errcode='P0404';end if;
 if previous is distinct from false then
  update public.questions set helpful=false where id=question_id and user_id=auth.uid();

 end if;
 return jsonb_build_object('ok',true,'helpful',false);
end $$;
revoke all on function private.question_feedback(uuid) from public,anon;
grant execute on function private.question_feedback(uuid) to authenticated;
do $rpc$
declare definition text;
begin
 select pg_get_functiondef('public.upmo_rpc(text,text,bigint,uuid,text)'::regprocedure) into definition;
 if position('elsif p_operation=''question.save'' then' in definition)=0 then raise exception 'Unexpected RPC definition';end if;
 definition:=replace(definition,'elsif p_operation=''question.save'' then','elsif p_operation=''question.feedback'' then return private.question_feedback((args->>''id'')::uuid); elsif p_operation=''question.save'' then');
 definition:=replace(definition,'select id,question,answer,sources,generation,created_at from public.questions','select id,question,answer,sources,generation,helpful,created_at from public.questions');
 execute definition;
end $rpc$;
commit;
