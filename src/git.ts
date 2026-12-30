/**
 * Git state and operations for the `/git` overlay (OMP-style git UI):
 * changed file list (staged / unstaged / untracked), per-file diffs, and
 * stage / unstage / commit actions.
 */
import { readFileSync, rmSync, statSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { buildDiffHunks, type DiffHunk } from "./ui/diff-util.ts";

export type GitFileArea = "staged" | "unstaged" | "untracked";
export type GitDiffArea = GitFileArea | "commit";

export type GitFileKind =
  | "modified"
  | "added"
  | "deleted"
  | "renamed"
  | "copied"
  | "untracked"
  | "conflicted";

export interface GitFileEntry {
  path: string;
  origPath?: string;
  area: GitFileArea;
  kind: GitFileKind;
  indexStatus: string;
  worktreeStatus: string;
  additions?: number;
  deletions?: number;
}

export interface GitSnapshot {
  isRepo: boolean;
  repoRoot?: string;
  branch?: string;
  files: GitFileEntry[];
  error?: string;
}

export interface GitCommitEntry {
  hash: string;
  shortHash: string;
  subject: string;
  author: string;
  relativeDate: string;
  date: string;
}

export interface GitDiffLine {
  kind: "+" | "-" | " ";
  text: string;
  oldLine?: number;
  newLine?: number;
  noNewline?: boolean;
}

export interface GitDiffHunk {
  index: number;
  oldStart: number;
  oldCount: number;
  newStart: number;
  newCount: number;
  section: string;
  header: string;
  lines: GitDiffLine[];
}

export interface ParsedGitDiff {
  /** Raw header lines before the first `@@` hunk. */
  headerLines: string[];
  hunks: GitDiffHunk[];
  /** True when the header marks a brand-new file (`--- /dev/null` / `new file mode`). */
  isNewFile: boolean;
  /** True when the header marks a deleted file. */
  isDeletedFile: boolean;
  binary: boolean;
}

export interface GitDiffData {
  path: string;
  origPath?: string;
  area: GitDiffArea;
  text?: string;
  hunks?: DiffHunk[];
  parsed?: ParsedGitDiff;
  additions: number;
  deletions: number;
  note?: string;
  commit?: {
    hash: string;
    shortHash: string;
    subject: string;
    author: string;
    date: string;
  };
}

export interface GitOpResult {
  ok: boolean;
  error?: string;
  stdout?: string;
}

export interface GitCommitResult extends GitOpResult {
  shortHash?: string;
}

interface RunGitResult {
  ok: boolean;
  exitCode: number;
  stdout: string;
  stderr: string;
  error?: string;
}

const MAX_UNTRACKED_PREVIEW_BYTES = 512 * 1024;
const MAX_DIFF_CHARS = 400_000;

function decode(bytes: Uint8Array | undefined): string {
  if (!bytes || bytes.length === 0) return "";
  return new TextDecoder().decode(bytes);
}

function runGit(args: string[], cwd: string, stdinText?: string): RunGitResult {
  try {
    const proc = Bun.spawnSync({
      cmd: ["git", "-c", "core.quotepath=false", ...args],
      cwd,
      stdin: stdinText === undefined ? "ignore" : new TextEncoder().encode(stdinText),
      stdout: "pipe",
      stderr: "pipe",
      maxBuffer: 16 * 1024 * 1024,
      env: {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        GIT_PAGER: "cat",
        GIT_OPTIONAL_LOCKS: "0",
      } as Record<string, string>,
    });
    const stdout = decode(proc.stdout as Uint8Array | undefined);
    const stderr = decode(proc.stderr as Uint8Array | undefined);
    const exitCode = typeof proc.exitCode === "number" ? proc.exitCode : 1;
    return { ok: exitCode === 0, exitCode, stdout, stderr };
  } catch (err) {
    return {
      ok: false,
      exitCode: 1,
      stdout: "",
      stderr: "",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function errorText(res: RunGitResult): string {
  if (res.error) return res.error;
  const text = (res.stderr || res.stdout).trim();
  return text || `git exited with code ${res.exitCode}`;
}

function toOpResult(res: RunGitResult): GitOpResult {
  return res.ok
    ? { ok: true, stdout: res.stdout }
    : { ok: false, error: errorText(res), stdout: res.stdout };
}

function parseNumstat(res: RunGitResult): Map<string, { additions: number; deletions: number }> {
  const map = new Map<string, { additions: number; deletions: number }>();
  if (!res.ok) return map;
  const tokens = res.stdout.split("\0");
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i++] ?? "";
    if (!token) continue;
    const parts = token.split("\t");
    if (parts.length < 3) continue;
    const addRaw = parts[0] ?? "0";
    const delRaw = parts[1] ?? "0";
    let path = parts[2] ?? "";
    if (path === "") {
      // Rename/copy in `--numstat -z`: empty path, then old path, then new path.
      i++; // skip old path
      path = tokens[i++] ?? "";
    }
    if (!path) continue;
    const additions = addRaw === "-" ? 0 : Number.parseInt(addRaw, 10) || 0;
    const deletions = delRaw === "-" ? 0 : Number.parseInt(delRaw, 10) || 0;
    map.set(path, { additions, deletions });
  }
  return map;
}

function kindFromStatusCode(code: string): GitFileKind {
  switch (code) {
    case "A":
      return "added";
    case "D":
      return "deleted";
    case "R":
      return "renamed";
    case "C":
      return "copied";
    default:
      return "modified";
  }
}

function isConflictStatus(x: string, y: string): boolean {
  return x === "U" || y === "U" || (x === "A" && y === "A") || (x === "D" && y === "D");
}

function readBranch(repoRoot: string): string | undefined {
  const symbolic = runGit(["symbolic-ref", "--quiet", "--short", "HEAD"], repoRoot);
  if (symbolic.ok && symbolic.stdout.trim()) return symbolic.stdout.trim();
  const rev = runGit(["rev-parse", "--short", "HEAD"], repoRoot);
  if (rev.ok && rev.stdout.trim()) return `detached @ ${rev.stdout.trim()}`;
  return "HEAD";
}

function readStatusEntries(repoRoot: string): GitFileEntry[] {
  const status = runGit(
    ["status", "--porcelain=v1", "-z", "--untracked-files=all"],
    repoRoot,
  );
  if (!status.ok) return [];
  const tokens = status.stdout.split("\0");
  const entries: GitFileEntry[] = [];
  let i = 0;
  while (i < tokens.length) {
    const token = tokens[i++] ?? "";
    if (!token) continue;
    if (token.startsWith("## ")) continue;
    const x = token[0] ?? " ";
    const y = token[1] ?? " ";
    const path = token.slice(3);
    if (!path) continue;
    let origPath: string | undefined;
    if (x === "R" || x === "C" || y === "R" || y === "C") {
      origPath = tokens[i++] ?? undefined;
    }
    if (x === "!" && y === "!") continue;
    if (x === "?" && y === "?") {
      entries.push({
        path,
        area: "untracked",
        kind: "untracked",
        indexStatus: x,
        worktreeStatus: y,
      });
      continue;
    }
    if (isConflictStatus(x, y)) {
      entries.push({
        path,
        ...(origPath ? { origPath } : {}),
        area: "unstaged",
        kind: "conflicted",
        indexStatus: x,
        worktreeStatus: y,
      });
      continue;
    }
    if (x !== " ") {
      entries.push({
        path,
        ...(origPath ? { origPath } : {}),
        area: "staged",
        kind: kindFromStatusCode(x),
        indexStatus: x,
        worktreeStatus: y,
      });
    }
    if (y !== " ") {
      entries.push({
        path,
        ...(origPath ? { origPath } : {}),
        area: "unstaged",
        kind: kindFromStatusCode(y),
        indexStatus: x,
        worktreeStatus: y,
      });
    }
  }
  return entries;
}

/** Read the working tree state of the repository containing `cwd`. */
export function readGitSnapshot(cwd: string): GitSnapshot {
  const top = runGit(["rev-parse", "--show-toplevel"], cwd);
  if (!top.ok) {
    const message = errorText(top);
    return {
      isRepo: false,
      files: [],
      error: /not a git repository/i.test(message) ? undefined : message,
    };
  }
  const repoRoot = top.stdout.trim();
  const branch = readBranch(repoRoot);
  const files = readStatusEntries(repoRoot);

  const stagedNumstat = parseNumstat(
    runGit(["diff", "--cached", "--numstat", "-z", "--find-renames"], repoRoot),
  );
  const unstagedNumstat = parseNumstat(
    runGit(["diff", "--numstat", "-z", "--find-renames"], repoRoot),
  );

  for (const file of files) {
    const stats =
      file.area === "staged"
        ? stagedNumstat.get(file.path)
        : file.area === "unstaged"
          ? unstagedNumstat.get(file.path)
          : undefined;
    if (stats) {
      file.additions = stats.additions;
      file.deletions = stats.deletions;
    }
  }

  const orderArea: Record<GitFileArea, number> = { staged: 0, unstaged: 1, untracked: 2 };
  files.sort((a, b) => {
    const byArea = orderArea[a.area] - orderArea[b.area];
    if (byArea !== 0) return byArea;
    return a.path.localeCompare(b.path);
  });

  return { isRepo: true, repoRoot, branch, files };
}

/** Load the diff shown in the preview pane for one changed file. */
export function readGitDiff(repoRoot: string, file: GitFileEntry): GitDiffData {
  if (file.area === "untracked") {
    const absPath = isAbsolute(file.path) ? file.path : join(repoRoot, file.path);
    try {
      const stat = statSync(absPath);
      if (!stat.isFile()) {
        return { path: file.path, area: file.area, additions: 0, deletions: 0, note: "Not a regular file" };
      }
      if (stat.size > MAX_UNTRACKED_PREVIEW_BYTES) {
        return {
          path: file.path,
          area: file.area,
          additions: 0,
          deletions: 0,
          note: `File is too large to preview (${Math.round(stat.size / 1024)} KB)`,
        };
      }
      const buf = readFileSync(absPath);
      if (buf.includes(0)) {
        return { path: file.path, area: file.area, additions: 0, deletions: 0, note: "Binary file — diff not available" };
      }
      const text = buf.toString("utf8");
      if (!text) {
        return { path: file.path, area: file.area, additions: 0, deletions: 0, note: "Empty file" };
      }
      const diff = buildDiffHunks(null, text, 3);
      return {
        path: file.path,
        area: file.area,
        hunks: diff.hunks,
        additions: diff.added,
        deletions: diff.removed,
      };
    } catch (err) {
      return {
        path: file.path,
        area: file.area,
        additions: 0,
        deletions: 0,
        note: `Could not read file: ${err instanceof Error ? err.message : String(err)}`,
      };
    }
  }

  const args = ["diff", "--no-color", "--find-renames"];
  if (file.area === "staged") args.push("--cached");
  args.push("--", file.path);
  const res = runGit(args, repoRoot);
  if (!res.ok) {
    return {
      path: file.path,
      ...(file.origPath ? { origPath: file.origPath } : {}),
      area: file.area,
      additions: 0,
      deletions: 0,
      note: `git diff failed: ${errorText(res)}`,
    };
  }
  const text = res.stdout;
  if (!text.trim()) {
    return {
      path: file.path,
      ...(file.origPath ? { origPath: file.origPath } : {}),
      area: file.area,
      additions: 0,
      deletions: 0,
      note:
        file.kind === "renamed"
          ? "Renamed only — no content changes"
          : "No content changes to show",
    };
  }
  if (/Binary files .* differ/m.test(text) || text.includes("\0")) {
    return {
      path: file.path,
      ...(file.origPath ? { origPath: file.origPath } : {}),
      area: file.area,
      additions: 0,
      deletions: 0,
      note: "Binary file — diff not available",
    };
  }
  if (text.length > MAX_DIFF_CHARS) {
    return {
      path: file.path,
      ...(file.origPath ? { origPath: file.origPath } : {}),
      area: file.area,
      additions: 0,
      deletions: 0,
      note: `Diff is too large to show (${Math.round(text.length / 1024)} KB)`,
    };
  }

  let additions = 0;
  let deletions = 0;
  for (const line of text.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) additions++;
    else if (line.startsWith("-") && !line.startsWith("---")) deletions++;
  }
  const hasHunks = /(^|\n)@@ /.test(text);
  if (!hasHunks) {
    return {
      path: file.path,
      ...(file.origPath ? { origPath: file.origPath } : {}),
      area: file.area,
      additions: 0,
      deletions: 0,
      note:
        file.kind === "renamed"
          ? "Renamed only — no content changes"
          : "No content changes to show",
    };
  }
  return {
    path: file.path,
    ...(file.origPath ? { origPath: file.origPath } : {}),
    area: file.area,
    text,
    parsed: parseGitDiff(text) ?? undefined,
    additions,
    deletions,
  };
}

export function stageGitPath(repoRoot: string, path: string): GitOpResult {
  return toOpResult(runGit(["add", "-A", "--", path], repoRoot));
}

export function unstageGitPath(repoRoot: string, path: string): GitOpResult {
  const restore = runGit(["restore", "--staged", "--", path], repoRoot);
  if (restore.ok) return toOpResult(restore);
  const fallback = runGit(["rm", "--cached", "-r", "-q", "--", path], repoRoot);
  return toOpResult(fallback.ok ? fallback : restore);
}

export function stageAllGit(repoRoot: string): GitOpResult {
  return toOpResult(runGit(["add", "-A"], repoRoot));
}

export function unstageAllGit(repoRoot: string): GitOpResult {
  const reset = runGit(["reset", "-q", "--"], repoRoot);
  if (reset.ok) return toOpResult(reset);
  const fallback = runGit(["rm", "--cached", "-r", "-q", "--", "."], repoRoot);
  return toOpResult(fallback.ok ? fallback : reset);
}

export function commitGit(repoRoot: string, message: string): GitCommitResult {
  const trimmed = message.trim();
  if (!trimmed) return { ok: false, error: "Commit message is empty" };
  const res = runGit(["commit", "-m", trimmed], repoRoot);
  if (!res.ok) return { ok: false, error: errorText(res), stdout: res.stdout };
  const hash = runGit(["rev-parse", "--short", "HEAD"], repoRoot);
  return {
    ok: true,
    stdout: res.stdout,
    ...(hash.ok && hash.stdout.trim() ? { shortHash: hash.stdout.trim() } : {}),
  };
}

export function gitFileKey(file: Pick<GitFileEntry, "area" | "path">): string {
  return `${file.area}:${file.path}`;
}

// ---------------------------------------------------------------------------
// Advanced operations: parsed hunks/lines, partial staging, discard, history
// ---------------------------------------------------------------------------

/** Parse the first file's unified diff text into structured hunks with line numbers. */
export function parseGitDiff(raw: string): ParsedGitDiff | null {
  const lines = raw.replace(/\r\n/g, "\n").split("\n");
  let firstHunk = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i]!.startsWith("@@ ")) {
      firstHunk = i;
      break;
    }
  }
  if (firstHunk < 0) return null;

  const headerLines = lines.slice(0, firstHunk);
  while (headerLines.length > 0 && headerLines[headerLines.length - 1] === "") {
    headerLines.pop();
  }
  const isNewFile =
    headerLines.some((l) => l.startsWith("new file mode")) ||
    headerLines.some((l) => l === "--- /dev/null");
  const isDeletedFile =
    headerLines.some((l) => l.startsWith("deleted file mode")) ||
    headerLines.some((l) => l === "+++ /dev/null");
  const binary = headerLines.some(
    (l) => l.startsWith("Binary files ") || l.startsWith("GIT binary patch"),
  );

  const hunks: GitDiffHunk[] = [];
  let i = firstHunk;
  while (i < lines.length) {
    const line = lines[i]!;
    if (!line.startsWith("@@ ")) {
      if (line.startsWith("diff --git ")) break;
      i++;
      continue;
    }
    const m = /^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@(.*)$/.exec(line);
    if (!m) {
      i++;
      continue;
    }
    const oldStart = Number.parseInt(m[1]!, 10);
    const oldCount = m[2] === undefined ? 1 : Number.parseInt(m[2]!, 10);
    const newStart = Number.parseInt(m[3]!, 10);
    const newCount = m[4] === undefined ? 1 : Number.parseInt(m[4]!, 10);
    const section = m[5] ?? "";
    const hunk: GitDiffHunk = {
      index: hunks.length,
      oldStart,
      oldCount,
      newStart,
      newCount,
      section,
      header: line,
      lines: [],
    };
    let oldPos = oldStart;
    let newPos = newStart;
    i++;
    while (i < lines.length) {
      const cur = lines[i]!;
      if (cur === "" && i === lines.length - 1) {
        i++;
        continue;
      }
      if (cur.startsWith("@@ ")) break;
      if (cur.startsWith("diff --git ")) break;
      if (cur.startsWith("\\ No newline at end of file")) {
        const prev = hunk.lines[hunk.lines.length - 1];
        if (prev) prev.noNewline = true;
        i++;
        continue;
      }
      if (cur.startsWith("+")) {
        hunk.lines.push({ kind: "+", text: cur.slice(1), newLine: newPos });
        newPos++;
      } else if (cur.startsWith("-")) {
        hunk.lines.push({ kind: "-", text: cur.slice(1), oldLine: oldPos });
        oldPos++;
      } else if (cur.startsWith(" ") || cur === "") {
        hunk.lines.push({
          kind: " ",
          text: cur.slice(1),
          oldLine: oldPos,
          newLine: newPos,
        });
        oldPos++;
        newPos++;
      } else {
        // Unexpected line (e.g. next file header without diff --git) — stop this hunk.
        break;
      }
      i++;
    }
    hunk.oldCount = oldCount;
    hunk.newCount = newCount;
    hunks.push(hunk);
  }

  if (hunks.length === 0) return null;
  return { headerLines, hunks, isNewFile, isDeletedFile, binary };
}

