-- upmo verification only. Originals stay in a private, RLS-protected DB table.
begin;
create table private.file_blobs(file_id uuid primary key references public.files(id),company_id uuid not null references public.companies(id),content bytea not null check(octet_length(content) between 1 and 2097152));
create index file_blobs_company on private.file_blobs(company_id);
alter table private.file_blobs enable row level security;
alter table private.file_blobs force row level security;
revoke all on private.file_blobs from public,anon,authenticated,upmo_runtime;
grant select,insert on private.file_blobs to upmo_api;
create policy blob_read on private.file_blobs for select to upmo_api using(company_id=(select private.company()) and exists(select 1 from public.files f where f.id=file_id));
create policy blob_insert on private.file_blobs for insert to upmo_api with check(company_id=(select private.company()) and exists(select 1 from public.files f where f.id=file_id and private.folder_write(f.folder_id)));
grant insert on public.files,public.file_versions,public.file_chunks to upmo_api;
create policy files_insert on public.files for insert to upmo_api with check(company_id=(select private.company()) and updated_by=(select auth.uid()) and private.folder_write(folder_id));
create policy file_versions_insert on public.file_versions for insert to upmo_api with check(company_id=(select private.company()) and updated_by=(select auth.uid()) and exists(select 1 from public.files f where f.id=file_id and private.folder_write(f.folder_id)));
create policy chunks_insert on public.file_chunks for insert to upmo_api with check(company_id=(select private.company()) and file_id is not null and page_id is null and exists(select 1 from public.files f where f.id=file_id and private.folder_write(f.folder_id)));
create trigger files_audit after insert on public.files for each row execute function private.audit_mutation();
-- Only a capacity boolean is returned; source data never crosses tenant boundaries.
create function private.upload_capacity(company uuid,bytes int) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or company<>private.company() then return false;end if;
 return bytes between 1 and 2097152 and (select coalesce(sum(octet_length(content)),0) from private.file_blobs where company_id=company)+bytes<=20971520 and (select coalesce(sum(octet_length(content)),0) from private.file_blobs)+bytes<=52428800;
end $$;
revoke all on function private.upload_capacity(uuid,int) from public,anon,authenticated,upmo_runtime;
grant execute on function private.upload_capacity(uuid,int) to upmo_api;
create or replace function public.upmo_rpc(p_operation text,p_payload text,p_timestamp bigint,p_nonce uuid,p_signature text) returns jsonb language plpgsql security definer set search_path='' as $$
declare
 signing_key bytea;expected bytea;args jsonb;session_row private.sessions;actor record;result jsonb;page_row public.pages;folder_row public.folders;previous_body jsonb;source_rows jsonb;history_sources jsonb;answer_text text;selected_ids uuid[];found_count int;expires_ms int;new_file public.files;raw_file bytea;part jsonb;ai_row private.ai_runs;ai_fingerprint text;ai_id uuid;
