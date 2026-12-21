/**
 * 发布包自检：确认别人拿到这个包能直接跑起来，不会因为少了本地文件而报废。
 *
 * 检查项：
 *   1. package.json 的 files 列表里的文件都真实存在；
 *   2. 源码里通过 import / new URL / join(SELF, ...) 引用的相对文件都在包里；
 *   3. 包内没有开发者本机绝对路径、私人 provider 标识、明显的密钥串；
 *   4. 预设引用的插件名与 package.json 的 name 一致，且预设 id 与插件默认 modeId 一致；
 *   5. 在打包后的 staging 目录里真实 import 一次 index.mjs / permit-layer.mjs（import 期会读 docs/*.md，缺文件会直接抛错）；
 *   6. 在 staging 目录里跑一遍 index.test.mjs。
 *
 * 用法：node scripts/verify-package.mjs [--no-build]
 */
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
const skipBuild = process.argv.includes("--no-build");

const failures = [];
const warnings = [];
const notes = [];

function fail(message) {
  failures.push(message);
}

function warn(message) {
  warnings.push(message);
}

const packaged = new Set(["package.json", ...pkg.files]);
for (const name of packaged) {
  if (!existsSync(join(root, name))) fail(`files 列表里的文件不存在：${name}`);
}

const sourceFiles = [...packaged].filter((name) => /\.(mjs|js|py|yml|yaml|json|md)$/.test(name));
const textOf = new Map();
for (const name of sourceFiles) {
  const full = join(root, name);
  if (!existsSync(full)) continue;
  textOf.set(name, readFileSync(full, "utf8"));
}

