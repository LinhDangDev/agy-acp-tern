import { afterEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  applyGitPatch,
  buildPartialPatch,
  commitGit,
  discardGitFile,
  readGitCommitDiff,
  readGitCommits,
  readGitDiff,
  readGitSnapshot,
  stageGitPath,
} from "../src/git.ts";

const dirs: string[] = [];

function git(args: string[], cwd: string): string {
  const proc = Bun.spawnSync({
    cmd: ["git", ...args],
    cwd,
    stdout: "pipe",
    stderr: "pipe",
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
  if (proc.exitCode !== 0) {
    throw new Error(`git ${args.join(" ")} failed: ${new TextDecoder().decode(proc.stderr)}`);
  }
  return new TextDecoder().decode(proc.stdout);
}

function makeRepo(files: Record<string, string>): string {
  const root = mkdtempSync(join(tmpdir(), "agy-git-adv-"));
  dirs.push(root);
  git(["init", "-q"], root);
  git(["config", "user.email", "test@example.com"], root);
  git(["config", "user.name", "Test User"], root);
  git(["config", "commit.gpgsign", "false"], root);
  git(["config", "core.autocrlf", "false"], root);
  for (const [name, content] of Object.entries(files)) {
    writeFileSync(join(root, name), content, "utf8");
  }
  git(["add", "-A"], root);
  git(["commit", "-q", "-m", "initial commit"], root);
  return root;
}

afterEach(() => {
  while (dirs.length > 0) {
    rmSync(dirs.pop()!, { recursive: true, force: true });
  }
});

const LONG_BASE = Array.from({ length: 30 }, (_, i) => `line ${i + 1}`).join("\n") + "\n";

describe("git advanced operations", () => {
  test("parses hunks with line numbers", () => {
    const repo = makeRepo({ "a.txt": LONG_BASE });
    const lines = LONG_BASE.split("\n");
    lines[2] = "LINE THREE";
    lines[25] = "LINE TWENTY-SIX";
    writeFileSync(join(repo, "a.txt"), lines.join("\n"), "utf8");

    const snap = readGitSnapshot(repo);
    const file = snap.files.find((f) => f.path === "a.txt")!;
    const diff = readGitDiff(snap.repoRoot!, file);
    expect(diff.parsed).toBeDefined();
    expect(diff.parsed!.hunks.length).toBe(2);

    const h0 = diff.parsed!.hunks[0]!;
    expect(h0.lines.some((l) => l.kind === "-" && l.text === "line 3" && l.oldLine === 3)).toBe(true);
    expect(h0.lines.some((l) => l.kind === "+" && l.text === "LINE THREE" && l.newLine === 3)).toBe(true);
    const h1 = diff.parsed!.hunks[1]!;
    expect(h1.lines.some((l) => l.kind === "+" && l.text === "LINE TWENTY-SIX")).toBe(true);
  });

  test("stages only selected lines from a hunk", () => {
    const repo = makeRepo({ "a.txt": LONG_BASE });
    // Two separate line replacements inside one hunk (lines 5 and 7).
    const lines = LONG_BASE.split("\n");
    lines[4] = "line 5 changed";
    lines[6] = "line 7 changed";
    writeFileSync(join(repo, "a.txt"), lines.join("\n"), "utf8");

    const snap = readGitSnapshot(repo);
    const file = snap.files.find((f) => f.path === "a.txt")!;
    const diff = readGitDiff(snap.repoRoot!, file);
    const hunk = diff.parsed!.hunks[0]!;
    const del5 = hunk.lines.findIndex((l) => l.kind === "-" && l.text === "line 5");
    const add5 = hunk.lines.findIndex((l) => l.kind === "+" && l.text === "line 5 changed");
    const add7 = hunk.lines.findIndex((l) => l.kind === "+" && l.text === "line 7 changed");
    expect(del5).toBeGreaterThanOrEqual(0);
    expect(add5).toBeGreaterThanOrEqual(0);
    expect(add7).toBeGreaterThanOrEqual(0);

    const built = buildPartialPatch(diff.text!, 0, [del5, add5]);
    expect(built.patch).toBeTruthy();
    const applied = applyGitPatch(snap.repoRoot!, built.patch!, { cached: true });
    expect(applied.ok).toBe(true);

    const cached = git(["diff", "--cached", "--", "a.txt"], repo);
    expect(cached).toContain("+line 5 changed");
    expect(cached).not.toContain("line 7 changed");
    const unstaged = git(["diff", "--", "a.txt"], repo);
    expect(unstaged).toContain("+line 7 changed");
    expect(unstaged).not.toContain("+line 5 changed");
  });

  test("stages and reverse-applies a whole hunk", () => {
    const repo = makeRepo({ "a.txt": LONG_BASE });
    const lines = LONG_BASE.split("\n");
    lines[2] = "LINE THREE";
    lines[25] = "LINE TWENTY-SIX";
    writeFileSync(join(repo, "a.txt"), lines.join("\n"), "utf8");
    const snap = readGitSnapshot(repo);
    const file = snap.files.find((f) => f.path === "a.txt")!;
    const diff = readGitDiff(snap.repoRoot!, file);

    const hunk0 = buildPartialPatch(diff.text!, 0);
    expect(applyGitPatch(snap.repoRoot!, hunk0.patch!, { cached: true }).ok).toBe(true);
    const cached = git(["diff", "--cached", "--", "a.txt"], repo);
    expect(cached).toContain("+LINE THREE");
    expect(cached).not.toContain("+LINE TWENTY-SIX");
    const unstaged = git(["diff", "--", "a.txt"], repo);
    expect(unstaged).toContain("+LINE TWENTY-SIX");
    expect(unstaged).not.toContain("+LINE THREE");

    // Unstage the second hunk from the unstaged diff? Now stage second hunk then reverse it.
    const hunk1 = buildPartialPatch(unstaged, 0);
    expect(applyGitPatch(snap.repoRoot!, hunk1.patch!, { cached: true }).ok).toBe(true);
    const stagedBoth = readGitSnapshot(repo).files.find((f) => f.path === "a.txt")!;
    const stagedDiff = readGitDiff(snap.repoRoot!, stagedBoth);
    expect(stagedDiff.parsed!.hunks.length).toBe(2);
    const undo = buildPartialPatch(stagedDiff.text!, 0);
    expect(applyGitPatch(snap.repoRoot!, undo.patch!, { cached: true, reverse: true }).ok).toBe(true);
    const afterUndo = git(["diff", "--cached", "--", "a.txt"], repo);
    expect(afterUndo).toContain("+LINE TWENTY-SIX");
    expect(afterUndo).not.toContain("+LINE THREE");
  });

  test("discards a hunk or selected lines in the working tree", () => {
    const repo = makeRepo({ "a.txt": LONG_BASE });
    const lines = LONG_BASE.split("\n");
    lines[2] = "LINE THREE";
    lines[4] = "LINE FIVE";
    lines[25] = "LINE TWENTY-SIX";
    writeFileSync(join(repo, "a.txt"), lines.join("\n"), "utf8");
    const snap = readGitSnapshot(repo);
    const file = snap.files.find((f) => f.path === "a.txt")!;
    const diff = readGitDiff(snap.repoRoot!, file);
    expect(diff.parsed!.hunks.length).toBe(2);

    // Discard the second hunk (reverse apply to working tree).
    const hunk1 = buildPartialPatch(diff.text!, 1);
    expect(applyGitPatch(snap.repoRoot!, hunk1.patch!, { reverse: true }).ok).toBe(true);
    let content = readFileSync(join(repo, "a.txt"), "utf8").replace(/\r\n/g, "\n");
    expect(content).toContain("LINE THREE");
    expect(content).toContain("LINE FIVE");
    expect(content).toContain("line 26");
    expect(content).not.toContain("LINE TWENTY-SIX");

    // First hunk now has both changes; discard only the line 3 pair.
    const remaining = readGitDiff(snap.repoRoot!, readGitSnapshot(repo).files.find((f) => f.path === "a.txt")!);
    const hunk = remaining.parsed!.hunks[0]!;
    const del3 = hunk.lines.findIndex((l) => l.kind === "-" && l.text === "line 3");
    const add3 = hunk.lines.findIndex((l) => l.kind === "+" && l.text === "LINE THREE");
    const patch = buildPartialPatch(remaining.text!, 0, [del3, add3]);
    expect(applyGitPatch(snap.repoRoot!, patch.patch!, { reverse: true }).ok).toBe(true);
    content = readFileSync(join(repo, "a.txt"), "utf8").replace(/\r\n/g, "\n");
    expect(content).toContain("line 3");
    expect(content).not.toContain("LINE THREE");
    expect(content).toContain("LINE FIVE");
  });

  test("discards whole files safely by area", () => {
    const repo = makeRepo({ "a.txt": LONG_BASE });
    writeFileSync(join(repo, "a.txt"), "changed\n", "utf8");
    writeFileSync(join(repo, "new.txt"), "new\n", "utf8");
    writeFileSync(join(repo, "staged.txt"), "staged\n", "utf8");
    stageGitPath(repo, "staged.txt");

    const snap = readGitSnapshot(repo);
    const unstaged = snap.files.find((f) => f.path === "a.txt")!;
    expect(discardGitFile(repo, unstaged).ok).toBe(true);
    expect(readFileSync(join(repo, "a.txt"), "utf8").replace(/\r\n/g, "\n")).toBe(LONG_BASE);

    const staged = snap.files.find((f) => f.path === "staged.txt")!;
    const refused = discardGitFile(repo, staged);
    expect(refused.ok).toBe(false);
    expect(existsSync(join(repo, "staged.txt"))).toBe(true);

    const untracked = snap.files.find((f) => f.path === "new.txt")!;
    expect(discardGitFile(repo, untracked).ok).toBe(true);
    expect(existsSync(join(repo, "new.txt"))).toBe(false);
  });

  test("reads recent commits and their diffs", () => {
    const repo = makeRepo({ "a.txt": "one\n" });
    writeFileSync(join(repo, "a.txt"), "one\ntwo\n", "utf8");
    stageGitPath(repo, "a.txt");
    const commit = commitGit(repo, "second commit");
    expect(commit.ok).toBe(true);

    const commits = readGitCommits(repo, 5);
    expect(commits.length).toBe(2);
    expect(commits[0]?.subject).toBe("second commit");
    expect(commits[1]?.subject).toBe("initial commit");
    expect(commits[0]?.shortHash.length).toBeGreaterThan(0);

    const diff = readGitCommitDiff(repo, commits[0]!);
    expect(diff.area).toBe("commit");
    expect(diff.text).toContain("+two");
    expect(diff.additions).toBe(1);
    expect(diff.commit?.subject).toBe("second commit");
  });
});