export interface PartialPatchResult {
  patch: string | null;
  error?: string;
}

function formatHunkLine(line: GitDiffLine): string {
  const marker = line.kind === "+" ? "+" : line.kind === "-" ? "-" : " ";
  const body = `${marker}${line.text}`;
  return line.noNewline ? `${body}\n\\ No newline at end of file` : body;
}

/**
 * Build a valid unified patch for one hunk (whole) or selected changed lines
 * within it. Returns null when the diff has no structured hunks or the
 * requested selection is invalid/empty.
 */
export function buildPartialPatch(
  rawDiffText: string,
  hunkIndex: number,
  selectedLineIndexes?: number[],
): PartialPatchResult {
  const parsed = parseGitDiff(rawDiffText);
  if (!parsed) return { patch: null, error: "No hunks to patch" };
  const hunk = parsed.hunks[hunkIndex];
  if (!hunk) return { patch: null, error: "Hunk not found" };

  const header = parsed.headerLines.join("\n");
  const headerWithNewline = header ? `${header}\n` : "";

  const selectedSet = new Set<number>();
  if (selectedLineIndexes && selectedLineIndexes.length > 0) {
    for (const idx of selectedLineIndexes) {
      const line = hunk.lines[idx];
      if (!line) continue;
      if (line.kind === "+" || line.kind === "-") selectedSet.add(idx);
    }
    if (selectedSet.size === 0) {
      return { patch: null, error: "No changed lines selected" };
    }
  }

  // Whole hunk (no line selection): keep the hunk as-is.
  if (selectedSet.size === 0) {
    const body = hunk.lines.map(formatHunkLine).join("\n");
    return { patch: `${headerWithNewline}${hunk.header}\n${body}\n` };
  }

  // Compute per-line start positions within the hunk.
  const startOld: number[] = [];
  const startNew: number[] = [];
  let oldPos = hunk.oldStart;
  let newPos = hunk.newStart;
  for (const line of hunk.lines) {
    startOld.push(oldPos);
    startNew.push(newPos);
    if (line.kind !== "+") oldPos++;
    if (line.kind !== "-") newPos++;
  }

  const keep = new Set<number>(selectedSet);
  const CONTEXT = 3;
  for (const idx of selectedSet) {
    let back = 0;
    for (let j = idx - 1; j >= 0 && back < CONTEXT; j--) {
      if (hunk.lines[j]!.kind !== " ") break;
      keep.add(j);
      back++;
    }
    let fwd = 0;
    for (let j = idx + 1; j < hunk.lines.length && fwd < CONTEXT; j++) {
      if (hunk.lines[j]!.kind !== " ") break;
      keep.add(j);
      fwd++;
    }
  }

  // Group consecutive kept indexes into blocks, split at unkept lines.
  const blocks: Array<{ from: number; to: number }> = [];
  let cur: { from: number; to: number } | null = null;
  for (let j = 0; j < hunk.lines.length; j++) {
    if (keep.has(j)) {
      if (!cur) cur = { from: j, to: j };
      else cur.to = j;
    } else if (cur) {
      blocks.push(cur);
      cur = null;
    }
  }
  if (cur) blocks.push(cur);

  const pieces: string[] = [];
  for (const block of blocks) {
    let hasSelected = false;
    let oldCount = 0;
    let newCount = 0;
    const outLines: string[] = [];
    for (let j = block.from; j <= block.to; j++) {
      const line = hunk.lines[j]!;
      if (selectedSet.has(j)) hasSelected = true;
      if (line.kind !== "+") oldCount++;
      if (line.kind !== "-") newCount++;
      outLines.push(formatHunkLine(line));
    }
    if (!hasSelected || outLines.length === 0) continue;
    const sOld = startOld[block.from] ?? hunk.oldStart;
    const sNew = startNew[block.from] ?? hunk.newStart;
    pieces.push(
      `@@ -${sOld},${oldCount} +${sNew},${newCount} @@${hunk.section}\n${outLines.join("\n")}`,
    );
  }
  if (pieces.length === 0) return { patch: null, error: "Nothing selected to patch" };
  return { patch: `${headerWithNewline}${pieces.join("\n")}\n` };
}

