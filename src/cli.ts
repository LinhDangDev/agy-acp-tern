#!/usr/bin/env bun
/**
 * Unified entrypoint for prebuilt agy-omp single-file binaries.
 *
 * One executable serves both commands:
 * - `agy-omp` (default): standalone OMP-style TSP UI
 * - `agy-acp-omp`: transparent ACP stdio proxy, selected by executable basename,
 *   `AGY_OMP_MODE=proxy`, or a leading `--acp-proxy` flag
 */
import { basename } from "node:path";
import { runAcpProxy } from "./acp-proxy.ts";
import { runCli } from "./index.ts";

export type CliMode = "app" | "proxy";

export function resolveCliMode(
  execPath: string,
  argv: readonly string[] = [],
  env: Record<string, string | undefined> = process.env,
): CliMode {
  const forced = env.AGY_OMP_MODE?.trim().toLowerCase();
  if (forced === "proxy" || forced === "acp") return "proxy";
  if (forced === "app" || forced === "ui") return "app";

  if (argv[0] === "--acp-proxy") return "proxy";

  const normalized = execPath.replace(/\\/g, "/");
  const name = basename(normalized).toLowerCase().replace(/\.(exe|cmd|bat)$/, "");
  return name === "agy-acp-omp" ? "proxy" : "app";
}

export async function runBinary(
  execPath: string = process.execPath,
  argv: readonly string[] = process.argv.slice(2),
  env: Record<string, string | undefined> = process.env,
): Promise<void> {
  const args = [...argv];
  if (resolveCliMode(execPath, args, env) === "proxy") {
    const proxyArgs = args[0] === "--acp-proxy" ? args.slice(1) : args;
    await runAcpProxy(proxyArgs);
    return;
  }
  await runCli(args);
}

if (import.meta.main) {
  await runBinary();
}
