import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  commitGit,
  gitFileKey,
  readGitDiff,
  readGitSnapshot,
  stageAllGit,
  stageGitPath,
  unstageAllGit,
  unstageGitPath,
} from "../src/git.ts";

let root = "";
let repo = "";

function run(args: string[], cwd: string): void {
  const proc = Bun.spawnSync({
    cmd: ["git", ...args],
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
  if (proc.exitCode !== 0) {
    const err = new TextDecoder().decode(proc.stderr);
    throw new Error(`git ${args.join(" ")} failed: ${err}`);
  }
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "agy-git-test-"));
  repo = join(root, "repo");
  mkdirSync(repo, { recursive: true });
  run(["init", "-q"], repo);
  run(["config", "user.email", "test@example.com"], repo);
  run(["config", "user.name", "Test User"], repo);
  run(["config", "commit.gpgsign", "false"], repo);
  writeFileSync(join(repo, "a.txt"), "one\ntwo\n", "utf8");
  run(["add", "a.txt"], repo);
  run(["commit", "-q", "-m", "init"], repo);

  writeFileSync(join(repo, "a.txt"), "one\nTWO\nthree\n", "utf8");
  writeFileSync(join(repo, "b.txt"), "hello\nworld\n", "utf8");
  writeFileSync(join(repo, "c.txt"), "new file\n", "utf8");
  run(["add", "c.txt"], repo);
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe("git UI behavior", () => {
  test("reports non-repository folders", () => {
    const outside = join(root, "not-repo");
    mkdirSync(outside, { recursive: true });
    const snap = readGitSnapshot(outside);
    expect(snap.isRepo).toBe(false);
    expect(snap.files).toEqual([]);
  });

  test("snapshots staged, unstaged and untracked files with numstat", () => {
    const snap = readGitSnapshot(repo);
    expect(snap.isRepo).toBe(true);
    expect(snap.branch).toBeTruthy();
    expect(snap.repoRoot?.length).toBeGreaterThan(0);

    expect(snap.files.map((f) => gitFileKey(f))).toEqual([
      "staged:c.txt",
      "unstaged:a.txt",
      "untracked:b.txt",
    ]);
    const [c, a, b] = snap.files;
    expect(c?.kind).toBe("added");
    expect(c?.additions).toBe(1);
    expect(c?.deletions).toBe(0);
    expect(a?.kind).toBe("modified");
    expect(a?.additions).toBe(2);
    expect(a?.deletions).toBe(1);
    expect(b?.kind).toBe("untracked");
  });

  test("loads diffs for staged, unstaged and untracked files", () => {
    const snap = readGitSnapshot(repo);
    const repoRoot = snap.repoRoot!;
    const byKey = new Map(snap.files.map((f) => [gitFileKey(f), f]));

    const staged = readGitDiff(repoRoot, byKey.get("staged:c.txt")!);
    expect(staged.text).toContain("+new file");
    expect(staged.additions).toBe(1);
    expect(staged.deletions).toBe(0);

    const unstaged = readGitDiff(repoRoot, byKey.get("unstaged:a.txt")!);
    expect(unstaged.text).toContain("@@");
    expect(unstaged.text).toContain("+TWO");
    expect(unstaged.text).toContain("-two");
    expect(unstaged.additions).toBe(2);
    expect(unstaged.deletions).toBe(1);

    const untracked = readGitDiff(repoRoot, byKey.get("untracked:b.txt")!);
    expect(untracked.hunks).toBeDefined();
    expect(untracked.hunks?.length).toBe(1);
    expect(untracked.hunks?.[0]?.lines).toEqual(["+hello", "+world"]);
    expect(untracked.additions).toBe(2);
    expect(untracked.deletions).toBe(0);
  });

  test("stages and unstages individual files and all files", () => {
    const repoRoot = readGitSnapshot(repo).repoRoot!;

    expect(stageGitPath(repoRoot, "a.txt").ok).toBe(true);
    let snap = readGitSnapshot(repo);
    expect(snap.files.map((f) => gitFileKey(f))).toEqual([
      "staged:a.txt",
      "staged:c.txt",
      "untracked:b.txt",
    ]);

    expect(unstageGitPath(repoRoot, "a.txt").ok).toBe(true);
    snap = readGitSnapshot(repo);
    expect(snap.files.map((f) => gitFileKey(f))).toEqual([
      "staged:c.txt",
      "unstaged:a.txt",
      "untracked:b.txt",
    ]);

    expect(stageAllGit(repoRoot).ok).toBe(true);
    snap = readGitSnapshot(repo);
    expect(snap.files.filter((f) => f.area === "staged").map((f) => f.path)).toEqual([
      "a.txt",
      "b.txt",
      "c.txt",
    ]);
    expect(snap.files.filter((f) => f.area !== "staged")).toEqual([]);

    expect(unstageAllGit(repoRoot).ok).toBe(true);
    snap = readGitSnapshot(repo);
    expect(snap.files.filter((f) => f.area === "staged")).toEqual([]);
  });

  test("commits staged files and returns the short hash", () => {
    const repoRoot = readGitSnapshot(repo).repoRoot!;
    expect(commitGit(repoRoot, "   ").ok).toBe(false);

    expect(stageGitPath(repoRoot, "a.txt").ok).toBe(true);
    expect(stageGitPath(repoRoot, "c.txt").ok).toBe(true);
    const res = commitGit(repoRoot, "test: update a and add c");
    expect(res.ok).toBe(true);
    expect(res.shortHash).toBeTruthy();

    const snap = readGitSnapshot(repo);
    expect(snap.files.map((f) => gitFileKey(f))).toEqual(["untracked:b.txt"]);
  });
});
