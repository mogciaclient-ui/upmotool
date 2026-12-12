import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { initialize } from "../scripts/local-ai-fixture.mjs";
test("personal-folder policy keeps employee data private and owners can read every employee without expanding write rights", async () => {
  const db = await initialize();
  const co = "10000000-0000-4000-8000-000000000001",
    otherCo = "10000000-0000-4000-8000-000000000002";
  const ids = [1, 2, 3, 4].map(
      (i) => `20000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    ),
    folders = [1, 2, 3, 4, 5].map(
      (i) => `30000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
    );
  try {
    await db.query(
      "insert into public.companies(id,name) values($1,'A'),($2,'B')",
      [co, otherCo],
    );
    for (let i = 0; i < ids.length; i++) {
      await db.query("insert into auth.users(id) values($1)", [ids[i]]);
      await db.query(
        "insert into public.users(id,company_id,kagimo_id,name,email,role,invited) values($1::uuid,$2,$1::text,'Test','test@example.invalid',$3,false)",
        [
          ids[i],
          i === 3 ? otherCo : co,
          i === 0 || i === 3 ? "owner" : "member",
        ],
      );
    }
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ids[0],
    ]);
    for (let i = 0; i < 3; i++)
      await db.query(
        "insert into public.folders(id,company_id,name,kind,owner_id) values($1,$2,'personal','personal',$3)",
        [folders[i], co, ids[i]],
      );
    await db.query(
      "insert into public.folders(id,company_id,name,kind) values($1,$2,'legacy shared','shared')",
      [folders[3], co],
    );
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      ids[3],
    ]);
    await db.query(
      "insert into public.folders(id,company_id,name,kind,owner_id) values($1,$2,'other company','personal',$3)",
      [folders[4], otherCo, ids[3]],
    );
    await db.exec(
      await readFile("database/personal-folder-access.sql", "utf8"),
    );
    for (const [person, expected] of [
      [ids[1], [folders[1]]],
      [ids[2], [folders[2]]],
      [ids[0], folders.slice(0, 4)],
      [ids[3], [folders[4]]],
    ]) {
      await db.exec("set role authenticated");
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
        person,
      ]);
      const rows = await db.query("select id from public.folders order by id");
      assert.deepEqual(
        rows.rows.map((row) => row.id),
        expected,
      );
      if (person === ids[1]) {
        assert.equal(
          (
            await db.query("select private.folder_write($1) allowed", [
              folders[3],
            ])
          ).rows[0].allowed,
          false,
        );
        await assert.rejects(
          db.query(
            "insert into public.folders(company_id,name,kind) values($1,'forbidden','shared')",
            [co],
          ),
          /row-level security/,
        );
      }
      if (person === ids[0])
        assert.equal(
          (
            await db.query("select private.folder_write($1) allowed", [
              folders[1],
            ])
          ).rows[0].allowed,
          false,
        );
      await db.exec("reset role");
    }
  } finally {
    await db.close();
  }
});