/** Apply a unified patch to the index (`cached`) or working tree. */
export function applyGitPatch(
  repoRoot: string,
  patchText: string,
  options: { cached?: boolean; reverse?: boolean } = {},
): GitOpResult {
  if (!patchText.trim()) return { ok: false, error: "Empty patch" };
  const args = ["apply", "--whitespace=nowarn"];
  if (options.cached) args.push("--cached");
  if (options.reverse) args.push("--reverse");
  args.push("-");
  const res = runGit(args, repoRoot, patchText);
  if (res.ok) return { ok: true, stdout: res.stdout };
  // Retry with recount when context/hunk counts were approximated.
  if (!/fatal: not a git repository/i.test(res.stderr)) {
    const retryArgs = [...args.slice(0, -1), "--recount", "-"];
    const retry = runGit(retryArgs, repoRoot, patchText);
    if (retry.ok) return { ok: true, stdout: retry.stdout };
  }
  return { ok: false, error: errorText(res), stdout: res.stdout };
}

/** Discard a file's working tree changes (unstaged/untracked only). */
export function discardGitFile(repoRoot: string, file: GitFileEntry): GitOpResult {
  if (file.area === "staged") {
    return {
      ok: false,
      error: "Unstage the file before discarding its working changes",
    };
  }
  if (file.area === "untracked") {
    const absPath = isAbsolute(file.path) ? file.path : join(repoRoot, file.path);
    try {
      rmSync(absPath, { force: true, recursive: true });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }
  }
  const restore = runGit(["restore", "--worktree", "--", file.path], repoRoot);
  if (restore.ok) return toOpResult(restore);
  const fallback = runGit(["checkout", "--", file.path], repoRoot);
  return toOpResult(fallback.ok ? fallback : restore);
}

