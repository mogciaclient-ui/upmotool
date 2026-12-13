-- Apply to upmo only. Keep the current audited RPC body and add just the DOCX type.
begin;
do $migration$
declare definition text; previous text;
begin
 select pg_get_functiondef('public.upmo_rpc(text,text,bigint,uuid,text)'::regprocedure) into definition;
 if position('p_operation=''file.upload''' in definition)=0 then raise exception 'Expected upload-capable upmo RPC'; end if;
 previous:=definition;
 definition:=replace(definition,'not in(''pdf'',''txt'',''md'',''csv'')','not in(''pdf'',''docx'',''txt'',''md'',''csv'')');
 if position('not in(''pdf'',''docx'',''txt'',''md'',''csv'')' in definition)=0 then raise exception 'Unexpected upload type validation'; end if;
 if position('invalid_docx' in definition)=0 then
  if position(' raw_file:=decode(args->>''content'',''base64'');' in definition)=0 then raise exception 'Unexpected original-byte validation'; end if;
  definition:=replace(definition,' raw_file:=decode(args->>''content'',''base64'');',' raw_file:=decode(args->>''content'',''base64''); if args->>''kind''=''docx'' and substring(raw_file from 1 for 4)<>decode(''504b0304'',''hex'') then raise exception ''invalid_docx'' using errcode=''22023'';end if;');
 end if;
 if previous<>definition then execute definition; end if;
end $migration$;
commit;
