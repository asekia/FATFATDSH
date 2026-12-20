import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const outRoot = join(root, "release", pkg.version);
const stagingRoot = join(outRoot, `dsh-wire-forge-${pkg.version}`);
const manifestPath = join(outRoot, "release-manifest.json");
const names = [...new Set(["package.json", ...pkg.files])];

rmSync(stagingRoot, { recursive: true, force: true });
mkdirSync(stagingRoot, { recursive: true });
for (const name of names) {
  const src = join(root, name);
  if (!existsSync(src)) throw new Error(`missing release file: ${name}`);
  const dst = join(stagingRoot, name);
  mkdirSync(dirname(dst), { recursive: true });
  copyFileSync(src, dst);
}
const manifest = {
  name: pkg.name,
  version: pkg.version,
  engine: pkg.engines,
  fileCount: names.length,
  files: names.map((name) => {
    const bytes = readFileSync(join(stagingRoot, name));
    return { path: name, bytes: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
  }),
};
writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n", "utf8");
copyFileSync(manifestPath, join(stagingRoot, "release-manifest.json"));
console.log(JSON.stringify({ version: pkg.version, outRoot, stagingRoot, manifestPath }, null, 2));
