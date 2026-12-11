import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
const id = (prefix, i) =>
  `${prefix}0000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
test("audited API policies: atomic snapshots, concurrency, tenant boundaries and roles", async () => {
  const db = new PGlite();
  try {
    await db.exec(
      `create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select on storage.objects to authenticated;create function storage.foldername(text) returns text[] language sql immutable as $$ select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;`,
    );
    let schema = await readFile(
      new URL("../database/schema.sql", import.meta.url),
      "utf8",
    );
    schema = schema
      .replace(
        "create extension if not exists vector with schema extensions;",
        "",
      )
      .replace(
        "embedding extensions.vector(1536)",
        "embedding double precision[]",
      );
    schema =
      schema.slice(0, schema.indexOf("-- Invoke with the user")) +
      schema.slice(schema.indexOf("-- Private bucket."));
    await db.exec(schema);
    const company = id("1", 1),
      other = id("1", 2),
      owner = id("2", 1),
      member = id("2", 2),
      colleague = id("2", 3),
      stranger = id("2", 4),
      shared = id("3", 1),
      personal = id("3", 2),
      foreign = id("3", 3);
    await db.query(
      "insert into public.companies(id,name) values($1,'A'),($2,'B')",
      [company, other],
    );
    for (const [user, c, role] of [
      [owner, company, "owner"],
      [member, company, "member"],
      [colleague, company, "member"],
      [stranger, other, "owner"],
    ]) {
      await db.query("insert into auth.users(id) values($1)", [user]);
      await db.query(
        "insert into public.users(id,company_id,kagimo_id,name,email,role,invited) values($1,$2,$3,$3,$3,$4,false)",
        [user, c, user, role],
      );
    }
    await db.query(
      `insert into public.folders(id,company_id,name,kind,owner_id) values($1,$4,'Shared','shared',null),($2,$4,'Personal','personal',$5),($3,$6,'Foreign','shared',null)`,
      [shared, personal, foreign, company, colleague, other],
    );
    await db.exec(
      await readFile(new URL("../database/api.sql", import.meta.url), "utf8"),
    );
    const asUser = async (user, sql, params = []) => {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        user,
      ]);
      await db.exec("set role authenticated");
      try {
        return await db.query(sql, params);
      } finally {
        await db.exec("reset role");
      }
    };
    const page = (
      await asUser(
        member,
        "insert into public.pages(company_id,folder_id,title,body,updated_by) values($1,$2,'Rule',$3,$4) returning id,current_version",
        [company, shared, { text: "Before" }, member],
      )
    ).rows[0];
    assert.equal(page.current_version, 1);
    assert.equal(
      (await db.query("select * from public.page_versions")).rows.length,
      1,
    );
    assert.equal(
      (await db.query("select * from public.access_logs")).rows.length,
      1,
    );
    const chunk = (await asUser(member, "select id from public.file_chunks"))
      .rows[0];
    await asUser(
      member,
      "insert into public.questions(company_id,user_id,question,answer,sources) values($1,$2,'Q','Before',$3)",
      [company, member, [{ id: chunk.id, pageId: page.id }]],
    );
    assert.equal(
      (await asUser(member, "select * from public.questions")).rows.length,
      1,
    );
    await asUser(
      member,
      "update public.pages set body=$1,updated_by=$2 where id=$3 and current_version=1",
      [{ text: "After" }, member, page.id],
    );
    assert.equal(
      (await db.query("select * from public.page_versions")).rows.length,
      2,
    );
    assert.equal(
      (await asUser(member, "select * from public.questions")).rows.length,
      0,
      "history must not retain revoked/outdated chunks",
    );
    const stale = await asUser(
      member,
      "update public.pages set body=$1,updated_by=$2 where id=$3 and current_version=1 returning id",
      [{ text: "Stale" }, member, page.id],
    );
    assert.equal(stale.rows.length, 0);
    assert.equal(
      (await db.query("select current_version from public.pages")).rows[0]
        .current_version,
      2,
    );
    await assert.rejects(
      asUser(
        member,
        "insert into public.pages(company_id,folder_id,title,body,updated_by) values($1,$2,'Private','{}',$3)",
        [company, personal, member],
      ),
      /row-level security/,
    );
    await assert.rejects(
      asUser(
        member,
        "insert into public.pages(company_id,folder_id,title,body,updated_by) values($1,$2,'Foreign','{}',$3)",
        [company, foreign, member],
      ),
      /row-level security/,
    );
    await assert.rejects(
      asUser(member, "update public.pages set updated_by=$1 where id=$2", [
        colleague,
        page.id,
      ]),
      /invalid_page_actor/,
    );
    await assert.rejects(
      asUser(member, "select private.upmo_change_role($1,'owner')", [member]),
      /owner_required/,
    );
    await assert.rejects(
      asUser(owner, "select private.upmo_change_role($1,'member')", [owner]),
      /self_role_change_denied/,
    );
    await assert.rejects(
      asUser(owner, "select private.upmo_change_role($1,'member')", [stranger]),
      /member_not_found/,
    );
    await asUser(owner, "select private.upmo_change_role($1,'owner')", [
      member,
    ]);
    assert.equal(
      (await db.query("select role from public.users where id=$1", [member]))
        .rows[0].role,
      "owner",
    );
    const blocked = id("4", 9);
    await db.exec(
      `alter table public.access_logs add constraint reject_test_target check(target<>'${blocked}')`,
    );
    await assert.rejects(
      asUser(
        member,
        "insert into public.pages(id,company_id,folder_id,title,body,updated_by) values($1,$2,$3,'Audit failure','{}',$4)",
        [blocked, company, shared, member],
      ),
      /reject_test_target/,
    );
    assert.equal(
      (await db.query("select * from public.pages where id=$1", [blocked])).rows
        .length,
      0,
      "audit failure must roll back data",
    );
    assert.equal(
      (
        await db.query("select * from public.page_versions where page_id=$1", [
          blocked,
        ])
      ).rows.length,
      0,
      "audit failure must roll back snapshots",
    );
    await db.exec("set role upmo_runtime");
    try {
      assert.equal(
        (await db.query("select * from private.sessions")).rows.length,
        0,
      );
      await assert.rejects(
        db.query("select * from public.pages"),
        /permission denied/,
      );
    } finally {
      await db.exec("reset role");
    }
  } finally {
    await db.close();
  }
});
