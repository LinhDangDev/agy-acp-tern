import { describe, expect, test } from "bun:test";
import type { GitCommitEntry, GitDiffData, GitFileEntry, ParsedGitDiff } from "../src/git.ts";
import type { TspNode } from "../src/tsp/types.ts";
import {
  buildGitOverlay,
  createGitOverlayState,
  gitLogNodeId,
  parseGitLogIndex,
  type GitOverlayState,
} from "../src/ui/git-overlay.ts";

const modifiedFile: GitFileEntry = {
  path: "src/app.ts",
  area: "unstaged",
  kind: "modified",
  indexStatus: " ",
  worktreeStatus: "M",
  additions: 2,
  deletions: 1,
};

const stagedFile: GitFileEntry = {
  path: "src/new.ts",
  area: "staged",
  kind: "modified",
  indexStatus: "A",
  worktreeStatus: " ",
  additions: 5,
  deletions: 0,
};

const parsedDiff: ParsedGitDiff = {
  headerLines: ["diff --git a/src/app.ts b/src/app.ts", "--- a/src/app.ts", "+++ b/src/app.ts"],
  isNewFile: false,
  isDeletedFile: false,
  binary: false,
  hunks: [
    {
      index: 0,
      oldStart: 10,
      oldCount: 2,
      newStart: 10,
      newCount: 2,
      section: "",
      header: "@@ -10,2 +10,2 @@",
      lines: [
        { kind: "-", text: "const oldValue = 1;", oldLine: 10 },
        { kind: "+", text: "const newValue = 2;", newLine: 10 },
        { kind: " ", text: "export {}", oldLine: 11, newLine: 11 },
      ],
    },
    {
      index: 1,
      oldStart: 40,
      oldCount: 1,
      newStart: 40,
      newCount: 1,
      section: "",
      header: "@@ -40 +40 @@",
      lines: [
        { kind: "-", text: "old", oldLine: 40 },
        { kind: "+", text: "new", newLine: 40 },
      ],
    },
  ],
};

const commits: GitCommitEntry[] = [
  {
    hash: "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
    shortHash: "aaaaaaa",
    subject: "feat: latest change",
    author: "Dev",
    relativeDate: "2 hours ago",
    date: "2026-12-30",
  },
  {
    hash: "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb",
    shortHash: "bbbbbbb",
    subject: "initial commit",
    author: "Dev",
    relativeDate: "2 days ago",
    date: "2026-12-28",
  },
];