begin
 -- No claim supplied by an API caller is an identity. Only the signed session lookup sets it below.
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('request.jwt.claims','{}',true);
 if p_operation is null or length(p_operation)>40 or p_payload is null or octet_length(p_payload)>(case when p_operation='file.upload' then 4000000 else 256000 end) or p_nonce is null or p_timestamp is null or abs(extract(epoch from clock_timestamp())-p_timestamp)>60 or p_signature is null or p_signature!~'^[a-f0-9]{64}$' then raise exception 'invalid_rpc_signature' using errcode='42501';end if;
 select c.signing_key into signing_key from private.rpc_config c where c.id;
 if signing_key is null then raise exception 'rpc_not_configured' using errcode='P0503';end if;
 expected:=extensions.hmac(convert_to(p_timestamp::text||E'\n'||p_nonce::text||E'\n'||p_operation||E'\n'||p_payload,'UTF8'),signing_key,'sha256');
 -- Hash both values before equality; comparison timing cannot expose the expected MAC prefix.
 if extensions.digest(decode(p_signature,'hex'),'sha256')<>extensions.digest(expected,'sha256') then raise exception 'invalid_rpc_signature' using errcode='42501';end if;
 delete from private.rpc_nonces where created_at<now()-interval '2 minutes';
 begin insert into private.rpc_nonces(id) values(p_nonce);exception when unique_violation then raise exception 'rpc_replay' using errcode='42501';end;
 args:=p_payload::jsonb;
 if jsonb_typeof(args)<>'object' then raise exception 'invalid_rpc_payload' using errcode='22023';end if;
 if p_operation='health' then
 return jsonb_build_object('status','connected','transport','supabase-https-rpc','project','gbbybciyupgadxfndwyy','role',current_user,'publicTables',(select count(*) from pg_tables where schemaname='public'),'rlsTables',(select count(*) from pg_tables where schemaname='public' and rowsecurity));
 elsif p_operation='flow.create' then
 perform private.api_limit('login:global',60);
 delete from private.login_flows where expires_at<now() or browser_hash=args->>'previousBrowserHash';
 insert into private.login_flows(browser_hash,state_hash,verifier,nonce) values(args->>'browserHash',args->>'stateHash',args->>'verifier',args->>'nonce');return '{}'::jsonb;
 elsif p_operation='flow.consume' then
 delete from private.login_flows where browser_hash=args->>'browserHash' and state_hash=args->>'stateHash' and expires_at>now() returning jsonb_build_object('verifier',verifier,'nonce',nonce) into result;
 if result is null then raise exception 'expired_flow' using errcode='P0400';end if;return result;
 elsif p_operation='auth.failure' then
 perform private.api_limit('auth-failure:global',120);insert into private.auth_events(code) values(left(args->>'code',100));return '{}'::jsonb;
 elsif p_operation='session.create' then
 if args->>'issuer'<>'https://www.kagimo.app' then raise exception 'invalid_issuer' using errcode='42501';end if;
 select * into actor from private.identity(args->>'issuer',args->>'subject',args->>'email');
 if actor.id is null then raise exception 'not_invited' using errcode='P0403';end if;
 expires_ms:=(args->>'expiresMs')::int;if expires_ms<1 or expires_ms>600000 then raise exception 'invalid_expiry' using errcode='22023';end if;
 update private.sessions set revoked_at=now() where token_hash=args->>'previousHash' and revoked_at is null;
 insert into private.sessions(token_hash,user_id,issuer,subject,email,access_token,expires_at) values(args->>'tokenHash',actor.id,args->>'issuer',args->>'subject',actor.email,args->>'accessToken',now()+expires_ms*interval '1 millisecond');
 perform set_config('request.jwt.claim.sub',actor.id::text,true);perform private.record_access('login','kagimo');return jsonb_build_object('actor',to_jsonb(actor));
 elsif p_operation='session.logout' then
 update private.sessions set revoked_at=now() where token_hash=args->>'tokenHash' and revoked_at is null returning * into session_row;
 if session_row.token_hash is not null then
 select * into actor from private.identity(session_row.issuer,session_row.subject,session_row.email);
 if actor.id is not null then perform set_config('request.jwt.claim.sub',actor.id::text,true);perform private.record_access('logout','upmo');else insert into private.auth_events(code) values('logout_revoked_identity');end if;
 end if;return '{}'::jsonb;
 end if;
 -- Every data request revalidates session + current identity binding + current role.
 select * into session_row from private.sessions where token_hash=args->>'tokenHash' and revoked_at is null and expires_at>now() and last_seen_at>now()-interval '15 minutes' for update;
 if session_row.token_hash is null then raise exception 'session_expired' using errcode='P0401';end if;
 select * into actor from private.identity(session_row.issuer,session_row.subject,session_row.email);
 if actor.id is null then raise exception 'access_revoked' using errcode='P0401';end if;
 perform private.api_limit('session:'||session_row.token_hash,120);
 if p_operation='session.inspect' then return jsonb_build_object('actor',to_jsonb(actor),'subject',session_row.subject,'email',session_row.email,'accessToken',session_row.access_token);end if;
 update private.sessions set last_seen_at=now() where token_hash=session_row.token_hash;
 perform set_config('request.jwt.claim.sub',actor.id::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor.id,'role','authenticated')::text,true);
 if p_operation='workspace' then
 if actor.role='owner' and exists(select 1 from public.folders where kind='personal' and owner_id<>actor.id) then perform private.record_access('view','workspace:employee-personal-folders');end if;
 return jsonb_build_object('actor',to_jsonb(actor),
 'folders',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from(select id,name,kind,owner_id,parent_id,color from public.folders order by name limit 500)t),
 'files',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from(select id,folder_id,name,kind,size_bytes,status,current_version,updated_at from public.files order by updated_at desc limit 200)t),
 'pages',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from(select id,folder_id,title,current_version,updated_at from public.pages order by updated_at desc limit 200)t),
 'questions',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from(select id,question,answer,sources,generation,created_at from public.questions order by created_at desc limit 20)t),
 'members',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from(select id,name,email,role,invited,last_login from public.users order by name limit 200)t),
 'logs',case when actor.role='owner' then(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from(select id,created_at,user_id,action,target,ip,device,attention from public.access_logs order by created_at desc limit 200)t) else '[]'::jsonb end);
 elsif p_operation='folder.create' then
 if args->>'kind' not in('personal','shared','owner') or length(btrim(args->>'name')) not between 1 and 120 then raise exception 'invalid_folder' using errcode='22023';end if;
 insert into public.folders(company_id,name,kind,owner_id,parent_id) values(actor.company_id,args->>'name',args->>'kind',case when args->>'kind'='personal' then actor.id else null end,nullif(args->>'parentId','')::uuid) returning * into folder_row;return jsonb_build_object('id',folder_row.id);
 elsif p_operation='page.read' then
 select * into page_row from public.pages where id=(args->>'id')::uuid;if page_row.id is null then raise exception 'not_found' using errcode='P0404';end if;
 perform private.record_access('view',page_row.id::text);
 return jsonb_build_object('page',to_jsonb(page_row),'versions',(select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from(select version,updated_at,updated_by from public.page_versions where page_id=page_row.id order by version desc limit 50)t));
 elsif p_operation='page.save' then
 if length(btrim(args->>'title')) not between 1 and 200 or length(btrim(args->>'body')) not between 1 and 100000 then raise exception 'invalid_page' using errcode='22023';end if;
 if nullif(args->>'id','') is null then
 insert into public.pages(company_id,folder_id,title,body,updated_by) values(actor.company_id,(args->>'folderId')::uuid,args->>'title',jsonb_build_object('text',args->>'body'),actor.id) returning * into page_row;
 else
 update public.pages set title=args->>'title',body=jsonb_build_object('text',args->>'body'),updated_by=actor.id where id=(args->>'id')::uuid and current_version=(args->>'version')::int returning * into page_row;
 if page_row.id is null then raise exception 'version_conflict' using errcode='P0409';end if;
 end if;return jsonb_build_object('id',page_row.id,'current_version',page_row.current_version);
 elsif p_operation='page.restore' then
 select body into previous_body from public.page_versions where page_id=(args->>'id')::uuid and version=(args->>'version')::int;if previous_body is null then raise exception 'not_found' using errcode='P0404';end if;
 update public.pages set body=previous_body,updated_by=actor.id where id=(args->>'id')::uuid and current_version=(args->>'expectedVersion')::int returning * into page_row;
 if page_row.id is null then raise exception 'version_conflict' using errcode='P0409';end if;return jsonb_build_object('id',page_row.id,'current_version',page_row.current_version);
 elsif p_operation='file.authorize' then
 if not private.folder_write((args->>'folderId')::uuid) then raise exception 'folder_denied' using errcode='42501';end if;
 perform private.api_limit('upload:'||actor.id::text,5);return '{}'::jsonb;
 elsif p_operation='file.upload' then
 if not private.folder_write((args->>'folderId')::uuid) then raise exception 'folder_denied' using errcode='42501';end if;
 if coalesce(length(args->>'name'),0) not between 1 and 200 or args->>'name' ~ '[\x00-\x1f/\\]' or coalesce(args->>'kind','') not in('pdf','docx','txt','md','csv') or jsonb_typeof(args->'chunks') is distinct from 'array' then raise exception 'invalid_file' using errcode='22023';end if;
 if jsonb_array_length(args->'chunks') not between 1 and 200 then raise exception 'invalid_chunks' using errcode='22023';end if;
 raw_file:=decode(args->>'content','base64');
 if raw_file is null or octet_length(raw_file) not between 1 and 2097152 then raise exception 'invalid_file_size' using errcode='22023';end if;
 if args->>'kind'='pdf' and substring(raw_file from 1 for 5)<>convert_to('%PDF-','UTF8') then raise exception 'invalid_pdf' using errcode='22023';end if;
 if args->>'kind'='docx' and substring(raw_file from 1 for 4)<>decode('504b0304','hex') then raise exception 'invalid_docx' using errcode='22023';end if;
 if (select coalesce(sum(length(value->>'body')),0) from jsonb_array_elements(args->'chunks'))>120000 then raise exception 'invalid_text_size' using errcode='22023';end if;
 for part in select value from jsonb_array_elements(args->'chunks') loop
 if coalesce(length(btrim(part->>'body')),0) not between 1 and 1200 or part->>'page' is null or (part->>'page')::int not between 1 and 100 then raise exception 'invalid_chunk' using errcode='22023';end if;
 end loop;
 perform pg_advisory_xact_lock(487001,20);
 if not private.upload_capacity(actor.company_id,octet_length(raw_file)) then raise exception 'upload_quota' using errcode='P0429';end if;
 perform private.api_limit('upload-save:'||actor.id::text,5);
 insert into public.files(company_id,folder_id,name,kind,size_bytes,storage_path,status,updated_by) values(actor.company_id,(args->>'folderId')::uuid,args->>'name',args->>'kind',octet_length(raw_file),'private-db/'||gen_random_uuid()::text,'ready',actor.id) returning * into new_file;
 insert into private.file_blobs(file_id,company_id,content) values(new_file.id,actor.company_id,raw_file);
 insert into public.file_versions(company_id,file_id,version,storage_path,size_bytes,updated_by) values(actor.company_id,new_file.id,1,new_file.storage_path,new_file.size_bytes,actor.id);
 insert into public.file_chunks(company_id,file_id,version,page_number,body) select actor.company_id,new_file.id,1,(value->>'page')::int,value->>'body' from jsonb_array_elements(args->'chunks');
 return jsonb_build_object('id',new_file.id,'name',new_file.name,'status','ready','chunks',jsonb_array_length(args->'chunks'));
 elsif p_operation='file.download' then
 select f.* into new_file from public.files f where f.id=(args->>'id')::uuid;
 if new_file.id is null then raise exception 'not_found' using errcode='P0404';end if;
 select jsonb_build_object('name',new_file.name,'content',encode(b.content,'base64')) into result from private.file_blobs b where b.file_id=new_file.id;
 if result is null then raise exception 'not_found' using errcode='P0404';end if;
 perform private.record_access('view',new_file.id::text);return result;
 elsif p_operation='question.sources' then
 return (select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from(select c.id,c.body,c.page_number,c.page_id,c.file_id,coalesce(p.title,f.name) as name,fo.name as folder from public.file_chunks c left join public.pages p on p.id=c.page_id left join public.files f on f.id=c.file_id join public.folders fo on fo.id=coalesce(p.folder_id,f.folder_id) where(nullif(args->>'folderId','') is null or fo.id=(args->>'folderId')::uuid) order by c.id limit 1000)t);
 elsif p_operation='question.context' then
 return (select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
 select q.id,q.question from public.questions q where q.user_id=actor.id and q.id=any(array(select value::uuid from jsonb_array_elements_text(coalesce(args->'ids','[]'::jsonb))))
 and jsonb_array_length(q.sources)>0 and not exists(select 1 from jsonb_array_elements(q.sources) s where not exists(select 1 from public.file_chunks c where c.id=(s->>'id')::uuid and c.body=s->>'excerpt' and (nullif(args->>'folderId','') is null or exists(select 1 from public.pages p where p.id=c.page_id and p.folder_id=(args->>'folderId')::uuid) or exists(select 1 from public.files f where f.id=c.file_id and f.folder_id=(args->>'folderId')::uuid))))
 order by q.created_at desc limit 2)t);
 elsif p_operation='question.ai.reserve' then
 if length(btrim(args->>'question')) not between 1 and 2000 or jsonb_typeof(args->'sourceIds')<>'array' or jsonb_array_length(args->'sourceIds') not between 1 and 3 then raise exception 'invalid_question' using errcode='22023';end if;
 select array_agg(value::uuid) into selected_ids from jsonb_array_elements_text(args->'sourceIds');
 select count(*),encode(extensions.digest(coalesce(string_agg(c.id::text||c.body,E'\n' order by c.id),''),'sha256'),'hex') into found_count,ai_fingerprint from public.file_chunks c where c.id=any(selected_ids);
 if found_count<>cardinality(selected_ids) then raise exception 'source_changed' using errcode='P0409';end if;
 -- Serialize reservations across serverless instances, for the company rather than browser/session.
 perform pg_advisory_xact_lock(hashtextextended('upmo-ai:'||actor.company_id::text,0));
 if (select count(*) from private.ai_runs where company_id=actor.company_id and created_at>=date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')>=20 then raise exception 'ai_daily_limit' using errcode='P0429';end if;
 if nullif(args->>'verificationKey','') is not null then
 if args->>'verificationKey' !~ '^[a-z0-9-]{16,100}$' then raise exception 'invalid_budget' using errcode='22023';end if;
 if (select count(*) from private.ai_runs where company_id=actor.company_id and verification_key=args->>'verificationKey')>=2 then raise exception 'ai_verification_limit' using errcode='P0429';end if;
 end if;
 perform private.api_limit('ai-user:'||actor.id::text,5);
 insert into private.ai_runs(company_id,user_id,question,source_ids,source_fingerprint,verification_key) values(actor.company_id,actor.id,args->>'question',selected_ids,ai_fingerprint,nullif(args->>'verificationKey','')) returning id into ai_id;
 return jsonb_build_object('id',ai_id);
 elsif p_operation='question.ai.save' then
 select * into ai_row from private.ai_runs where id=(args->>'requestId')::uuid and user_id=actor.id and company_id=actor.company_id and question_id is null and created_at>now()-interval '2 minutes' for update;
 if ai_row.id is null then raise exception 'invalid_generation' using errcode='P0409';end if;
 selected_ids:=ai_row.source_ids;
 select count(*),encode(extensions.digest(coalesce(string_agg(c.id::text||c.body,E'\n' order by c.id),''),'sha256'),'hex') into found_count,ai_fingerprint from public.file_chunks c where c.id=any(selected_ids);
 if found_count<>cardinality(selected_ids) or ai_fingerprint<>ai_row.source_fingerprint then raise exception 'source_changed' using errcode='P0409';end if;
 if args->>'answer' is null or args->>'model' is null or args->>'inputTokens' is null or args->>'outputTokens' is null or length(btrim(args->>'answer')) not between 1 and 12000 or args->>'model'<>'gpt-5.4-mini-2026-03-17' or (args->>'inputTokens')::int not between 1 and 32000 or (args->>'outputTokens')::int not between 1 and 2000 then raise exception 'invalid_generation' using errcode='22023';end if;
 select jsonb_agg(jsonb_build_object('id',c.id,'body',c.body,'name',coalesce(p.title,f.name),'file_id',c.file_id,'page_id',c.page_id,'page_number',c.page_number) order by s.ord),jsonb_agg(jsonb_build_object('id',c.id,'fileId',c.file_id,'pageId',c.page_id,'pageNumber',c.page_number,'name',coalesce(p.title,f.name),'excerpt',c.body) order by s.ord) into source_rows,history_sources from unnest(selected_ids) with ordinality s(id,ord) join public.file_chunks c on c.id=s.id left join public.pages p on p.id=c.page_id left join public.files f on f.id=c.file_id;
 insert into public.questions(company_id,user_id,question,answer,sources,generation) values(actor.company_id,actor.id,ai_row.question,args->>'answer',history_sources,jsonb_build_object('mode','generated','model',args->>'model','inputTokens',(args->>'inputTokens')::int,'outputTokens',(args->>'outputTokens')::int)) returning jsonb_build_object('id',id,'question',question,'answer',answer,'sources',source_rows,'mode','generated','generation',generation) into result;
 update private.ai_runs set question_id=(result->>'id')::uuid where id=ai_row.id;
 return result;
 elsif p_operation='question.save' then
 if length(btrim(args->>'question')) not between 1 and 2000 or jsonb_typeof(args->'sourceIds')<>'array' or jsonb_array_length(args->'sourceIds')>3 then raise exception 'invalid_question' using errcode='22023';end if;
 select array_agg(value::uuid) into selected_ids from jsonb_array_elements_text(args->'sourceIds');
 select count(*) into found_count from public.file_chunks where id=any(selected_ids);
 if found_count<>coalesce(cardinality(selected_ids),0) then raise exception 'source_changed' using errcode='P0409';end if;
 select coalesce(jsonb_agg(jsonb_build_object('id',c.id,'body',c.body,'name',coalesce(p.title,f.name),'file_id',c.file_id,'page_id',c.page_id,'page_number',c.page_number) order by s.ord),'[]'::jsonb),coalesce(jsonb_agg(jsonb_build_object('id',c.id,'fileId',c.file_id,'pageId',c.page_id,'pageNumber',c.page_number,'name',coalesce(p.title,f.name),'excerpt',c.body) order by s.ord),'[]'::jsonb),coalesce(string_agg(c.body||' ['||s.ord||']',E'\n\n' order by s.ord),'閲覧できる資料に答えは見つかりませんでした。') into source_rows,history_sources,answer_text from unnest(selected_ids) with ordinality s(id,ord) join public.file_chunks c on c.id=s.id left join public.pages p on p.id=c.page_id left join public.files f on f.id=c.file_id;
 insert into public.questions(company_id,user_id,question,answer,sources) values(actor.company_id,actor.id,args->>'question',answer_text,history_sources) returning jsonb_build_object('id',id,'question',question,'answer',answer,'sources',source_rows,'mode','extractive') into result;return result;
 elsif p_operation='member.role' then
 perform private.upmo_change_role((args->>'id')::uuid,args->>'role');return jsonb_build_object('ok',true);
 else raise exception 'unsupported_action' using errcode='22023';
 end if;
end $$;

notify pgrst,'reload schema';
commit;
