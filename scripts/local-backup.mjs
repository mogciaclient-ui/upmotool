import { randomBytes } from "node:crypto";
import { readFile, writeFile, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";
import {
  createBackup,
  inspectBackup,
  restoreBackup,
} from "../lib/local/backup.mjs";

const [action, keyPath, input, output] = process.argv.slice(2);
let db;
try {
  if (!["keygen", "create", "inspect", "restore"].includes(action) || !keyPath)
    throw Error(
      "Usage: node scripts/local-backup.mjs keygen KEY | create KEY LOCAL_DB BACKUP | inspect KEY BACKUP | restore KEY BACKUP NEW_LOCAL_DB",
    );
  if (action === "keygen") {
    await writeFile(keyPath, randomBytes(32), { flag: "wx", mode: 0o600 });
    console.log("Local backup key created; keep it separate from backups.");
  } else {
    if (!input || (action !== "inspect" && !output))
      throw Error("Missing local paths");
    const key = await readFile(keyPath);
    if (((await stat(keyPath)).mode & 0o077) !== 0)
      throw Error(
        "Backup key must not be accessible to group or others (chmod 600)",
      );
    let manifest;
    if (action === "create") {
      const dir = resolve(input);
      if (!(await stat(dir)).isDirectory())
        throw Error("Source must be an existing local PGlite directory");
      await stat(resolve(dir, "PG_VERSION"));
      db = new PGlite({ dataDir: dir, extensions: { pgcrypto } });
      manifest = await createBackup(db, key, output);
    } else if (action === "inspect")
      ({ manifest } = await inspectBackup(input, key));
    else ({ db, manifest } = await restoreBackup(input, key, resolve(output)));
    console.log(JSON.stringify({ action, manifest }, null, 2));
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db?.close();
}
