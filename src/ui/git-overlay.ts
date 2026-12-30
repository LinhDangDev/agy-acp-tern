/**
 * `/git` full-screen overlay: OMP-style git view with a changed-files sidebar,
 * recent commits, diff pane, hunk/line staging, discard confirmation and a
 * commit box.
 */
import { getFileIconName } from "../editor/files.ts";
import {
  canPartiallyStage,
  type GitCommitEntry,
  type GitDiffData,
  type GitFileArea,
  type GitFileEntry,
  type GitFileKind,
} from "../git.ts";
import type { TspNode } from "../tsp/types.ts";

export interface GitDiscardPending {
  kind: "file" | "hunk" | "lines";
  key: string;
  at: number;
  label: string;
}

export interface GitOverlayState {
  cwd: string;
  isRepo: boolean;
  repoRoot?: string;
  branch: string;
  files: GitFileEntry[];
  commits: GitCommitEntry[];
  selectedIndex: number;
  selectedCommitIndex: number | null;
  activeHunkIndex: number;
  selectedLineIndexes: number[];
  lineAnchor: number | null;
  lineCursor: number | null;
  pendingDiscard: GitDiscardPending | null;
  diff: GitDiffData | null;
  loading: boolean;
  error?: string;
  status?: { tone: "success" | "warning" | "error" | "info"; text: string };
  commitEditing: boolean;
  commitMessage: string;
  commitCursor: number;
  viewMode: "split" | "unified";
}

export function createGitOverlayState(cwd: string): GitOverlayState {
  return {
    cwd,
    isRepo: false,
    branch: "",
    files: [],
    commits: [],
    selectedIndex: 0,
    selectedCommitIndex: null,
    activeHunkIndex: 0,
    selectedLineIndexes: [],
    lineAnchor: null,
    lineCursor: null,
    pendingDiscard: null,
    diff: null,
    loading: true,
    commitEditing: false,
    commitMessage: "",
    commitCursor: 0,
    viewMode: "split",
  };
}

export function gitItemNodeId(index: number): string {
  return `layer.git.file.${index}`;
}

export function parseGitItemIndex(itemId: string): number | null {
  const match = /^layer\.git\.file\.(\d+)$/.exec(itemId);
  if (!match?.[1]) return null;
  const index = Number.parseInt(match[1], 10);
  return Number.isFinite(index) ? index : null;
}

export function gitLogNodeId(index: number): string {
  return `layer.git.log.${index}`;
}

export function parseGitLogIndex(itemId: string): number | null {
  const match = /^layer\.git\.log\.(\d+)$/.exec(itemId);
  if (!match?.[1]) return null;
  const index = Number.parseInt(match[1], 10);
  return Number.isFinite(index) ? index : null;
}

const AREA_BADGE: Record<GitFileArea, { text: string; tone: string }> = {
  staged: { text: "Staged", tone: "success" },
  unstaged: { text: "Unstaged", tone: "warning" },
  untracked: { text: "Untracked", tone: "info" },
};

const KIND_LABEL: Record<GitFileKind, string> = {
  modified: "M",
  added: "A",
  deleted: "D",
  renamed: "R",
  copied: "C",
  untracked: "?",
  conflicted: "!",
};

function splitRepoPath(path: string): { dir: string; name: string } {
  const slash = path.lastIndexOf("/");
  if (slash === -1) return { dir: "", name: path };
  return { dir: path.slice(0, slash + 1), name: path.slice(slash + 1) };
}

function itemTone(file: GitFileEntry): string | undefined {
  if (file.kind === "conflicted") return "error";
  if (file.area === "staged") return "success";
  if (file.area === "untracked") return "info";
  return "warning";
}

function itemValue(file: GitFileEntry): string {
  const letter = file.kind === "conflicted" ? "!" : KIND_LABEL[file.kind];
  const parts = [letter];
  if (file.additions !== undefined || file.deletions !== undefined) {
    const add = file.additions ?? 0;
    const del = file.deletions ?? 0;
    if (add > 0 || del > 0) parts.push(`+${add} −${del}`);
  }
  return parts.join(" ");
}

