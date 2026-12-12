import { test } from "node:test";
import assert from "node:assert/strict";
import { personalVisibilityCall } from "../lib/server/visibility";
import type { ActorContext } from "../lib/server/auth";
test("server filters old shared data from employee workspace, downloads, page reads and AI sources even before DB policy migration", async () => {
  const data = {
    folders: [
      { id: "mine", kind: "personal", owner_id: "self" },
      { id: "other", kind: "personal", owner_id: "other" },
      { id: "shared", kind: "shared", owner_id: null },
    ],
    files: [
      { id: "own-file", folder_id: "mine" },
      { id: "other-file", folder_id: "other" },
      { id: "shared-file", folder_id: "shared" },
    ],
    pages: [
      { id: "own-page", folder_id: "mine" },
      { id: "other-page", folder_id: "other" },
    ],
    questions: [
      { sources: [{ fileId: "own-file" }] },
      { sources: [{ fileId: "other-file" }] },
    ],
  };
  const calls: string[] = [];
  const raw: ActorContext["call"] = async (op) => {
    calls.push(op);
    if (op === "workspace") return data as any;
    if (op === "question.sources")
      return [
        { file_id: "own-file" },
        { file_id: "other-file" },
        { file_id: "shared-file" },
        { page_id: "own-page" },
      ] as any;
    return {} as any;
  };
  const actor = {
      id: "self",
      company_id: "co",
      name: "Test",
      email: "test@example.invalid",
      role: "member" as const,
    },
    call = personalVisibilityCall(actor, raw);
  const workspace = await call<typeof data>("workspace");
  assert.deepEqual(
    workspace.files.map((item) => item.id),
    ["own-file"],
  );
  assert.equal(workspace.questions.length, 1);
  await assert.rejects(call("file.download", { id: "shared-file" }));
  await assert.rejects(call("page.read", { id: "other-page" }));
  await assert.rejects(call("folder.check", { folderId: "shared" }));
  await assert.rejects(call("folder.create", { kind: "shared" }));
  assert.equal(calls.includes("file.download"), false);
  assert.equal(calls.includes("page.read"), false);
  assert.deepEqual(await call("question.sources"), [
    { file_id: "own-file" },
    { page_id: "own-page" },
  ]);
  assert.equal(calls.filter((op) => op === "workspace").length, 1);
  const owner = personalVisibilityCall({ ...actor, role: "owner" }, raw);
  assert.equal((await owner<typeof data>("workspace")).files.length, 3);
});
