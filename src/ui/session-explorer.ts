/**
 * View builders for the Session Explorer picker (`/tree`): session items,
 * tree rows with depth/branch badge, and the side preview pane.
 */
import type {
  SessionSummary,
  SessionTreeRelation,
  SessionTreeRow,
} from "../session-store.ts";
import type { TspNode } from "../tsp/types.ts";
import type { PickerItemData } from "./overlays.ts";

export const SESSION_TIME_RANGES = ["all", "7d", "30d"] as const;
export type SessionTimeRange = (typeof SESSION_TIME_RANGES)[number];

export function sinceMsForSessionRange(range: SessionTimeRange, now: number): number | undefined {
  if (range === "7d") return now - 7 * 24 * 60 * 60 * 1000;
  if (range === "30d") return now - 30 * 24 * 60 * 60 * 1000;
  return undefined;
}

export function sessionRangeLabel(range: SessionTimeRange): string {
  return range === "all" ? "all time" : range === "7d" ? "last 7 days" : "last 30 days";
}

export function formatSessionAge(ageMs: number): string {
  const seconds = Math.max(0, Math.round(ageMs / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo ago`;
  return `${Math.floor(months / 12)}y ago`;
}

export function formatSessionTimestamp(ms: number): string {
  if (!ms) return "unknown";
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

const RELATION_BADGE: Record<SessionTreeRelation, { text: string; tone: string }> = {
  current: { text: "current", tone: "accent" },
  ancestor: { text: "parent", tone: "info" },
  descendant: { text: "fork", tone: "success" },
  fork: { text: "branch", tone: "muted" },
};

export function buildSessionExplorerItem(args: {
  summary: SessionSummary;
  currentSessionId?: string | null;
  showWorkspace: boolean;
  now: number;
  depth?: number;
  relation?: SessionTreeRelation;
  isTree?: boolean;
}): PickerItemData {
  const { summary, currentSessionId, showWorkspace, now, depth, relation } = args;
  const isCurrent = Boolean(currentSessionId && summary.id === currentSessionId);
  const title = summary.title.trim() || summary.preview.trim() || "(untitled session)";
  const workspace = summary.workspaces[0];
  const detail = summary.snippet
    ? summary.snippet
    : showWorkspace
      ? (workspace ?? summary.id)
      : (summary.preview.trim() && summary.preview.trim() !== title ? summary.preview.trim() : (workspace ?? summary.id));

  const badges: NonNullable<PickerItemData["badges"]> = [];
  if (args.isTree && relation) {
    badges.push(RELATION_BADGE[relation]);
  } else if (isCurrent) {
    badges.push({ text: "current", tone: "accent" });
  }
  if (summary.pinned) badges.push({ text: "pinned", tone: "muted" });
  if (summary.agentName) badges.push({ text: summary.agentName, tone: "muted" });
  if (!args.isTree && summary.stepCount > 0) {
    badges.push({ text: `${summary.stepCount} steps`, tone: "muted" });
  }

  return {
    id: summary.id,
    label: title,
    detail,
    icon: "session",
    badges,
    facts: { when: Math.max(0, now - summary.lastModifiedAt) },
    title: [
      summary.id,
      workspace ?? "no workspace",
      `${summary.stepCount} steps · ${formatSessionTimestamp(summary.lastModifiedAt)}`,
    ].join("\n"),
    ...(depth !== undefined ? { depth } : {}),
  };
}

export function buildSessionExplorerItems(args: {
  summaries: SessionSummary[];
  currentSessionId?: string | null;
  showWorkspace: boolean;
  now: number;
}): PickerItemData[] {
  return args.summaries.map((summary) =>
    buildSessionExplorerItem({
      summary,
      currentSessionId: args.currentSessionId,
      showWorkspace: args.showWorkspace,
      now: args.now,
    }),
  );
}

export function buildSessionTreeItems(args: {
  rows: SessionTreeRow[];
  currentSessionId?: string | null;
  now: number;
}): PickerItemData[] {
  return args.rows.map((row) =>
    buildSessionExplorerItem({
      summary: row.summary,
      currentSessionId: args.currentSessionId,
      showWorkspace: row.depth === 0,
      now: args.now,
      depth: row.depth,
      relation: row.relation,
      isTree: true,
    }),
  );
}

export function buildSessionPreviewNodes(args: {
  summary: SessionSummary;
  currentSessionId?: string | null;
  depth?: number;
  relation?: SessionTreeRelation;
  now: number;
  resumed?: boolean;
}): TspNode[] {
  const { summary, currentSessionId, depth, relation, now } = args;
  const workspace = summary.workspaces.join("\n") || "—";
  const kvItems: Array<{ k: string; v: string }> = [
    { k: "Session", v: summary.id },
    { k: "Title", v: summary.title.trim() || "(untitled)" },
    { k: "Workspace", v: workspace },
    { k: "Modified", v: `${formatSessionTimestamp(summary.lastModifiedAt)} · ${formatSessionAge(Math.max(0, now - summary.lastModifiedAt))}` },
    { k: "Steps", v: String(summary.stepCount) },
    ...(summary.status ? [{ k: "Status", v: summary.status.replace(/^CASCADE_RUN_STATUS_/, "") }] : []),
    ...(summary.agentName ? [{ k: "Agent", v: summary.agentName }] : []),
    ...(summary.parentId ? [{ k: "Parent", v: summary.parentId }] : []),
    ...(depth !== undefined ? [{ k: "Tree depth", v: String(depth) }] : []),
    ...(relation ? [{ k: "Relation", v: relation }] : []),
    ...(currentSessionId === summary.id ? [{ k: "Active", v: "yes — current session" }] : []),
    ...(summary.pinned ? [{ k: "Pinned", v: "yes" }] : []),
  ];

  const nodes: TspNode[] = [
    { id: "layer.explorer.pv.kv", k: "kv", p: { key: "explorer-kv", items: kvItems } },
  ];

  if (summary.snippet) {
    nodes.push({
      id: "layer.explorer.pv.snippet",
      k: "md",
      p: {
        key: "explorer-snippet",
        text: `**Search match**\n\n${summary.snippet}`,
      },
    });
  }

  const preview = summary.preview.trim();
  const title = summary.title.trim();
  if (preview && preview !== title && preview !== summary.snippet) {
    nodes.push({
      id: "layer.explorer.pv.preview",
      k: "md",
      p: {
        key: "explorer-preview",
        text: `**Preview**\n\n${preview.length > 1200 ? `${preview.slice(0, 1200)}…` : preview}`,
      },
    });
  }

  nodes.push({
    id: "layer.explorer.pv.hint",
    k: "text",
    p: {
      key: "explorer-hint",
      spans: [{ t: "Enter: resume session · Alt+T: time filter · Esc: close", s: "dim" }],
    },
  });
  return nodes;
}

export function buildExplorerSearchHint(query: string, resultCount: number): string {
  const q = query.trim();
  if (!q) return `${resultCount} session${resultCount === 1 ? "" : "s"}`;
  return `${resultCount} match${resultCount === 1 ? "" : "es"} for “${q.length > 24 ? `${q.slice(0, 24)}…` : q}”`;
}
