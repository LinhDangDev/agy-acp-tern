#!/usr/bin/env bun
/**
 * Smoke-test the freshly built release binary: --version, --help, and the
 * agy-acp-omp proxy dispatch (by executable basename and AGY_OMP_MODE=proxy).
 */
import { copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dir, "..");
const pkg = JSON.parse(await Bun.file(join(root, "package.json")).text()) as { version: string };

const tag =
  process.platform === "win32"
    ? `windows-${process.arch === "arm64" ? "arm64" : "x64"}`
    : process.platform === "darwin"
      ? `darwin-${process.arch === "arm64" ? "arm64" : "x64"}`
      : `linux-${process.arch === "arm64" ? "arm64" : "x64"}`;
const ext = process.platform === "win32" ? ".exe" : "";
const binary = join(root, "dist", `agy-omp-${tag}${ext}`);

function run(file: string, args: string[], env: Record<string, string> = {}): string {
  const result = Bun.spawnSync([file, ...args], {
    env: { ...process.env, ...env },
    stdout: "pipe",
    stderr: "pipe",
  });
  if (result.exitCode !== 0) {
    throw new Error(
      `${file} ${args.join(" ")} exited ${result.exitCode}\n${result.stdout.toString()}\n${result.stderr.toString()}`,
    );
  }
  return result.stdout.toString().trim();
}

function expectOutput(actual: string, expected: string, label: string): void {
  if (actual !== expected) {
    throw new Error(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
}

const appVersion = run(binary, ["--version"]);
expectOutput(appVersion, `agy-omp ${pkg.version}`, "agy-omp --version");

const help = run(binary, ["--help"]);
if (!help.includes("Usage: agy-omp")) {
  throw new Error(`agy-omp --help did not print usage:\n${help}`);
}

const envProxyVersion = run(binary, ["--version"], { AGY_OMP_MODE: "proxy" });
expectOutput(envProxyVersion, `agy-acp-omp ${pkg.version}`, "AGY_OMP_MODE=proxy --version");

const tmp = mkdtempSync(join(tmpdir(), "agy-omp-smoke-"));
try {
  const proxyPath = join(tmp, `agy-acp-omp${ext}`);
  copyFileSync(binary, proxyPath);
  const proxyVersion = run(proxyPath, ["--version"]);
  expectOutput(proxyVersion, `agy-acp-omp ${pkg.version}`, "agy-acp-omp --version");
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

console.log(`Smoke test passed for ${binary} (agy-omp ${pkg.version})`);
