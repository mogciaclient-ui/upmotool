import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("RLS: company isolation, personal folders, admin access, versions and denied writes", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      `create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select on storage.objects to authenticated;create function storage.foldername(text) returns text[] language sql immutable as $$ select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;`,
    );
    let sql = await readFile(
      new URL("../database/schema.sql", import.meta.url),
      "utf8",
    );
    // PGlite does not bundle pgvector or Supabase Storage. Only these adapters are mocked.
    sql = sql
      .replace(
        "create extension if not exists vector with schema extensions;",
        "",
      )
      .replace(
        "embedding extensions.vector(1536)",
        "embedding double precision[]",
      );
    const a = sql.indexOf("-- Invoke with the user");
    const b = sql.indexOf("-- Private bucket.", a);
    sql = sql.slice(0, a) + sql.slice(b);
    await db.exec(sql);
    const hardening = (
      await readFile(
        new URL("../database/hardening.sql", import.meta.url),
        "utf8",
      )
    ).replace(
      "revoke execute on function public.match_chunks(extensions.vector,integer) from public,anon;",
      "",
    );
    await db.exec(hardening);
    const co = "10000000-0000-4000-8000-000000000001",
      other = "10000000-0000-4000-8000-000000000002";
    const owner = "20000000-0000-4000-8000-000000000001",
      member = "20000000-0000-4000-8000-000000000002",
      colleague = "20000000-0000-4000-8000-000000000003",
      stranger = "20000000-0000-4000-8000-000000000004";
    const f = (i) => `30000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    const file = (i) =>
      `40000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
    await db.query(
      `insert into public.companies(id,name) values($1,'A'),($2,'B')`,
      [co, other],
    );
    for (const [id, company, role] of [
      [owner, co, "owner"],
      [member, co, "member"],
      [colleague, co, "member"],
      [stranger, other, "owner"],
    ]) {
      await db.query("insert into auth.users(id) values($1)", [id]);
      await db.query(
        "insert into public.users(id,company_id,kagimo_id,name,email,role,invited) values($1::uuid,$2::uuid,$1::text,$1::text,$1::text,$3,false)",
        [id, company, role],
      );
    }
    for (const [i, kind, person, company] of [
      [1, "shared", null, co],
      [2, "personal", member, co],
      [3, "personal", colleague, co],
      [4, "owner", owner, co],
      [5, "shared", null, other],
    ]) {
      await db.query(
        "insert into public.folders(id,company_id,name,kind,owner_id) values($1,$2,$3,$4,$5)",
        [f(i), company, "folder" + i, kind, person],
      );
      const path = `${company}/${f(i)}/${file(i)}/1/doc.txt`;
      await db.query(
        `insert into public.files(id,company_id,folder_id,name,kind,size_bytes,storage_path,status,current_version) values($1,$2,$3,$4,'TXT',10,$5,'ready',2)`,
        [file(i), company, f(i), "doc" + i, path],
      );
      await db.query(
        `insert into public.file_chunks(company_id,file_id,version,body) values($1,$2,1,'old'),($1,$2,2,'current')`,
        [company, file(i)],
      );
      await db.query(
        `insert into storage.objects(bucket_id,name) values('knowledge',$1)`,
        [path],
      );
    }
    const asUser = async (id, query) => {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        id,
      ]);
      await db.exec("set role authenticated");
      try {
        return (await db.query(query)).rows;
      } finally {
        await db.exec("reset role");
      }
    };
    assert.equal(
      (await asUser(member, "select * from public.folders")).length,
      2,
    );
    assert.equal(
      (await asUser(member, "select * from public.files")).length,
      2,
    );
    assert.equal(
      (await asUser(member, "select * from public.users")).length,
      1,
    );
    assert.equal(
      (await asUser(owner, "select * from public.folders")).length,
      4,
    );
    assert.equal(
      (await asUser(stranger, "select * from public.files")).length,
      1,
    );
    assert.equal(
      (await asUser(member, "select * from public.companies")).length,
      1,
    );
    const chunks = await asUser(member, "select body from public.file_chunks");
    assert.equal(chunks.length, 2);
    assert.ok(chunks.every((c) => c.body === "current"));
    assert.equal(
      (await asUser(member, "select * from storage.objects")).length,
      2,
    );
    assert.equal(
      (await asUser(owner, "select * from storage.objects")).length,
      4,
    );
    await db.query(`update public.files set deleted_at=now() where id=$1`, [
      file(1),
    ]);
    assert.equal(
      (await asUser(member, "select * from public.files")).length,
      1,
    );
    assert.equal(
      (await asUser(member, "select * from public.file_chunks")).length,
      1,
    );
    assert.equal(
      (await asUser(member, "select * from storage.objects")).length,
      1,
    );
    await assert.rejects(
      asUser(member, "update public.users set role='owner'"),
      /permission denied/,
    );
    await assert.rejects(
      db.query(
        "insert into public.files(company_id,folder_id,name,kind,size_bytes,storage_path) values($1,$2,'cross-company','TXT',10,'x')",
        [co, f(5)],
      ),
      /foreign key/,
    );
    await db.query(
      "insert into public.access_logs(company_id,action) values($1,'test')",
      [co],
    );
    await assert.rejects(
      db.exec("update public.access_logs set action='tampered'"),
      /append-only/,
    );
    await assert.rejects(
      db.exec("delete from public.access_logs"),
      /append-only/,
    );
    console.log(
      "Verified real PostgreSQL RLS policies; pgvector ranking and live Supabase Storage not covered.",
    );
  } finally {
    await db.close();
  }
});