function buildFileRow(file: GitFileEntry, index: number): TspNode {
  const { dir, name } = splitRepoPath(file.path);
  return {
    id: gitItemNodeId(index),
    k: "item",
    p: {
      key: `git-file-${index}`,
      label: name,
      detail: dir || undefined,
      value: itemValue(file),
      icon: getFileIconName(file.path),
      tone: itemTone(file),
      title: file.origPath ? `${file.origPath} → ${file.path}` : file.path,
    },
  };
}

function buildCommitRow(commit: GitCommitEntry, index: number): TspNode {
  const label = `${commit.shortHash} ${commit.subject}`;
  return {
    id: gitLogNodeId(index),
    k: "item",
    p: {
      key: `git-log-${index}`,
      label,
      detail: commit.author || undefined,
      value: commit.relativeDate || commit.date || undefined,
      icon: "history",
      mono: true,
      title: `${commit.hash}\n${commit.subject}\n${commit.author} · ${commit.date}`,
    },
  };
}

function buildGroup(
  state: GitOverlayState,
  area: "staged" | "changes",
  headerLabel: string,
  indices: number[],
): TspNode[] {
  if (indices.length === 0) return [];
  const fileFocused = state.selectedCommitIndex === null;
  const selectedInGroup = fileFocused && indices.includes(state.selectedIndex);
  const nodes: TspNode[] = [
    {
      id: `layer.git.group.${area}`,
      k: "row",
      p: { key: `group-${area}`, align: "center", gap: "sm" },
      c: [
        {
          id: `layer.git.group.${area}.label`,
          k: "text",
          p: {
            key: "label",
            spans: [
              { t: headerLabel, s: "strong" },
              { t: `  ${indices.length}`, s: "muted" },
            ],
          },
        },
      ],
    },
  ];
  nodes.push({
    id: `layer.git.list.${area}`,
    k: "list",
    p: {
      key: `list-${area}`,
      ...(selectedInGroup ? { selected: gitItemNodeId(state.selectedIndex) } : {}),
      max: { lines: 10 },
    },
    c: indices
      .map((idx) => {
        const file = state.files[idx];
        return file ? buildFileRow(file, idx) : null;
      })
      .filter((n): n is TspNode => Boolean(n)),
  });
  return nodes;
}

function buildCommitsGroup(state: GitOverlayState): TspNode[] {
  if (state.commits.length === 0) return [];
  const selected = state.selectedCommitIndex;
  const nodes: TspNode[] = [
    {
      id: "layer.git.group.commits",
      k: "row",
      p: { key: "group-commits", align: "center", gap: "sm" },
      c: [
        {
          id: "layer.git.group.commits.label",
          k: "text",
          p: {
            key: "label",
            spans: [
              { t: "Recent commits", s: "strong" },
              { t: `  ${state.commits.length}`, s: "muted" },
            ],
          },
        },
      ],
    },
    {
      id: "layer.git.list.commits",
      k: "list",
      p: {
        key: "list-commits",
        ...(selected !== null ? { selected: gitLogNodeId(selected) } : {}),
        max: { lines: 6 },
      },
      c: state.commits.map((commit, index) => buildCommitRow(commit, index)),
    },
  ];
  return nodes;
}

function buildDiffNode(diff: GitDiffData, viewMode: "split" | "unified"): TspNode {
  if (diff.note) {
    return {
      id: "layer.git.diff.note",
      k: "row",
      p: { key: "diff-note", align: "center", gap: "sm" },
      c: [
        {
          id: "layer.git.diff.note.icon",
          k: "icon",
          p: { key: "icon", name: "circle-dot", tone: "muted" },
        },
        {
          id: "layer.git.diff.note.text",
          k: "text",
          p: { key: "text", spans: [{ t: diff.note, s: "muted" }] },
        },
      ],
    };
  }
  if (diff.hunks) {
    return {
      id: "layer.git.diff",
      k: "diff",
      p: {
        key: "diff",
        hunks: diff.hunks,
        path: diff.path,
        mode: viewMode,
        wrap: true,
      },
    };
  }
  if (diff.text) {
    return {
      id: "layer.git.diff",
      k: "diff",
      p: {
        key: "diff",
        text: diff.text,
        ...(diff.path ? { path: diff.path } : {}),
        mode: viewMode,
        wrap: true,
        ...(diff.area === "commit" ? {} : { actions: { line: "git-line" } }),
      },
    };
  }
  return {
    id: "layer.git.diff.loading",
    k: "text",
    p: { key: "diff-loading", spans: [{ t: "Loading diff…", s: "muted" }] },
  };
}

