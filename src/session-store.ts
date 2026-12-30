/**
 * Session Explorer data access: read-only queries over Antigravity's local
 * conversation store (`conversation_summaries.db` + its FTS index +
 * `conversation_parents`). Nothing here writes to the database or touches the
 * network.
 */
import { Database } from "bun:sqlite";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export interface SessionSummary {
  id: string;
  title: string;
  preview: string;
  stepCount: number;
  lastModifiedAt: number;
  workspaceUris: string[];
  workspaces: string[];
  status: string;
  parentId: string;
  depth: number;
  agentName: string;
  pinned: boolean;
  snippet?: string;
  score?: number;
}

export type SessionTreeRelation = "ancestor" | "current" | "descendant" | "fork";

export interface SessionTreeRow {
  summary: SessionSummary;
  depth: number;
  isCurrent: boolean;
  relation: SessionTreeRelation;
}

export interface SessionQueryOptions {
  /** Override the Antigravity CLI data dir (tests use a temp fixture). */
  root?: string;
  /** Restrict to sessions whose workspace matches this path (folder scope). */
  cwd?: string;
  /** Full-text query over the local FTS index (title, workspace, bodies). */
  query?: string;
  /** Only sessions modified at/after this epoch ms. */
  sinceMs?: number;
  limit?: number;
  /** Skip FTS even when a query is present (LIKE fallback; tests). */
  disableFts?: boolean;
}

interface RawSummaryRow {
  id: string;
  title: string | null;
  preview: string | null;
  stepCount: number | bigint | null;
  lastModified: string | null;
  workspaceUris: string | null;
  status: string | null;
  parentId: string | null;
  depth: number | bigint | null;
  agentName: string | null;
  pinned: number | bigint | null;
  snippet?: string | null;
  score?: number | null;
}

export function parseSessionTimestamp(raw: string | null | undefined): number {
  if (!raw) return 0;
  const text = raw.trim();
  if (!text) return 0;
  const iso = text.replace(" ", "T");
  const parsed = Date.parse(iso);
  if (Number.isFinite(parsed)) return parsed;
  const fallback = Date.parse(text);
  return Number.isFinite(fallback) ? fallback : 0;
}

