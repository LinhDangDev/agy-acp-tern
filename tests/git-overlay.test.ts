import { describe, expect, test } from "bun:test";
import type { GitFileEntry } from "../src/git.ts";
import { buildLayerRegion } from "../src/ui/overlays.ts";
import {
  buildGitOverlay,
  createGitOverlayState,
  gitItemNodeId,
  parseGitItemIndex,
  type GitOverlayState,
} from "../src/ui/git-overlay.ts";

const stagedFile: GitFileEntry = {
  path: "src/new.ts",
  area: "staged",
  kind: "added",
  indexStatus: "A",
  worktreeStatus: " ",
  additions: 12,
  deletions: 0,
};

const unstagedFile: GitFileEntry = {
  path: "src/app.ts",
  area: "unstaged",
  kind: "modified",
  indexStatus: " ",
  worktreeStatus: "M",
  additions: 2,
  deletions: 1,
};

const untrackedFile: GitFileEntry = {
  path: "notes.txt",
  area: "untracked",
  kind: "untracked",
  indexStatus: "?",
  worktreeStatus: "?",
};

function makeState(overrides: Partial<GitOverlayState> = {}): GitOverlayState {
  return {
    ...createGitOverlayState("D:/repo"),
    isRepo: true,
    repoRoot: "D:/repo",
    branch: "main",
    files: [stagedFile, unstagedFile, untrackedFile],
    selectedIndex: 0,
    diff: {
      path: "src/new.ts",
      area: "staged",
      text: "diff --git a/src/new.ts b/src/new.ts\n@@ -0,0 +1,2 @@\n+hello\n+world\n",
      additions: 2,
      deletions: 0,
    },
    loading: false,
    ...overrides,
  };
}

function findNode(node: ReturnType<typeof buildGitOverlay>, id: string): ReturnType<typeof buildGitOverlay> | undefined {
  if (node.id === id) return node;
  for (const child of node.c ?? []) {
    const found = findNode(child, id);
    if (found) return found;
  }
  return undefined;
}

describe("Git UI overlay builder", () => {
  test("parses item node ids", () => {
    expect(parseGitItemIndex(gitItemNodeId(7))).toBe(7);
    expect(parseGitItemIndex("layer.git.file.x")).toBeNull();
  });

  test("builds a full-screen overlay with head, files, diff, commit box and footer", () => {
    const node = buildGitOverlay(makeState());
    expect(node.id).toBe("layer.git");
    expect(node.k).toBe("overlay");
    expect(node.p?.size).toBe("full");
    expect(node.p?.modal).toBe(true);
    expect(node.p?.outside).toBeUndefined();
    expect(node.p?.actions).toEqual({ outside: "git-close" });
    expect(node.p?.end).toBe("layer.git.close");
    expect(node.p?.foot).toBe("layer.git.foot");
    expect(JSON.stringify(node.p?.head)).toContain("main");
    expect(node.p?.meta).toBe("D:/repo");

    const stagedList = findNode(node, "layer.git.list.staged");
    expect(stagedList?.k).toBe("list");
    expect(stagedList?.p?.selected).toBe("layer.git.file.0");
    expect(stagedList?.c).toHaveLength(1);
    const item = stagedList?.c?.[0];
    expect(item?.k).toBe("item");
    expect(item?.p?.label).toBe("new.ts");
    expect(item?.p?.detail).toBe("src/");
    expect(String(item?.p?.value)).toContain("A");
    expect(String(item?.p?.value)).toContain("+12");

    const changesList = findNode(node, "layer.git.list.changes");
    expect(changesList?.c).toHaveLength(2);
    expect(changesList?.p?.selected).toBeUndefined();

    const diff = findNode(node, "layer.git.diff");
    expect(diff?.k).toBe("diff");
    expect(String(diff?.p?.text)).toContain("+hello");
    expect(diff?.p?.mode).toBe("split");
    expect(diff?.p?.path).toBe("src/new.ts");

    const commitInput = findNode(node, "layer.git.commit.input");
    expect(commitInput?.k).toBe("input");
    expect(commitInput?.p?.text).toBe("");
    expect(commitInput?.p?.readonly).toBe(true);

    const stageAll = findNode(node, "layer.git.foot.stage-all");
    expect(stageAll?.p?.actions).toEqual({ click: "git-stage-all" });
    expect(stageAll?.p?.keys).toEqual(["a"]);
  });

  test("reflects selected file, unified mode and untracked hunks", () => {
    const state = makeState({
      selectedIndex: 2,
      viewMode: "unified",
      diff: {
        path: "notes.txt",
        area: "untracked",
        hunks: [{ oldStart: 0, newStart: 1, lines: ["+note"] }],
        additions: 1,
        deletions: 0,
      },
    });
    const node = buildGitOverlay(state);
    const changesList = findNode(node, "layer.git.list.changes");
    expect(changesList?.p?.selected).toBe("layer.git.file.2");

    const diff = findNode(node, "layer.git.diff");
    expect(diff?.p?.mode).toBe("unified");
    expect(JSON.stringify(diff?.p?.hunks)).toContain("+note");
    expect(diff?.p?.text).toBeUndefined();

    const head = findNode(node, "layer.git.file.head");
    expect(JSON.stringify(head)).toContain("Untracked");
  });

  test("shows commit editing state with a selected commit card and write/cancel buttons", () => {
    const state = makeState({
      commitEditing: true,
      commitMessage: "feat: add git ui",
      commitCursor: 5,
    });
    const node = buildGitOverlay(state);
    const commitCard = findNode(node, "layer.git.commit");
    expect(commitCard?.k).toBe("card");
    expect(commitCard?.p?.selected).toBe(true);
    const input = findNode(node, "layer.git.commit.input");
    expect(input?.p?.readonly).toBe(false);
    expect(input?.p?.text).toBe("feat: add git ui");
    expect(input?.p?.cursor).toBe(5);
    const write = findNode(node, "layer.git.commit.write");
    expect(write?.p?.text).toBe("Commit");
    expect(write?.p?.actions).toEqual({ click: "git-commit" });
    expect(findNode(node, "layer.git.commit.cancel")?.p?.actions).toEqual({
      click: "git-cancel-commit",
    });
  });

  test("shows clean tree, non-repo and diff notes", () => {
    const clean = buildGitOverlay(makeState({ files: [], selectedIndex: 0, diff: null }));
    expect(findNode(clean, "layer.git.clean")).toBeDefined();

    const notRepo = buildGitOverlay(
      makeState({ isRepo: false, repoRoot: undefined, files: [], diff: null }),
    );
    const notRepoNode = findNode(notRepo, "layer.git.not-repo");
    expect(notRepoNode).toBeDefined();
    expect(JSON.stringify(notRepoNode)).toContain("Not a Git repository");

    const note = buildGitOverlay(
      makeState({
        selectedIndex: 2,
        diff: {
          path: "notes.txt",
          area: "untracked",
          additions: 0,
          deletions: 0,
          note: "Binary file — diff not available",
        },
      }),
    );
    const noteNode = findNode(note, "layer.git.diff.note");
    expect(JSON.stringify(noteNode)).toContain("Binary file");
    expect(findNode(note, "layer.git.diff")).toBeUndefined();
  });

  test("layer region routes the git overlay through buildLayerRegion", () => {
    const layer = buildLayerRegion({
      overlay: { type: "git", state: makeState() },
      completion: null,
      permission: null,
    });
    expect(layer.c?.[0]?.id).toBe("layer.git");
  });
});
