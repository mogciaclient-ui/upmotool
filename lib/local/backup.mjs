import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  createHash,
} from "node:crypto";
import { writeFile, mkdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { pgcrypto } from "@electric-sql/pglite/contrib/pgcrypto";

const MAGIC = Buffer.from("UPMO-LOCAL-BACKUP-1\n");
const AAD = Buffer.from("upmo/local-pglite/backup/v1");
const MAX = 256 * 1024 * 1024;
function keyCheck(key) {
  if (!(key instanceof Uint8Array) || key.length !== 32)
    throw Error("A separate 32-byte backup key is required");
}
// Local PGlite only: no connection URLs, environment files or external services.
export async function createBackup(db, key, destination) {
  keyCheck(key);
  if (!(db instanceof PGlite))
    throw Error("Only an isolated local PGlite database is supported");
  const dump = Buffer.from(await (await db.dumpDataDir("gzip")).arrayBuffer());
  if (dump.length > MAX) throw Error("Local snapshot exceeds 256 MiB");
  const manifest = {
    format: 1,
    engine: "pglite",
    createdAt: new Date().toISOString(),
    bytes: dump.length,
    sha256: createHash("sha256").update(dump).digest("hex"),
  };
  const header = Buffer.from(JSON.stringify(manifest));
  const length = Buffer.alloc(4);
  length.writeUInt32BE(header.length);
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(AAD);
  const encrypted = Buffer.concat([
    cipher.update(Buffer.concat([length, header, dump])),
    cipher.final(),
  ]);
  // Exclusive creation prevents overwriting a previous recovery point; private permissions.
  await writeFile(
    destination,
    Buffer.concat([MAGIC, iv, cipher.getAuthTag(), encrypted]),
    { flag: "wx", mode: 0o600 },
  );
  return manifest;
}
export async function inspectBackup(path, key) {
  keyCheck(key);
  const handle = await import("node:fs/promises").then((fs) =>
    fs.open(path, "r"),
  );
  let data;
  try {
    if ((await handle.stat()).size > MAX + 65536)
      throw Error("Backup exceeds size limit");
    data = await handle.readFile();
  } finally {
    await handle.close();
  }
  if (
    data.length < MAGIC.length + 32 ||
    !data.subarray(0, MAGIC.length).equals(MAGIC)
  )
    throw Error("Unsupported backup format");
  const offset = MAGIC.length,
    decipher = createDecipheriv(
      "aes-256-gcm",
      key,
      data.subarray(offset, offset + 12),
    );
  decipher.setAAD(AAD);
  decipher.setAuthTag(data.subarray(offset + 12, offset + 28));
  const plain = Buffer.concat([
    decipher.update(data.subarray(offset + 28)),
    decipher.final(),
  ]);
  const length = plain.readUInt32BE(0);
  if (length > 16384 || length + 4 > plain.length)
    throw Error("Invalid manifest");
  const manifest = JSON.parse(plain.subarray(4, 4 + length).toString());
  const dump = plain.subarray(4 + length);
  if (
    manifest.format !== 1 ||
    manifest.engine !== "pglite" ||
    manifest.bytes !== dump.length ||
    manifest.sha256 !== createHash("sha256").update(dump).digest("hex")
  )
    throw Error("Backup integrity check failed");
  return { manifest, dump };
}
export async function restoreBackup(path, key, destination) {
  const { manifest, dump } = await inspectBackup(path, key);
  // Always a new directory. Never replace an existing DB, even an empty one.
  await mkdir(destination, { mode: 0o700 });
  const db = new PGlite({
    dataDir: destination,
    loadDataDir: new Blob([dump]),
    extensions: { pgcrypto },
  });
  try {
    await db.waitReady;
    await db.query("select 1");
    return { db, manifest };
  } catch (error) {
    await db.close().catch(() => {});
    throw error;
  }
}
