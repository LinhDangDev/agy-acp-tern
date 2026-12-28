#!/usr/bin/env bun
/**
 * Build the standalone single-file release binary for the current platform.
 * Output: dist/agy-omp-<os>-<arch>[.exe]
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const pkg = JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string };

const TARGETS: Record<string, string> = {
  "win32-x64": "windows-x64",
  "win32-arm64": "windows-arm64",
  "darwin-arm64": "darwin-arm64",
  "darwin-x64": "darwin-x64",
  "linux-x64": "linux-x64",
  "linux-arm64": "linux-arm64",
};

function argValue(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const host = `${process.platform}-${process.arch}`;
const hostTag = TARGETS[host];
if (!hostTag) {
  console.error(`Unsupported host platform: ${host}`);
  process.exit(1);
}

const assetArg = argValue("--asset");
const targetTag = assetArg ?? hostTag;
const isWindows = targetTag.startsWith("windows-");
const isCross = targetTag !== hostTag;
const executablePath = argValue("--compile-executable-path");
if (isCross && !executablePath) {
  console.error("Cross-compiling requires --compile-executable-path <bun-runtime>");
  process.exit(1);
}

const outDir = resolve(root, argValue("--outdir") ?? "dist");
mkdirSync(outDir, { recursive: true });
const outfile = join(outDir, `agy-omp-${targetTag}${isWindows ? ".exe" : ""}`);

const buildArgs = [
  "build",
  "--compile",
  "--minify",
  join(root, "src", "cli.ts"),
  "--outfile",
  outfile,
];
if (isCross) {
  buildArgs.push(`--target=bun-${targetTag}`, "--compile-executable-path", executablePath!);
}

if (isWindows) {
  const [major = "1", minor = "0", patch = "0"] = pkg.version.split(".");
  buildArgs.push(
    "--windows-title",
    "agy-omp",
    "--windows-description",
    "OMP-style Tern Surface Protocol UI and Antigravity ACP proxy",
    "--windows-publisher",
    "LinhDangDev",
    "--windows-version",
    `${major}.${minor}.${patch}.0`,
  );
  const icon = join(root, "docs", "assets", "icon.ico");
  if (existsSync(icon)) {
    buildArgs.push("--windows-icon", icon);
  }
}

const proc = Bun.spawnSync([process.execPath, ...buildArgs], {
  cwd: root,
  stdout: "inherit",
  stderr: "inherit",
});
if (proc.exitCode !== 0) {
  process.exit(proc.exitCode ?? 1);
}

const digest = createHash("sha256").update(readFileSync(outfile)).digest("hex");
console.log(`Built ${outfile}`);
console.log(`SHA256 ${digest}`);
