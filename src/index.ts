#!/usr/bin/env bun
import { resolve } from "node:path";
import { AgyOmpApp, type AppLaunchOptions } from "./app.ts";
import { AGY_OMP_VERSION } from "./version.ts";

function parseArgs(argv: string[]): {
  opts: AppLaunchOptions;
  showHelp: boolean;
  showVersion: boolean;
} {
  const opts: AppLaunchOptions = {
    cwd: process.cwd(),
    addDirs: [],
  };
  let showHelp = false;
  let showVersion = false;
  const positional: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "-h" || a === "--help") {
      showHelp = true;
    } else if (a === "-v" || a === "--version") {
      showVersion = true;
    } else if (a === "-c" || a === "--continue") {
      opts.continueLatest = true;
    } else if (a === "-r" || a === "--resume" || a === "--conversation") {
      opts.resumeSessionId = argv[++i];
    } else if (a === "--model" && i + 1 < argv.length) {
      opts.initialModel = argv[++i];
    } else if (a === "--mode" && i + 1 < argv.length) {
      opts.initialMode = argv[++i];
    } else if (a === "--cwd" && i + 1 < argv.length) {
      opts.cwd = resolve(argv[++i]!);
    } else if (a === "--agent" && i + 1 < argv.length) {
      opts.agent = argv[++i];
    } else if (a === "--add-dir" && i + 1 < argv.length) {
      opts.addDirs!.push(resolve(argv[++i]!));
    } else if (a === "--sandbox") {
      opts.sandbox = true;
    } else if (a === "--dangerously-skip-permissions") {
      opts.skipPermissions = true;
    } else if (a === "--agy-bin" && i + 1 < argv.length) {
      opts.agyBinary = argv[++i];
    } else if (!a.startsWith("-")) {
      positional.push(a);
    }
  }

  if (positional.length > 0) {
    opts.initialPrompt = positional.join(" ");
  }

  return { opts, showHelp, showVersion };
}

function printHelp(): void {
  process.stdout.write(
    [
      `agy-omp ${AGY_OMP_VERSION} — OMP-style Tern Surface Protocol UI for Google Antigravity`,
      "",
      "Usage: agy-omp [options] [initial prompt]",
      "",
      "Options:",
      "  -c, --continue                  Continue most recent Antigravity session",
      "  -r, --resume <id>               Resume a specific Antigravity session ID",
      "  --model <id>                    Initial model ID",
      "  --mode <id>                     Initial execution mode (default|plan|accept-edits|auto|yolo)",
      "  --cwd <dir>                     Workspace directory (default: current directory)",
      "  --add-dir <dir>                 Add extra workspace directory (repeatable)",
      "  --agent <name>                  Antigravity agent profile",
      "  --sandbox                       Run Antigravity with terminal sandbox enabled",
      "  --dangerously-skip-permissions  Auto-approve tool permission requests",
      "  -v, --version                   Show version",
      "  -h, --help                      Show this help",
      "",
    ].join("\n"),
  );
}

export async function runCli(argv: string[] = process.argv.slice(2)): Promise<void> {
  const { opts, showHelp, showVersion } = parseArgs(argv);
  if (showVersion) {
    process.stdout.write(`agy-omp ${AGY_OMP_VERSION}\n`);
    return;
  }
  if (showHelp) {
    printHelp();
    return;
  }

  const app = new AgyOmpApp(opts);
  await app.run();
}

if (import.meta.main) {
  await runCli();
}
