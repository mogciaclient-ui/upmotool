-- Read-only checks. Run only in the upmo project gbbybciyupgadxfndwyy.
select json_build_object(
 'table_count',(select count(*) from pg_tables where schemaname='public'),
 'rls_count',(select count(*) from pg_tables where schemaname='public' and rowsecurity),
 'policies',(select count(*) from pg_policies where schemaname='public'),
 'anon_table_grants',(select count(*) from information_schema.role_table_grants where table_schema='public' and grantee='anon'),
 'authenticated_write_grants',(select count(*) from information_schema.role_table_grants where table_schema='public' and grantee='authenticated' and privilege_type<>'SELECT'),
 'vector_schema',(select n.nspname from pg_extension e join pg_namespace n on n.oid=e.extnamespace where e.extname='vector'),
 'bucket_private',(select not public from storage.buckets where id='knowledge'),
 'storage_rls',(select rowsecurity from pg_tables where schemaname='storage' and tablename='objects'),
 'audit_trigger',(select count(*) from pg_trigger where tgname='immutable_access_log'),
 'rls_autofunction_anon_executable',has_function_privilege('anon','public.rls_auto_enable()','EXECUTE'),
 'rls_autofunction_authenticated_executable',has_function_privilege('authenticated','public.rls_auto_enable()','EXECUTE')
) as upmo_verification;