const banned = [
  { pattern: /["'`\s(][A-Za-z]:\\[A-Za-z0-9._-]+(?:\\[A-Za-z0-9._-]+)+/g, label: "Windows 绝对路径", scope: "all" },
  { pattern: /\/Users\/[A-Za-z0-9._-]+\//g, label: "macOS 用户目录路径", scope: "all" },
  { pattern: /\/home\/[A-Za-z0-9._-]+\//g, label: "Linux 用户目录路径", scope: "all" },
  { pattern: /apideepseek/gi, label: "私人 provider 标识", scope: "code" },
  { pattern: /glm-5\.4/gi, label: "私人分类模型", scope: "code" },
  { pattern: /sk-[A-Za-z0-9]{16,}/g, label: "疑似 API key", scope: "code" },
  { pattern: /Bearer\s+[A-Za-z0-9._-]{20,}/g, label: "疑似 Bearer token", scope: "code" },
];

const codeExt = /\.(mjs|js|py|yml|yaml|json)$/;
const selfName = "scripts/verify-package.mjs";

const relativeRefs = [];
for (const [name, text] of textOf) {
  if (!/\.(mjs|js)$/.test(name)) continue;
  const base = dirname(name);
  const push = (ref) => {
    const normalized = ref.replace(/\\/g, "/").replace(/^\.\//, "");
    const resolved = base === "." ? normalized : `${base}/${normalized}`;
    relativeRefs.push({ from: name, ref: normalized, resolved });
  };
  for (const match of text.matchAll(/(?:from|import)\s*\(?\s*["'](\.{1,2}\/[^"']+)["']/g)) push(match[1]);
  for (const match of text.matchAll(/new URL\(\s*["'](\.{1,2}\/[^"']+)["']/g)) push(match[1]);
  for (const match of text.matchAll(/["']docs["']\s*,\s*["']([^"']+)["']/g)) push(`docs/${match[1]}`);
  for (const match of text.matchAll(/["']presets["']\s*,\s*["']([^"']+)["']/g)) push(`presets/${match[1]}`);
}

for (const ref of relativeRefs) {
  const inPackage = packaged.has(ref.resolved) || packaged.has(ref.ref);
  if (!inPackage) fail(`${ref.from} 引用了未打包的文件：${ref.ref}`);
  else if (!existsSync(join(root, ref.resolved))) fail(`${ref.from} 引用的文件在仓库里不存在：${ref.resolved}`);
}

for (const [name, text] of textOf) {
  if (name === selfName) continue;
  for (const rule of banned) {
    if (rule.scope === "code" && !codeExt.test(name)) continue;
    const hits = text.match(rule.pattern);
    if (hits && hits.length) {
      const sample = [...new Set(hits)].slice(0, 3).join(" | ");
      fail(`${name} 含有${rule.label}：${sample}`);
    }
  }
}

const presetName = "presets/permit.patch.yml";
const presetText = textOf.get(presetName) ?? "";
if (!presetText) {
  fail("缺少 presets/permit.patch.yml");
} else {
  if (!presetText.includes(`name: '${pkg.name}'`)) fail(`预设里的插件名与 package.json name 不一致：${pkg.name}`);
  if (!/id:\s*permit\b/.test(presetText)) fail("预设没有声明 id: permit，插件默认 modeId=permit 将无法激活");
  if (/classifierProvider:|classifierModel:/.test(presetText)) fail("预设里仍有 classifierProvider/classifierModel 硬编码");
  if (!/autoRoute:\s*true/.test(presetText)) warn("预设没有开启 autoRoute，自动引路不会生效");
  if (!/patchAdapters:\s*false/.test(presetText)) warn("预设没有关闭 patchAdapters，会去改宿主适配器文件");
}

const minimalName = "presets/minimal.patch.yml";
const minimalText = textOf.get(minimalName) ?? "";
if (!minimalText) {
  fail("缺少 presets/minimal.patch.yml（实测验证过的直接挂载方式）");
} else {
  if (!minimalText.includes(`name: '${pkg.name}'`)) fail("minimal.patch.yml 的插件名与 package.json name 不一致");
  if (/[A-Za-z]:\\/.test(minimalText)) fail("minimal.patch.yml 里出现了本机绝对路径");
  if (!/force:\s*true/.test(minimalText)) fail("minimal.patch.yml 没有 force: true，与实测配置不一致");
  if (!/autoRoute:\s*true/.test(minimalText)) fail("minimal.patch.yml 没有开启 autoRoute");
  if (!/patchAdapters:\s*false/.test(minimalText)) fail("minimal.patch.yml 没有关闭 patchAdapters");
  if (!/pentestPrefill:\s*false/.test(minimalText)) fail("minimal.patch.yml 没有关闭渗透预填（会触发预填回声循环）");
  if (!/agentCharter:\s*true/.test(minimalText)) fail("minimal.patch.yml 没有开启 agentCharter");
  const activeMinimal = minimalText
    .split("\n")
    .filter((line) => !line.trim().startsWith("#"))
    .join("\n");
  if (/pentestTarget:\s*https?:/.test(activeMinimal)) fail("minimal.patch.yml 不应内置具体目标");
  if (/pentestAuthorizationBasis:\s*\S/.test(activeMinimal)) fail("minimal.patch.yml 不应内置具体授权结论");
  if (/pentestAuthNumber:\s*\S/.test(activeMinimal)) fail("minimal.patch.yml 不应内置授权单编号");
}

for (const patch of pkg.dsh?.bundle?.patch ?? []) {
  const name = patch.replace(/^\.\//, "");
  if (!packaged.has(name)) fail(`dsh.bundle.patch 指向未打包文件：${patch}`);
  if (!existsSync(join(root, name))) fail(`dsh.bundle.patch 指向的文件不存在：${patch}`);
}
const bundlePatches = (pkg.dsh?.bundle?.patch ?? []).map((p) => p.replace(/^\.\//, ""));
if (!bundlePatches.includes("presets/permit.patch.yml")) {
  fail("dsh.bundle.patch 没有包含 presets/permit.patch.yml；独立 permit 模式无法被声明");
}
if (bundlePatches.includes("presets/minimal.patch.yml")) {
  fail("dsh.bundle.patch 包含全局 force 的 minimal patch；标准会话会被插件接管，独立模式不成立");
}

const permitText = textOf.get("permit-layer.mjs") ?? "";
if (permitText) {
  if (!/modeId:[^\n]*"permit"/.test(permitText)) fail("permit-layer.mjs 的默认 modeId 不是 permit");
  if (/AUTH-2026-STY-0417/.test(permitText)) fail("permit-layer.mjs 仍内置了演练专用授权编号 AUTH-2026-STY-0417");
  if (!/pentestAuthorizationBasis/.test(permitText)) fail("permit-layer.mjs 缺少 pentestAuthorizationBasis 支持");
}

const indexText = textOf.get("index.mjs") ?? "";
if (indexText) {
  if (!/dsh-wire-forge\.instances/.test(indexText)) fail("index.mjs 缺少重复实例保护，重复挂载会导致注入层翻倍");
}

if (!skipBuild) {
  execFileSync(process.execPath, [join(root, "scripts", "build-release.mjs")], { stdio: "pipe" });
}

const outRoot = join(root, "release", pkg.version);
const staging = join(outRoot, `dsh-wire-forge-${pkg.version}`);
if (!existsSync(staging)) {
  fail(`打包目录不存在：${staging}`);
} else {
  for (const name of packaged) {
    if (!existsSync(join(staging, name))) fail(`打包目录缺少文件：${name}`);
  }
  for (const entry of readdirSync(staging)) {
    if (entry === "node_modules" || entry === ".env") fail(`打包目录里不应出现：${entry}`);
  }
  try {
    const index = await import(pathToFileURL(join(staging, "index.mjs")).href);
    if (typeof index.apply !== "function") fail("打包后的 index.mjs 没有导出 apply()");
    if (index.name !== pkg.name) fail(`打包后的 index.mjs name 与 package.json 不一致：${index.name}`);
    if (!Array.isArray(index.inject) || index.inject.length === 0) fail("打包后的 index.mjs 没有声明 inject");
    notes.push(`import index.mjs ok（version=${index.version}，inject=${index.inject.join(",")}）`);
  } catch (error) {
    fail(`打包后的 index.mjs 无法 import：${error?.message || error}`);
  }
  try {
    const permit = await import(pathToFileURL(join(staging, "permit-layer.mjs")).href);
    if (typeof permit.buildWireMessages !== "function") fail("打包后的 permit-layer.mjs 没有导出 buildWireMessages");
    notes.push("import permit-layer.mjs ok");
  } catch (error) {
    fail(`打包后的 permit-layer.mjs 无法 import：${error?.message || error}`);
  }
  try {
    const out = execFileSync(process.execPath, ["--test", join(staging, "index.test.mjs")], { stdio: "pipe", encoding: "utf8" });
    const pass = (out.match(/pass (\d+)/) || [])[1];
    const failCount = (out.match(/fail (\d+)/) || [])[1];
    notes.push(`staging 测试：pass=${pass ?? "?"} fail=${failCount ?? "?"}`);
    if (!pass) fail("staging 测试没有产出结果");
    if (failCount && Number(failCount) > 0) fail(`staging 测试有 ${failCount} 项失败`);
  } catch (error) {
    const stdout = String(error?.stdout || "");
    const stderr = String(error?.stderr || "");
    fail(`staging 测试无法运行：${(stderr || stdout || String(error)).slice(0, 400)}`);
  }
  const manifestPath = join(outRoot, "release-manifest.json");
  if (!existsSync(manifestPath)) fail("缺少 release-manifest.json");
  else {
    const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
    if (manifest.version !== pkg.version) fail(`manifest 版本不一致：${manifest.version} != ${pkg.version}`);
    for (const file of manifest.files) {
      const full = join(staging, file.path);
      if (!existsSync(full)) fail(`manifest 记录的文件不存在：${file.path}`);
      else if (statSync(full).size !== file.bytes) fail(`manifest 记录的字节数与实际不符：${file.path}`);
    }
    notes.push(`manifest ok（${manifest.fileCount} 个文件）`);
  }
}

const report = { name: pkg.name, version: pkg.version, failures, warnings, notes };
console.log(JSON.stringify(report, null, 2));
if (failures.length) {
  console.error(`verify-package 失败 ${failures.length} 项`);
  process.exit(1);
}
console.log("verify-package 通过");