function buildStatSpans(additions: number, deletions: number) {
  if (additions <= 0 && deletions <= 0) return null;
  return [
    { t: `+${additions}`, s: "success" },
    { t: " " },
    { t: `−${deletions}`, s: "error" },
  ];
}

function buildHunkBar(state: GitOverlayState, file: GitFileEntry): TspNode | null {
  if (!canPartiallyStage(file, state.diff)) return null;
  const parsed = state.diff?.parsed;
  if (!parsed || parsed.hunks.length === 0 || parsed.binary) return null;
  if (file.area !== "staged" && file.area !== "unstaged") return null;

  const hunkIndex = Math.max(0, Math.min(state.activeHunkIndex, parsed.hunks.length - 1));
  const hunk = parsed.hunks[hunkIndex];
  if (!hunk) return null;
  const selectedIndexes = new Set(state.selectedLineIndexes);
  const selectedLines = hunk.lines.filter((_, idx) => selectedIndexes.has(idx));
  const selAdded = selectedLines.filter((l) => l.kind === "+").length;
  const selRemoved = selectedLines.filter((l) => l.kind === "-").length;
  const hasLineSelection = selectedLines.length > 0;

  const children: TspNode[] = [
    {
      id: "layer.git.hunk.pos",
      k: "badge",
      p: {
        key: "hunk-pos",
        text: `Hunk ${hunkIndex + 1}/${parsed.hunks.length}`,
        tone: "accent",
      },
    },
  ];
  if (hasLineSelection) {
    children.push({
      id: "layer.git.hunk.selection",
      k: "text",
      p: {
        key: "selection",
        spans: [
          {
            t: `Selected ${selectedLines.length} line${selectedLines.length === 1 ? "" : "s"} (+${selAdded} −${selRemoved})`,
            s: "strong",
          },
        ],
      },
    });
  } else {
    children.push({
      id: "layer.git.hunk.hint",
      k: "text",
      p: {
        key: "hunk-hint",
        spans: [{ t: "Alt+↑↓ hunk · Shift+↑↓ lines", s: "dim" }],
      },
    });
  }
  children.push({ id: "layer.git.hunk.fill", k: "spacer", p: { key: "fill", grow: 1 } });

  if (file.area === "staged") {
    children.push({
      id: "layer.git.hunk.unstage",
      k: "button",
      p: {
        key: "unstage-partial",
        text: hasLineSelection ? "Unstage lines" : "Unstage hunk",
        size: "sm",
        variant: "quiet",
        keys: ["u"],
        actions: { click: "git-unstage-partial" },
      },
    });
  } else {
    children.push({
      id: "layer.git.hunk.stage",
      k: "button",
      p: {
        key: "stage-partial",
        text: hasLineSelection ? "Stage lines" : "Stage hunk",
        size: "sm",
        variant: "primary",
        keys: ["s"],
        actions: { click: "git-stage-partial" },
      },
    });
    children.push({
      id: "layer.git.hunk.discard",
      k: "button",
      p: {
        key: "discard-partial",
        text: hasLineSelection ? "Discard lines" : "Discard hunk",
        size: "sm",
        variant: "danger",
        keys: ["x"],
        actions: { click: "git-discard-partial" },
      },
    });
  }

  return {
    id: "layer.git.hunk.bar",
    k: "row",
    p: { key: "hunk-bar", align: "center", gap: "sm", role: "omp.hud" },
    c: children,
  };
}