/** Recent commits for the Git UI sidebar (newest first). */
export function readGitCommits(repoRoot: string, limit = 8): GitCommitEntry[] {
  const res = runGit(
    [
      "log",
      `-n${Math.max(1, limit)}`,
      "--pretty=format:%H%x1f%h%x1f%s%x1f%an%x1f%ar%x1f%ad",
      "--date=short",
    ],
    repoRoot,
  );
  if (!res.ok || !res.stdout.trim()) return [];
  const commits: GitCommitEntry[] = [];
  for (const line of res.stdout.split("\n")) {
    if (!line.trim()) continue;
    const parts = line.split("\x1f");
    const [hash, shortHash, subject, author, relativeDate, date] = parts;
    if (!hash || !shortHash) continue;
    commits.push({
      hash,
      shortHash,
      subject: subject || "(no subject)",
      author: author || "",
      relativeDate: relativeDate || "",
      date: date || "",
    });
  }
  return commits;
}

/** Whether this file supports hunk/line partial staging safely. */
export function canPartiallyStage(
  file: Pick<GitFileEntry, "kind"> | undefined,
  diff: GitDiffData | null | undefined,
): boolean {
  if (!file || file.kind !== "modified") return false;
  const parsed = diff?.parsed;
  if (!diff?.text || !parsed) return false;
  if (parsed.binary || parsed.isNewFile || parsed.isDeletedFile) return false;
  return parsed.hunks.length > 0;
}

