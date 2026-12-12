import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, writeFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";
import { initialize } from "../scripts/local-ai-fixture.mjs";
import {
  createBackup,
  inspectBackup,
  restoreBackup,
} from "../lib/local/backup.mjs";

test("encrypted local snapshot restores data, PDF bytes, roles, RLS and immutable audit without changing source", async () => {
  const dir = await mkdtemp(join(tmpdir(), "upmo-recovery-")),
    key = randomBytes(32),
    source = await initialize();
  let restored;
  try {
    await source.exec(
      await readFile("database/ai-verification-budget.sql", "utf8"),
    );
    await source.exec(await readFile("database/uploads-api.sql", "utf8"));
    const company = "10000000-0000-4000-8000-000000000001",
      other = "10000000-0000-4000-8000-000000000002",
      owner = "20000000-0000-4000-8000-000000000001",
      stranger = "20000000-0000-4000-8000-000000000002";
    await source.query(
      "insert into public.companies(id,name) values($1,'before'),($2,'other')",
      [company, other],
    );
    for (const [id, co] of [
      [owner, company],
      [stranger, other],
    ]) {
      await source.query("insert into auth.users(id) values($1)", [id]);
      await source.query(
        "insert into public.users(id,company_id,kagimo_id,name,email,role,invited) values($1::uuid,$2::uuid,$1::text,'test','test@example.invalid','owner',false)",
        [id, co],
      );
    }
    await source.query(
      "insert into public.access_logs(company_id,user_id,action) values($1,$2,'backup.fixture')",
      [company, owner],
    );
    await source.query("select set_config('request.jwt.claim.sub',$1,false)", [
      owner,
    ]);
    const folder = "30000000-0000-4000-8000-000000000001";
    const fileId = "40000000-0000-4000-8000-000000000001";
    await source.query(
      "insert into public.folders(id,company_id,name,kind) values($1,$2,'Recovery','shared')",
      [folder, company],
    );
    const pdf = await readFile("tests/fixtures/upload-guide.pdf");
    await source.query(
      "insert into public.files(id,company_id,folder_id,name,kind,size_bytes,storage_path,status) values($1,$2,$3,'guide.pdf','pdf',$4,'local/guide.pdf','ready')",
      [fileId, company, folder, pdf.length],
    );
    await source.query(
      "insert into private.file_blobs(file_id,company_id,content) values($1,$2,$3)",
      [fileId, company, pdf],
    );
    await source.query(
      "insert into public.pages(company_id,folder_id,title,body,updated_by) values($1,$2,'Recovery page','{\"text\":\"original\"}',$3)",
      [company, folder, owner],
    );
    const originalLogs = (
      await source.query("select count(*)::int n from public.access_logs")
    ).rows[0].n;
    const file = join(dir, "snapshot.upmobak");
    await createBackup(source, key, file);
    assert.equal((await stat(file)).mode & 0o777, 0o600);
    assert.equal(
      (await readFile(file)).includes(Buffer.from("test@example.invalid")),
      false,
    );
    await assert.rejects(createBackup(source, key, file), /EEXIST/);
    await assert.rejects(inspectBackup(file, randomBytes(32)));
    const tampered = await readFile(file);
    tampered[tampered.length - 1] ^= 1;
    await writeFile(join(dir, "damaged"), tampered);
    await assert.rejects(
      restoreBackup(join(dir, "damaged"), key, join(dir, "bad")),
    );
    await assert.rejects(stat(join(dir, "bad")), /ENOENT/);
    await source.query("update public.companies set name='after' where id=$1", [
      company,
    ]);
    const target = join(dir, "restored");
    ({ db: restored } = await restoreBackup(file, key, target));
    await assert.rejects(restoreBackup(file, key, target), /EEXIST/);
    assert.equal(
      (
        await restored.query("select name from public.companies where id=$1", [
          company,
        ])
      ).rows[0].name,
      "before",
    );
    assert.equal(
      (
        await source.query("select name from public.companies where id=$1", [
          company,
        ])
      ).rows[0].name,
      "after",
    );
    assert.deepEqual(
      Buffer.from(
        (await restored.query("select content as data from private.file_blobs"))
          .rows[0].data,
      ),
      pdf,
    );
    assert.equal(
      (await restored.query("select count(*)::int n from public.access_logs"))
        .rows[0].n,
      originalLogs,
    );
    assert.equal(
      (await restored.query("select count(*)::int n from public.page_versions"))
        .rows[0].n,
      1,
    );
    assert.equal(
      (await restored.query("select body from public.pages")).rows[0].body.text,
      "original",
    );
    assert.equal(
      (
        await restored.query(
          "select relrowsecurity from pg_class where oid='public.files'::regclass",
        )
      ).rows[0].relrowsecurity,
      true,
    );
    await assert.rejects(
      restored.exec("update public.access_logs set action='changed'"),
      /append-only/,
    );
    assert.equal(
      (
        await restored.query(
          "select rolcanlogin,rolbypassrls from pg_roles where rolname='upmo_api'",
        )
      ).rows[0].rolbypassrls,
      false,
    );
    await restored.exec(
      `set role authenticated; select set_config('request.jwt.claim.sub','${stranger}',false)`,
    );
    assert.deepEqual(
      (await restored.query("select id from public.companies")).rows.map(
        (r) => r.id,
      ),
      [other],
    );
    await assert.rejects(
      restored.query("select * from private.file_blobs"),
      /permission denied/,
    );
    await restored.exec("reset role");
  } finally {
    await restored?.close();
    await source.close();
    await rm(dir, { recursive: true, force: true });
  }
});
