import { readFile } from "node:fs/promises";
import { createHmac, randomUUID } from "node:crypto";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
const key = Buffer.alloc(32, 7);
export const sign = (
  op,
  payload,
  nonce = randomUUID(),
  timestamp = Math.floor(Date.now() / 1000),
) => {
  const text = JSON.stringify(payload);
  return [
    op,
    text,
    timestamp,
    nonce,
    createHmac("sha256", key)
      .update(`${timestamp}\n${nonce}\n${op}\n${text}`)
      .digest("hex"),
  ];
};
export async function initialize() {
  const db = new PGlite({ extensions: { pgcrypto } });
  await db.exec(
    `create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;grant usage on schema auth to authenticated;create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);create table storage.objects(id uuid default gen_random_uuid(),bucket_id text,name text);alter table storage.objects enable row level security;grant usage on schema storage to authenticated;grant select on storage.objects to authenticated;create function storage.foldername(text) returns text[] language sql immutable as $$ select (string_to_array($1,'/'))[1:array_length(string_to_array($1,'/'),1)-1] $$;`,
  );
  let sql = await readFile(
    new URL("../database/schema.sql", import.meta.url),
    "utf8",
  );
  sql = sql
    .replace(
      "create extension if not exists vector with schema extensions;",
      "",
    )
    .replace(
      "embedding extensions.vector(1536)",
      "embedding double precision[]",
    );
  sql =
    sql.slice(0, sql.indexOf("-- Invoke with the user")) +
    sql.slice(sql.indexOf("-- Private bucket."));
  await db.exec(sql);
  await db.exec(
    await readFile(new URL("../database/api.sql", import.meta.url), "utf8"),
  );
  await db.exec(
    await readFile(
      new URL("../database/rest-api.sql", import.meta.url),
      "utf8",
    ),
  );
  await db.exec(
    await readFile(new URL("../database/ai-api.sql", import.meta.url), "utf8"),
  );
  await db.query("insert into private.rpc_config(signing_key) values($1)", [
    key,
  ]);
  return db;
}