/** Load a commit's full patch for the Git UI preview pane (read-only). */
export function readGitCommitDiff(repoRoot: string, commit: GitCommitEntry): GitDiffData {
  let res = runGit(
    ["show", "--format=", "--patch", "--no-color", "--find-renames", commit.hash],
    repoRoot,
  );
  let text = res.ok ? res.stdout : "";
  if (!text.trim()) {
    res = runGit(
      ["diff", "--no-color", "--find-renames", `${commit.hash}^`, commit.hash],
      repoRoot,
    );
    text = res.ok ? res.stdout : "";
  }
  const base: GitDiffData = {
    path: "",
    area: "commit",
    additions: 0,
    deletions: 0,
    commit: {
      hash: commit.hash,
      shortHash: commit.shortHash,
      subject: commit.subject,
      author: commit.author,
      date: commit.date,
    },
  };
  if (!text.trim()) {
    return {
      ...base,
      note: res.ok
        ? "No patch to show for this commit"
        : `git show failed: ${errorText(res)}`,
    };
  }
  if (/^Binary files .* differ/m.test(text) || text.includes("\0")) {
    return { ...base, note: "Binary changes only — diff not available" };
  }
  if (text.length > MAX_DIFF_CHARS) {
    return {
      ...base,
      note: `Commit diff is too large to show (${Math.round(text.length / 1024)} KB)`,
    };
  }
  let additions = 0;
  let deletions = 0;
  for (const line of text.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) additions++;
    else if (line.startsWith("-") && !line.startsWith("---")) deletions++;
  }
  return { ...base, text, additions, deletions };
}