/** Turn a `file:///D:/path` URI (or plain path) into a display path. */
export function workspaceFromUri(entry: string): string {
  let value = entry.trim();
  if (!value) return "";
  if (value.startsWith("file://")) {
    value = value.slice("file://".length);
    try {
      value = decodeURIComponent(value);
    } catch {
      // keep raw
    }
  }
  value = value.replace(/\\/g, "/");
  if (/^\/[A-Za-z]:\//.test(value)) value = value.slice(1);
  return value.replace(/\/+$/, "");
}

export function parseWorkspaceUris(raw: string | null | undefined): string[] {
  if (!raw) return [];
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  const paths: string[] = [];
  for (const item of list) {
    if (typeof item !== "string") continue;
    const path = workspaceFromUri(item);
    if (path) paths.push(path);
  }
  return paths;
}

export function normalizeFsPath(path: string): string {
  const cleaned = path.trim().replace(/\\/g, "/").replace(/\/+$/, "");
  return cleaned.toLowerCase();
}

function workspaceMatches(cwd: string, workspaces: string[]): boolean {
  const target = normalizeFsPath(cwd);
  if (!target) return true;
  return workspaces.some((ws) => normalizeFsPath(ws) === target);
}

function clipSnippet(raw: string | null | undefined, max = 220): string | undefined {
  if (!raw) return undefined;
  const clean = raw
    .replace(/\[\[|\]\]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (!clean) return undefined;
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

function toSummary(row: RawSummaryRow): SessionSummary {
  const workspaces = parseWorkspaceUris(row.workspaceUris);
  let workspaceUris: string[] = [];
  if (row.workspaceUris) {
    try {
      const parsed = JSON.parse(row.workspaceUris);
      if (Array.isArray(parsed)) workspaceUris = parsed.filter((v): v is string => typeof v === "string");
    } catch {
      workspaceUris = [];
    }
  }
  const snippet = clipSnippet(row.snippet);
  return {
    id: String(row.id ?? ""),
    title: row.title ?? "",
    preview: row.preview ?? "",
    stepCount: Number(row.stepCount ?? 0),
    lastModifiedAt: parseSessionTimestamp(row.lastModified),
    workspaceUris,
    workspaces,
    status: row.status ?? "",
    parentId: row.parentId ?? "",
    depth: Number(row.depth ?? 0),
    agentName: row.agentName ?? "",
    pinned: Boolean(Number(row.pinned ?? 0)),
    ...(snippet ? { snippet } : {}),
    ...(typeof row.score === "number" ? { score: row.score } : {}),
  };
}

const SUMMARY_COLUMNS = `
  conversation_id as id,
  title as title,
  preview as preview,
  step_count as stepCount,
  last_modified_time as lastModified,
  workspace_uris as workspaceUris,
  status as status,
  parent_conversation_id as parentId,
  nesting_depth as depth,
  agent_name as agentName,
  pinned as pinned
`;

const FTS_QUERY = `
  select
    s.conversation_id as id,
    s.title as title,
    s.preview as preview,
    s.step_count as stepCount,
    s.last_modified_time as lastModified,
    s.workspace_uris as workspaceUris,
    s.status as status,
    s.parent_conversation_id as parentId,
    s.nesting_depth as depth,
    s.agent_name as agentName,
    s.pinned as pinned,
    snippet(conversations_fts, 13, '[[', ']]', '…', 16) as userSnippet,
    snippet(conversations_fts, 14, '[[', ']]', '…', 16) as agentSnippet,
    bm25(conversations_fts) as score
  from conversations_fts
  join conversation_summaries s on s.conversation_id = conversations_fts.conversation_id
  where conversations_fts match ?
  order by score
  limit 200
`;

function sessionDbPath(root?: string): string {
  const dir = root ?? join(homedir(), ".gemini", "antigravity-cli");
  return join(dir, "conversation_summaries.db");
}

function openStore(root?: string): Database | null {
  const path = sessionDbPath(root);
  if (!existsSync(path)) return null;
  try {
    return new Database(path, { readonly: true });
  } catch {
    return null;
  }
}

function hasFts(db: Database): boolean {
  try {
    const row = db
      .query("select name from sqlite_master where type = 'table' and name = 'conversations_fts'")
      .get() as { name?: string } | null;
    return Boolean(row?.name);
  } catch {
    return false;
  }
}

function buildFtsQuery(query: string): string {
  const tokens = query
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((token) => `"${token.replace(/"/g, '""')}"`);
  return tokens.join(" ");
}

function applyFilters(
  rows: SessionSummary[],
  options: SessionQueryOptions,
  queryLower: string,
  tokens: string[],
): SessionSummary[] {
  let out = rows;
  if (options.cwd) {
    out = out.filter((row) => workspaceMatches(options.cwd!, row.workspaces));
  }
  if (options.sinceMs && options.sinceMs > 0) {
    out = out.filter((row) => row.lastModifiedAt >= options.sinceMs!);
  }
  if (queryLower && tokens.length > 0 && options.disableFts) {
    out = out.filter((row) => {
      const haystack = `${row.title} ${row.preview} ${row.workspaces.join(" ")} ${row.snippet ?? ""}`.toLowerCase();
      return tokens.every((token) => haystack.includes(token));
    });
  }
  out.sort((a, b) => b.lastModifiedAt - a.lastModifiedAt);
  return out;
}

/**
 * Recent sessions or full-text search results (read-only). Falls back to
 * LIKE-style filtering when the FTS index is unavailable or fails.
 */
export function listSessionSummaries(options: SessionQueryOptions = {}): SessionSummary[] {
  const db = openStore(options.root);
  if (!db) return [];
  try {
    const query = (options.query ?? "").trim();
    const tokens = query.toLowerCase().split(/\s+/).filter(Boolean);
    const limit = Math.max(1, options.limit ?? 60);
    const useFts = Boolean(
      query && tokens.length > 0 && !options.disableFts && hasFts(db),
    );

    if (useFts) {
      try {
        const ftsQuery = buildFtsQuery(query);
        const raw = db.query(FTS_QUERY).all(ftsQuery) as unknown[];
        const rows: SessionSummary[] = [];
        const seenIds = new Set<string>();
        for (const value of raw) {
          const row = value as RawSummaryRow & { userSnippet?: string | null; agentSnippet?: string | null };
          const id = String(row.id ?? "");
          if (!id || seenIds.has(id)) continue;
          seenIds.add(id);
          const clean = (text: string | null | undefined) =>
            (text ?? "").replace(/\[\[|\]\]/g, "").trim();
          const candidates = [clean(row.userSnippet), clean(row.agentSnippet)].filter(Boolean);
          const matching = candidates.find((c) => {
            const lower = c.toLowerCase();
            return tokens.some((token) => lower.includes(token));
          });
          const snippet = matching ?? candidates[0] ?? undefined;
          rows.push(toSummary({ ...row, snippet }));
        }
        const filtered = applyFilters(rows, options, "", tokens);
        return filtered.slice(0, limit);
      } catch {
        // fall through to LIKE scan below
      }
    }

    const raw = db
      .query(
        `select ${SUMMARY_COLUMNS} from conversation_summaries order by last_modified_time desc limit 600`,
      )
      .all() as unknown[];
    const rows: SessionSummary[] = [];
    for (const value of raw) {
      const row = value as RawSummaryRow;
      if (query) {
        const haystack = `${row.title ?? ""} ${row.preview ?? ""} ${row.workspaceUris ?? ""}`.toLowerCase();
        if (!tokens.every((token) => haystack.includes(token))) continue;
      }
      rows.push(toSummary(row));
    }
    const filtered = applyFilters(rows, options, query.toLowerCase(), tokens);
    return filtered.slice(0, limit);
  } catch {
    return [];
  } finally {
    db.close();
  }
}

/**
 * Build the fork/branch tree around `sessionId`. Parent links come from
 * `conversation_parents` (forks), falling back to `parent_conversation_id`
 * (subagents). Read-only.
 */
export function listSessionTree(
  sessionId: string,
  options: { root?: string; limit?: number } = {},
): SessionTreeRow[] {
  if (!sessionId) return [];
  const db = openStore(options.root);
  if (!db) return [];
  try {
    const raw = db
      .query(
        `select ${SUMMARY_COLUMNS} from conversation_summaries order by last_modified_time desc limit 2000`,
      )
      .all() as unknown[];
    const byId = new Map<string, SessionSummary>();
    for (const value of raw) {
      const row = value as RawSummaryRow;
      const summary = toSummary(row);
      if (summary.id) byId.set(summary.id, summary);
    }
    if (!byId.has(sessionId)) return [];

    const parentOf = new Map<string, string>();
    for (const summary of byId.values()) {
      if (summary.parentId) parentOf.set(summary.id, summary.parentId);
    }
    try {
      const edges = db
        .query("select conversation_id, parent_id from conversation_parents")
        .all() as Array<{ conversation_id?: string; parent_id?: string }>;
      for (const edge of edges) {
        if (edge.conversation_id && edge.parent_id) {
          parentOf.set(edge.conversation_id, edge.parent_id);
        }
      }
    } catch {
      // optional table
    }

    // Ancestors of the current session (cycle-safe).
    const ancestorPath: string[] = [sessionId];
    const seenUp = new Set<string>([sessionId]);
    let cursor = sessionId;
    while (true) {
      const parent = parentOf.get(cursor);
      if (!parent || seenUp.has(parent)) break;
      if (!byId.has(parent)) {
        // keep walking conceptually? stop if parent isn't in summaries
        break;
      }
      seenUp.add(parent);
      ancestorPath.push(parent);
      cursor = parent;
    }
    ancestorPath.reverse(); // root → current
    const rootId = ancestorPath[0]!;
    const pathSet = new Set(ancestorPath);

    const childrenOf = new Map<string, string[]>();
    for (const [childId, parentId] of parentOf) {
      if (childId === parentId) continue;
      if (!byId.has(childId) || !byId.has(parentId)) continue;
      const list = childrenOf.get(parentId) ?? [];
      list.push(childId);
      childrenOf.set(parentId, list);
    }
    for (const list of childrenOf.values()) {
      list.sort((a, b) => {
        const aPath = pathSet.has(a) ? 0 : 1;
        const bPath = pathSet.has(b) ? 0 : 1;
        if (aPath !== bPath) return aPath - bPath;
        return (byId.get(b)?.lastModifiedAt ?? 0) - (byId.get(a)?.lastModifiedAt ?? 0);
      });
    }

    const descendantsOfCurrent = new Set<string>();
    const collectDesc = (id: string) => {
      for (const child of childrenOf.get(id) ?? []) {
        if (descendantsOfCurrent.has(child)) continue;
        descendantsOfCurrent.add(child);
        collectDesc(child);
      }
    };
    collectDesc(sessionId);

    const rows: SessionTreeRow[] = [];
    const visited = new Set<string>();
    const limit = Math.max(1, options.limit ?? 120);
    const visit = (id: string, depth: number) => {
      if (visited.has(id) || rows.length >= limit) return;
      visited.add(id);
      const summary = byId.get(id);
      if (!summary) return;
      const relation: SessionTreeRelation =
        id === sessionId
          ? "current"
          : pathSet.has(id)
            ? "ancestor"
            : descendantsOfCurrent.has(id)
              ? "descendant"
              : "fork";
      rows.push({ summary, depth, isCurrent: id === sessionId, relation });
      const children = childrenOf.get(id) ?? [];
      // Put the path child first (already sorted), then visit children.
      for (const child of children) visit(child, depth + 1);
    };
    visit(rootId, 0);
    return rows;
  } catch {
    return [];
  } finally {
    db.close();
  }
}