function findNode(node: TspNode, id: string): TspNode | undefined {
  if (node.id === id) return node;
  for (const child of node.c ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return undefined;
}

function makeState(overrides: Partial<GitOverlayState> = {}): GitOverlayState {
  return {
    ...createGitOverlayState("D:/repo"),
    isRepo: true,
    repoRoot: "D:/repo",
    branch: "main",
    files: [modifiedFile],
    commits,
    loading: false,
    diff: {
      path: "src/app.ts",
      area: "unstaged",
      text: "@@ -10,2 +10,2 @@\n-const oldValue = 1;\n+const newValue = 2;\n export {}\n@@ -40 +40 @@\n-old\n+new\n",
      parsed: parsedDiff,
      additions: 2,
      deletions: 2,
    },
    ...overrides,
  };
}

describe("Git UI advanced", () => {
  test("parses commit item ids", () => {
    expect(parseGitLogIndex(gitLogNodeId(3))).toBe(3);
    expect(parseGitLogIndex("layer.git.file.1")).toBeNull();
  });

  test("shows hunk toolbar with hunk-level actions and selection summary", () => {
    const hunkOnly = buildGitOverlay(makeState());
    const bar = findNode(hunkOnly, "layer.git.hunk.bar");
    expect(bar).toBeDefined();
    expect(JSON.stringify(bar)).toContain("Hunk 1/2");
    const stageBtn = findNode(hunkOnly, "layer.git.hunk.stage");
    expect(stageBtn?.p?.text).toBe("Stage hunk");
    expect(stageBtn?.p?.actions).toEqual({ click: "git-stage-partial" });
    const discardBtn = findNode(hunkOnly, "layer.git.hunk.discard");
    expect(discardBtn?.p?.text).toBe("Discard hunk");
    expect(discardBtn?.p?.actions).toEqual({ click: "git-discard-partial" });

    const linesSelected = buildGitOverlay(
      makeState({ activeHunkIndex: 1, selectedLineIndexes: [0, 1], lineAnchor: 0, lineCursor: 1 }),
    );
    const bar2 = findNode(linesSelected, "layer.git.hunk.bar");
    expect(JSON.stringify(bar2)).toContain("Hunk 2/2");
    expect(JSON.stringify(bar2)).toContain("Selected 2 lines (+1 −1)");
    expect(findNode(linesSelected, "layer.git.hunk.stage")?.p?.text).toBe("Stage lines");
    expect(findNode(linesSelected, "layer.git.hunk.discard")?.p?.text).toBe("Discard lines");
    const diffNode = findNode(linesSelected, "layer.git.diff");
    expect(diffNode?.p?.actions).toEqual({ line: "git-line" });
  });

  test("staged file shows unstage hunk action instead of stage/discard", () => {
    const state = makeState({
      files: [stagedFile],
      selectedIndex: 0,
      diff: {
        path: "src/new.ts",
        area: "staged",
        text: "@@ -0,0 +1,2 @@\n+export const a = 1;\n+export const b = 2;\n",
        parsed: {
          headerLines: ["diff --git a/src/new.ts b/src/new.ts", "--- a/src/new.ts", "+++ b/src/new.ts"],
          isNewFile: false,
          isDeletedFile: false,
          binary: false,
          hunks: [
            {
              index: 0,
              oldStart: 0,
              oldCount: 0,
              newStart: 1,
              newCount: 2,
              section: "",
              header: "@@ -0,0 +1,2 @@",
              lines: [
                { kind: "+", text: "export const a = 1;", newLine: 1 },
                { kind: "+", text: "export const b = 2;", newLine: 2 },
              ],
            },
          ],
        },
        additions: 2,
        deletions: 0,
      },
    });
    const node = buildGitOverlay(state);
    expect(findNode(node, "layer.git.hunk.unstage")?.p?.actions).toEqual({
      click: "git-unstage-partial",
    });
    expect(findNode(node, "layer.git.hunk.stage")).toBeUndefined();
    expect(findNode(node, "layer.git.hunk.discard")).toBeUndefined();
  });

  test("added files fall back to whole-file staging (no hunk toolbar)", () => {
    const node = buildGitOverlay(
      makeState({
        files: [{ ...stagedFile, kind: "added" }],
        selectedIndex: 0,
        diff: {
          path: "src/new.ts",
          area: "staged",
          text: "@@ -0,0 +1 @@\n+export const a = 1;\n",
          parsed: {
            headerLines: ["diff --git a/src/new.ts b/src/new.ts", "new file mode 100644", "--- /dev/null", "+++ b/src/new.ts"],
            isNewFile: true,
            isDeletedFile: false,
            binary: false,
            hunks: [
              {
                index: 0,
                oldStart: 0,
                oldCount: 0,
                newStart: 1,
                newCount: 1,
                section: "",
                header: "@@ -0,0 +1 @@",
                lines: [{ kind: "+", text: "export const a = 1;", newLine: 1 }],
              },
            ],
          },
          additions: 1,
          deletions: 0,
        },
      }),
    );
    expect(findNode(node, "layer.git.hunk.bar")).toBeUndefined();
    expect(findNode(node, "layer.git.diff")).toBeDefined();
  });

  test("renders recent commits list and a commit diff view", () => {
    const withCommits = buildGitOverlay(makeState());
    const commitList = findNode(withCommits, "layer.git.list.commits");
    expect(commitList?.k).toBe("list");
    expect(commitList?.c).toHaveLength(2);
    expect(commitList?.c?.[0]?.id).toBe("layer.git.log.0");
    expect(commitList?.c?.[0]?.p?.label).toBe("aaaaaaa feat: latest change");
    expect(commitList?.c?.[0]?.p?.value).toBe("2 hours ago");
    expect(commitList?.p?.selected).toBeUndefined();

    const commitDiff: GitDiffData = {
      path: "",
      area: "commit",
      text: "diff --git a/a.txt b/a.txt\n@@ -1 +1 @@\n-one\n+two\n",
      additions: 1,
      deletions: 1,
      commit: {
        hash: commits[0]!.hash,
        shortHash: "aaaaaaa",
        subject: "feat: latest change",
        author: "Dev",
        date: "2026-12-30",
      },
    };
    const commitView = buildGitOverlay(
      makeState({ selectedCommitIndex: 0, diff: commitDiff }),
    );
    expect(findNode(commitView, "layer.git.file.head")).toBeUndefined();
    const head = findNode(commitView, "layer.git.commit.head");
    expect(head).toBeDefined();
    expect(JSON.stringify(head)).toContain("feat: latest change");
    expect(JSON.stringify(head)).toContain("Commit");
    const diffNode = findNode(commitView, "layer.git.diff");
    expect(diffNode?.k).toBe("diff");
    expect(String(diffNode?.p?.text)).toContain("+two");
    // Commit diffs are read-only: no line click action, no hunk toolbar.
    expect(diffNode?.p?.actions).toBeUndefined();
    expect(findNode(commitView, "layer.git.hunk.bar")).toBeUndefined();
    expect(findNode(commitView, "layer.git.list.commits")?.p?.selected).toBe("layer.git.log.0");
  });

  test("keeps the clean banner while exposing recent commits on a clean tree", () => {
    const node = buildGitOverlay(
      makeState({ files: [], selectedIndex: 0, diff: null, selectedCommitIndex: null }),
    );
    expect(findNode(node, "layer.git.clean")).toBeDefined();
    expect(findNode(node, "layer.git.list.commits")).toBeDefined();
    expect(findNode(node, "layer.git.pane.empty")).toBeDefined();
  });

  test("footer hints document hunk/line keys", () => {
    const node = buildGitOverlay(makeState());
    const foot = findNode(node, "layer.git.foot");
    const text = JSON.stringify(foot);
    expect(text).toContain("Alt+↑↓ hunk");
    expect(text).toContain("Shift+↑↓ lines");
    expect(text).toContain("x discard");
  });
});