export function buildGitOverlay(state: GitOverlayState): TspNode {
  const body: TspNode[] = [];
  const stagedCount = state.files.filter((f) => f.area === "staged").length;
  const stagedIndices: number[] = [];
  const changeIndices: number[] = [];
  state.files.forEach((file, index) => {
    if (file.area === "staged") stagedIndices.push(index);
    else changeIndices.push(index);
  });
  const selectedCommit =
    state.selectedCommitIndex !== null
      ? state.commits[state.selectedCommitIndex]
      : undefined;
  const selectedFile =
    state.selectedCommitIndex === null ? state.files[state.selectedIndex] : undefined;

  // Status / error banner
  if (state.status) {
    const icon =
      state.status.tone === "error"
        ? "error"
        : state.status.tone === "success"
          ? "success"
          : state.status.tone === "warning"
            ? "warning"
            : "circle-dot";
    body.push({
      id: "layer.git.status",
      k: "row",
      p: { key: "status", align: "center", gap: "sm", role: "omp.hud" },
      c: [
        { id: "layer.git.status.icon", k: "icon", p: { key: "icon", name: icon, tone: state.status.tone } },
        {
          id: "layer.git.status.text",
          k: "text",
          p: { key: "text", spans: [{ t: state.status.text, s: state.status.tone === "error" ? "error" : "strong" }] },
        },
      ],
    });
  }

  if (state.error) {
    body.push({
      id: "layer.git.error",
      k: "row",
      p: { key: "error", align: "center", gap: "sm", role: "omp.hud" },
      c: [
        { id: "layer.git.error.icon", k: "icon", p: { key: "icon", name: "error", tone: "error" } },
        {
          id: "layer.git.error.text",
          k: "text",
          p: { key: "text", spans: [{ t: state.error, s: "error" }] },
        },
      ],
    });
  }

  if (!state.isRepo) {
    if (!state.loading) {
      body.push({
        id: "layer.git.not-repo",
        k: "col",
        p: { key: "not-repo", align: "center", gap: "sm", grow: 1 },
        c: [
          { id: "layer.git.not-repo.icon", k: "icon", p: { key: "icon", name: "git", tone: "muted" } },
          {
            id: "layer.git.not-repo.title",
            k: "text",
            p: { key: "title", spans: [{ t: "Not a Git repository", s: "strong" }] },
          },
          {
            id: "layer.git.not-repo.detail",
            k: "text",
            p: { key: "detail", spans: [{ t: state.cwd, s: "dim" }] },
          },
        ],
      });
    } else {
      body.push({
        id: "layer.git.loading",
        k: "text",
        p: { key: "loading", spans: [{ t: "Reading repository…", s: "muted" }] },
      });
    }
  } else {
    if (state.files.length === 0 && selectedCommit === undefined) {
      body.push({
        id: "layer.git.clean",
        k: "col",
        p: { key: "clean", align: "center", gap: "sm" },
        c: [
          { id: "layer.git.clean.icon", k: "icon", p: { key: "icon", name: "success", tone: "success" } },
          {
            id: "layer.git.clean.title",
            k: "text",
            p: { key: "title", spans: [{ t: "Working tree clean", s: "strong" }] },
          },
          {
            id: "layer.git.clean.note",
            k: "text",
            p: { key: "note", spans: [{ t: "No staged, unstaged or untracked changes.", s: "muted" }] },
          },
        ],
      });
    }

    if (state.files.length > 0 || state.commits.length > 0) {
      // Sidebar + diff pane
      const sidebarChildren: TspNode[] = [];
      sidebarChildren.push(...buildGroup(state, "staged", "Staged Changes", stagedIndices));
      sidebarChildren.push(...buildGroup(state, "changes", "Changes", changeIndices));
      sidebarChildren.push(...buildCommitsGroup(state));

      const sidebar: TspNode = {
        id: "layer.git.sidebar",
        k: "col",
        p: { key: "sidebar", basis: 0.32, grow: 0, gap: "sm" },
        c: sidebarChildren,
      };

      const paneChildren: TspNode[] = [];
      if (selectedCommit) {
        paneChildren.push({
          id: "layer.git.commit.head",
          k: "row",
          p: { key: "commit-head", align: "center", gap: "sm" },
          c: [
            {
              id: "layer.git.commit.path",
              k: "text",
              p: {
                key: "commit-path",
                spans: [
                  { t: `${selectedCommit.shortHash}  `, s: "dim" },
                  { t: selectedCommit.subject, s: "strong" },
                ],
                title: `${selectedCommit.hash}\n${selectedCommit.author} · ${selectedCommit.date}`,
              },
            },
            { id: "layer.git.commit.badge", k: "badge", p: { key: "badge", text: "Commit", tone: "accent" } },
            ...(state.diff
              ? (() => {
                  const spans = buildStatSpans(state.diff.additions, state.diff.deletions);
                  return spans
                    ? [{ id: "layer.git.commit.stat", k: "text", p: { key: "stat", spans } }]
                    : [];
                })()
              : []),
            { id: "layer.git.commit.fill", k: "spacer", p: { key: "fill", grow: 1 } },
            {
              id: "layer.git.commit.view",
              k: "badge",
              p: { key: "view", text: state.viewMode === "split" ? "Split" : "Unified", tone: "muted" },
            },
          ],
        });
        if (state.diff) {
          paneChildren.push(buildDiffNode(state.diff, state.viewMode));
        } else {
          paneChildren.push({
            id: "layer.git.diff.loading",
            k: "text",
            p: { key: "diff-loading", spans: [{ t: "Loading diff…", s: "muted" }] },
          });
        }
      } else if (selectedFile) {
        const { dir, name } = splitRepoPath(selectedFile.path);
        const badge = selectedFile.kind === "conflicted"
          ? { text: "Conflict", tone: "error" }
          : AREA_BADGE[selectedFile.area];
        const headerChildren: TspNode[] = [
          {
            id: "layer.git.file.path",
            k: "text",
            p: {
              key: "path",
              spans: [{ t: dir, s: "dim" }, { t: name, s: "strong" }],
              title: selectedFile.origPath ? `${selectedFile.origPath} → ${selectedFile.path}` : selectedFile.path,
            },
          },
          { id: "layer.git.file.badge", k: "badge", p: { key: "badge", text: badge.text, tone: badge.tone } },
        ];
        if (selectedFile.kind !== "modified" && selectedFile.kind !== "untracked") {
          headerChildren.push({
            id: "layer.git.file.kind",
            k: "badge",
            p: { key: "kind", text: selectedFile.kind },
          });
        }
        if (state.diff) {
          const spans = buildStatSpans(state.diff.additions, state.diff.deletions);
          if (spans) {
            headerChildren.push({
              id: "layer.git.file.stat",
              k: "text",
              p: { key: "stat", spans },
            });
          }
        }
        headerChildren.push(
          { id: "layer.git.file.fill", k: "spacer", p: { key: "fill", grow: 1 } },
          {
            id: "layer.git.file.view",
            k: "badge",
            p: { key: "view", text: state.viewMode === "split" ? "Split" : "Unified", tone: "muted" },
          },
        );
        paneChildren.push({
          id: "layer.git.file.head",
          k: "row",
          p: { key: "file-head", align: "center", gap: "sm" },
          c: headerChildren,
        });

        const hunkBar = buildHunkBar(state, selectedFile);
        if (hunkBar) paneChildren.push(hunkBar);

        if (state.diff) {
          paneChildren.push(buildDiffNode(state.diff, state.viewMode));
        } else {
          paneChildren.push({
            id: "layer.git.diff.loading",
            k: "text",
            p: { key: "diff-loading", spans: [{ t: "Loading diff…", s: "muted" }] },
          });
        }
      } else {
        paneChildren.push({
          id: "layer.git.pane.empty",
          k: "text",
          p: {
            key: "pane-empty",
            spans: [{ t: "Select a file or commit to view its diff", s: "muted" }],
          },
        });
      }

      const pane: TspNode = {
        id: "layer.git.pane",
        k: "col",
        p: { key: "pane", basis: 0, grow: 1, gap: "sm" },
        c: paneChildren,
      };

      body.push({
        id: "layer.git.main",
        k: "row",
        p: { key: "main", gap: "md", align: "stretch" },
        c: [sidebar, pane],
      });

      // Commit box
      const commitRowChildren: TspNode[] = [
        {
          id: "layer.git.commit.label",
          k: "text",
          p: { key: "label", spans: [{ t: "Commit message", s: "strong" }] },
        },
        {
          id: "layer.git.commit.staged",
          k: "badge",
          p: {
            key: "staged",
            text: `${stagedCount} staged`,
            tone: stagedCount > 0 ? "success" : "muted",
          },
        },
        { id: "layer.git.commit.fill", k: "spacer", p: { key: "fill", grow: 1 } },
        {
          id: "layer.git.commit.write",
          k: "button",
          p: {
            key: "write",
            text: state.commitEditing ? "Commit" : "Write message",
            variant: state.commitEditing ? "primary" : "default",
            keys: state.commitEditing ? ["enter"] : ["c"],
            actions: { click: state.commitEditing ? "git-commit" : "git-start-commit" },
          },
        },
      ];
      if (state.commitEditing) {
        commitRowChildren.push({
          id: "layer.git.commit.cancel",
          k: "button",
          p: {
            key: "cancel",
            text: "Cancel",
            variant: "quiet",
            keys: ["esc"],
            actions: { click: "git-cancel-commit" },
          },
        });
      }

      body.push({
        id: "layer.git.commit",
        k: "card",
        p: {
          key: "commit",
          ...(state.commitEditing ? { selected: true } : {}),
        },
        c: [
          {
            id: "layer.git.commit.row",
            k: "row",
            p: { key: "row", align: "center", gap: "sm" },
            c: commitRowChildren,
          },
          {
            id: "layer.git.commit.input",
            k: "input",
            p: {
              key: "commit-input",
              text: state.commitMessage,
              cursor: state.commitCursor,
              placeholder: state.commitEditing
                ? "Type a commit message — Enter commits, Esc cancels"
                : "Press c to write a commit message",
              readonly: !state.commitEditing,
            },
          },
        ],
      });
    }
  }

  const changeCount = state.files.filter((f) => f.area !== "staged").length;
  const headClose: TspNode = {
    id: "layer.git.close",
    k: "button",
    p: {
      key: "close-head",
      text: "Close",
      variant: "quiet",
      size: "sm",
      actions: { click: "git-close" },
    },
  };
  const foot: TspNode = {
    id: "layer.git.foot",
    k: "row",
    p: { key: "foot", align: "center", gap: "sm" },
    c: [
      {
        id: "layer.git.foot.stage-all",
        k: "button",
        p: {
          key: "stage-all",
          text: "Stage all",
          size: "sm",
          icon: "plus",
          keys: ["a"],
          disabled: changeCount === 0 ? "No unstaged changes" : false,
          actions: { click: "git-stage-all" },
        },
      },
      {
        id: "layer.git.foot.unstage-all",
        k: "button",
        p: {
          key: "unstage-all",
          text: "Unstage all",
          size: "sm",
          variant: "quiet",
          keys: ["shift", "a"],
          disabled: stagedCount === 0 ? "No staged changes" : false,
          actions: { click: "git-unstage-all" },
        },
      },
      {
        id: "layer.git.foot.view",
        k: "button",
        p: {
          key: "view",
          text: state.viewMode === "split" ? "Split view" : "Unified view",
          size: "sm",
          variant: "quiet",
          keys: ["v"],
          actions: { click: "git-view-toggle" },
        },
      },
      {
        id: "layer.git.foot.refresh",
        k: "button",
        p: {
          key: "refresh",
          text: "Refresh",
          size: "sm",
          variant: "quiet",
          keys: ["r"],
          actions: { click: "git-refresh" },
        },
      },
      { id: "layer.git.foot.fill", k: "spacer", p: { key: "fill", grow: 1 } },
      {
        id: "layer.git.foot.hint",
        k: "text",
        p: {
          key: "hint",
          spans: [
            {
              t: "Space file · s/u hunk · x discard · Alt+↑↓ hunk · Shift+↑↓ lines · c commit · Esc close",
              s: "dim",
            },
          ],
        },
      },
    ],
  };

  const headSpans = [
    { s: "strong", t: "Git" },
    { t: `  ·  ${state.branch || "HEAD"}` },
  ];

  return {
    id: "layer.git",
    k: "overlay",
    p: {
      key: "git",
      size: "full",
      modal: true,
      head: headSpans,
      meta: state.repoRoot ?? state.cwd,
      end: "layer.git.close",
      foot: "layer.git.foot",
      actions: { outside: "git-close" },
    },
    c: [...body, headClose, foot],
  };
}
