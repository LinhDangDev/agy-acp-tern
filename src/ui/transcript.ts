import { isAbsolute, resolve } from "node:path";
import type {
  AcpPermissionOption,
  AcpPlanEntry,
  AcpToolCallContent,
  AcpToolCallLocation,
  AcpToolKind,
  AcpToolStatus,
} from "../acp/types.ts";
import { type AttachedImage, formatImageMeta } from "../editor/clipboard.ts";
import type { TspNode } from "../tsp/types.ts";
import { buildDiffHunks, formatDiffStat } from "./diff-util.ts";

export const ANTIGRAVITY_LOGO_SVG = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" xmlns="http://www.w3.org/2000/svg">
<path d="M14.1452 14.6818C14.9937 15.3182 16.2664 14.894 15.0997 13.7273C11.5998 10.3333 12.3421 1 7.99366 1C3.64518 1 4.3876 10.3333 0.887603 13.7273C-0.385123 15 0.993664 15.3182 1.84215 14.6818C5.13002 12.4545 4.9179 8.5303 7.99366 8.5303C11.0694 8.5303 10.8573 12.4545 14.1452 14.6818Z" fill="currentColor"/>
</svg>
`;

export interface ThoughtBlock {
  id: string;
  text: string;
  startedAt: number;
  endedAt?: number;
  live: boolean;
}

export interface ToolBlock {
  id: string;
  toolCallId: string;
  name: string;
  title: string;
  kind: AcpToolKind;
  status: AcpToolStatus | "cancelled";
  startedAt: number;
  endedAt?: number;
  content: AcpToolCallContent[];
  locations: AcpToolCallLocation[];
  rawInput?: unknown;
  rawOutput?: unknown;
  approved?: "once" | "session" | "always" | "denied";
  exitCode?: number;
  intent?: string;
  note?: string;
  pendingApproval?: {
    title: string;
    options: AcpPermissionOption[];
    selectedOptionId: string;
  };
}

export type TranscriptItem =
  | { id: string; kind: "prompt"; at: number; text: string; images?: AttachedImage[] }
  | { id: string; kind: "thought"; at: number; data: ThoughtBlock }
  | { id: string; kind: "plan"; at: number; entries: AcpPlanEntry[]; status: "running" | "done" }
  | { id: string; kind: "tool"; at: number; data: ToolBlock }
  | {
      id: string;
      kind: "reply";
      at: number;
      text: string;
      live: boolean;
      durationMs?: number;
      interrupted?: boolean;
    }
  | {
      id: string;
      kind: "agent-notice";
      at: number;
      severity: "info" | "warning" | "error";
      title: string;
      description?: string;
    }
  | {
      id: string;
      kind: "notice";
      at: number;
      severity: "info" | "warning" | "error";
      text: string;
    };

export interface UiSettings {
  diffMode: "auto" | "unified" | "split";
  foldThinking: boolean;
  toolPreviewLines: number;
  showRate: boolean;
  showUsage: boolean;
  syncAgySettings?: boolean;
  recentCommands?: string[];
  permissionStyle?: "inline" | "modal";
  showTodoHud?: boolean;
  useToasts?: boolean;
  attachmentStyle?: "tile" | "chip" | "pill";
  autocompleteStyle?: "bar" | "list";
  hostChips?: Array<"place" | "git" | "pull">;
  defaultMode?: string;
  /** How tool calls are rendered in the transcript: rich OMP cards, compact rows, or minimal lines. */
  toolCallStyle?: "cards" | "compact" | "minimal";
  /** How web search results are displayed: 3-column source cards, stacked list rows, or the answer summary only. */
  webSearchStyle?: "cards" | "list" | "summary";
}

export interface ToastData {
  id: number;
  text: string;
  sub?: string;
  tone: "success" | "info" | "warning" | "error";
  ttl?: number;
  action?: string;
  label?: string;
}

export interface TranscriptContext {
  agentName: string;
  agentVersion: string;
  cwd: string;
  modelLabel: string;
  modeLabel: string;
  effortLabel: string | null;
  isOrchestrator?: boolean;
  orchestratorSummary?: string | null;
  skillCount?: number;
  logoBlobId?: string | null;
  hour12?: boolean;
  toolsExpandedAll?: boolean;
  planCollapsed?: boolean;
  connecting: boolean;
  connectionError: string | null;
  items: TranscriptItem[];
  settings: UiSettings;
  toast?: ToastData | null;
  supportsJsonKind?: boolean;
  now: number;
}

export function buildMainRegion(ctx: TranscriptContext): TspNode {
  const children: TspNode[] = [buildWelcomeCard(ctx)];

  for (const item of ctx.items) {
    switch (item.kind) {
      case "prompt":
        children.push(buildPromptNode(item, ctx));
        break;
      case "thought":
        children.push(buildThoughtReplyNode(item.id, item.at, item.data, ctx));
        break;
      case "plan":
        children.push(buildPlanToolNode(item, ctx));
        break;
      case "tool":
        children.push(buildToolNode(item.data, ctx));
        break;
      case "reply":
        children.push(buildTextReplyNode(item));
        break;
      case "agent-notice":
        children.push(buildAgentNoticeNode(item));
        break;
      case "notice":
        children.push(buildNoticeRowNode(item));
        break;
    }
  }

  if (ctx.toast) {
    children.push({
      id: `main.toast.${ctx.toast.id}`,
      k: "toast",
      p: {
        key: `toast-${ctx.toast.id}`,
        text: ctx.toast.text,
        ...(ctx.toast.sub ? { sub: ctx.toast.sub.slice(0, 120) } : {}),
        tone: ctx.toast.tone,
        ...(ctx.toast.ttl !== undefined ? { ttl: ctx.toast.ttl } : {}),
        ...(ctx.toast.action ? { action: ctx.toast.action } : {}),
        ...(ctx.toast.label ? { label: ctx.toast.label } : {}),
      },
    });
  }

  return {
    id: "main",
    k: "col",
    c: children,
  };
}

function buildWelcomeCard(ctx: TranscriptContext): TspNode {
  const lockupChildren: TspNode[] = [];

  if (ctx.logoBlobId) {
    lockupChildren.push({
      id: "main.e0.lockup.logo",
      k: "image",
      p: {
        key: "logo",
        role: "omp.welcome.logo",
        blob: ctx.logoBlobId,
        alt: "Antigravity",
        w: 52,
        h: 52,
      },
    });
  }

  const markChildren: TspNode[] = [
    {
      id: "main.e0.lockup.mark.wordmark",
      k: "text",
      p: {
        spans: [{ t: "Antigravity", s: "strong" }],
        key: "wordmark",
        role: "omp.welcome.wordmark",
        wrap: "none",
      },
    },
  ];

  const versionText = ctx.connecting
    ? "Connecting…"
    : ctx.agentVersion.trim();
  if (versionText) {
    markChildren.push({
      id: "main.e0.lockup.mark.version",
      k: "text",
      p: {
        spans: [{ t: versionText, s: "dim" }],
        key: "version",
        role: "omp.welcome.version",
        wrap: "none",
      },
    });
  }

  lockupChildren.push({
    id: "main.e0.lockup.mark",
    k: "col",
    p: {
      key: "mark",
      role: "omp.welcome.mark",
    },
    c: markChildren,
  });

  const cardChildren: TspNode[] = [
    {
      id: "main.e0.lockup",
      k: "row",
      p: {
        key: "lockup",
        role: "omp.welcome.lockup",
        align: "center",
        gap: "md",
      },
      c: lockupChildren,
    },
    {
      id: "main.e0.tip",
      k: "row",
      p: {
        key: "tip",
        role: "omp.welcome.tip",
        align: "start",
        gap: "sm",
      },
      c: [
        {
          id: "main.e0.tip.icon",
          k: "icon",
          p: {
            name: "lightbulb",
            key: "icon",
            role: "omp.welcome.tip-icon",
          },
        },
        {
          id: "main.e0.tip.text",
          k: "text",
          p: {
            text: "Esc stops a turn · ⇧Tab changes thinking level · /orch · /skills · @ files · Ctrl+V pastes images",
            key: "text",
            role: "omp.welcome.tip-text",
            wrap: "word",
          },
        },
      ],
    },
  ];

  if (ctx.connectionError) {
    cardChildren.push({
      id: "main.e0.err",
      k: "text",
      p: {
        key: "err",
        tone: "error",
        text: ctx.connectionError,
        wrap: "word",
      },
    });
  }

  return {
    id: "main.e0",
    k: "card",
    p: {
      key: "e0",
      role: "omp.welcome",
    },
    c: cardChildren,
  };
}

function buildPromptNode(
  item: Extract<TranscriptItem, { kind: "prompt" }>,
  ctx: TranscriptContext,
): TspNode {
  const baseId = `main.${item.id}`;
  const children: TspNode[] = [
    {
      id: `${baseId}.tools`,
      k: "row",
      p: {
        key: "tools",
        role: "omp.user.tools",
        gap: "xs",
        align: "center",
      },
      c: [
        {
          id: `${baseId}.tools.copy`,
          k: "icon",
          p: {
            name: "copy",
            key: "copy",
            role: "omp.user.tool",
            title: "Copy message",
            aria: "Copy message",
            actions: { click: "copy-message" },
          },
        },
        {
          id: `${baseId}.tools.edit`,
          k: "icon",
          p: {
            name: "pen",
            key: "edit",
            role: "omp.user.tool",
            title: "Edit message",
            aria: "Edit message",
            actions: { click: "edit-message" },
          },
        },
        {
          id: `${baseId}.tools.dot`,
          k: "text",
          p: {
            text: "·",
            key: "dot",
          },
        },
        {
          id: `${baseId}.tools.time`,
          k: "text",
          p: {
            spans: [{ t: formatClockTime(item.at, ctx.hour12), s: "dim" }],
            key: "time",
            role: "omp.user.time",
            title: formatFullTimestamp(item.at),
          },
        },
      ],
    },
  ];

  if (item.images && item.images.length > 0) {
    children.push({
      id: `${baseId}.images`,
      k: "row",
      p: {
        key: "images",
        role: "omp.user.images",
        gap: "sm",
        wrap: true,
        align: "start",
      },
      c: item.images.map((img, idx) => ({
        id: `${baseId}.images.${idx}`,
        k: "image",
        p: {
          key: String(idx),
          role: "omp.user.image",
          blob: img.blobId,
          alt: img.name || `#${idx + 1}`,
          title: `${img.name} · ${formatImageMeta(img)}`,
          ...(img.width ? { w: img.width } : {}),
          ...(img.height ? { h: img.height } : {}),
        },
      })),
    });
  }

  if (item.text.length > 0 || !item.images || item.images.length === 0) {
    children.push({
      id: `${baseId}.body`,
      k: "md",
      p: {
        text: item.text,
        key: "body",
      },
    });
  }

  return {
    id: baseId,
    k: "card",
    p: {
      key: item.id,
      role: "omp.user",
      tone: "user",
      chatPart: "prompt",
      at: item.at,
    },
    c: children,
  };
}

function buildThoughtReplyNode(
  itemId: string,
  at: number,
  thought: ThoughtBlock,
  ctx: TranscriptContext,
): TspNode {
  const replyId = `main.${itemId}`;
  const secId = `${replyId}.th`;
  const took = thought.endedAt ? Math.max(0, thought.endedAt - thought.startedAt) : undefined;

  const headNode: TspNode = thought.live
    ? {
        id: `${secId}.head`,
        k: "row",
        p: {
          key: "head",
          gap: "sm",
        },
        c: [
          {
            id: `${secId}.head.spin`,
            k: "spinner",
            p: {
              key: "spin",
              role: "omp.thinking.spin",
              style: "starburst",
            },
          },
          {
            id: `${secId}.head.label`,
            k: "text",
            p: {
              spans: [{ t: "Thinking…", s: "muted" }],
              key: "label",
            },
          },
          {
            id: `${secId}.head.age`,
            k: "elapsed",
            p: {
              key: "age",
              format: "short",
              age: Math.max(0, ctx.now - thought.startedAt),
            },
          },
        ],
      }
    : {
        id: `${secId}.head`,
        k: "text",
        p: {
          spans: [{ t: "Thought", s: "muted" }],
          key: "head",
        },
      };

  const collapsed = thought.live ? false : true;

  return {
    id: replyId,
    k: "col",
    p: {
      key: itemId,
      role: "omp.assistant",
      chatPart: "reply",
      at,
    },
    c: [
      {
        id: secId,
        k: "section",
        p: {
          key: "th",
          role: thought.live ? "omp.thinking.live" : "omp.thinking",
          collapsible: true,
          collapsed: ctx.settings.foldThinking && !thought.live ? true : collapsed,
          head: `${secId}.head`,
          ...(took !== undefined ? { took } : {}),
        },
        c: [
          headNode,
          {
            id: `${secId}.body`,
            k: "md",
            p: {
              text: thought.text,
              key: "body",
              ...(thought.live ? { stream: true } : {}),
            },
          },
        ],
      },
    ],
  };
}

function buildPlanToolNode(
  item: Extract<TranscriptItem, { kind: "plan" }>,
  ctx: TranscriptContext,
): TspNode {
  const baseId = `main.${item.id}`;
  const doneCount = item.entries.filter((e) => e.status === "completed").length;
  const totalCount = item.entries.length;

  return {
    id: baseId,
    k: "tool",
    p: {
      name: "todo",
      key: item.id,
      role: "omp.tool.todo",
      title: "Todo",
      target: `${doneCount}/${totalCount}`,
      targetKind: "text",
      status: item.status,
      frame: "card",
      collapsible: true,
      collapsed: Boolean(ctx.planCollapsed),
      preview: "none",
    },
    c: [
      {
        id: `${baseId}.list`,
        k: "checklist",
        p: {
          key: "list",
          mode: "full",
          phases: [
            {
              id: "plan",
              items: item.entries.map((entry, idx) => ({
                id: `i${idx}`,
                text: entry.content,
                status:
                  entry.status === "completed"
                    ? "done"
                    : entry.status === "in_progress"
                      ? "active"
                      : "pending",
                ...(entry.priority === "high" || entry.priority === "medium"
                  ? {
                      note: [
                        {
                          t: `${entry.priority} priority`,
                          s: entry.priority === "high" ? "warning" : "muted",
                        },
                      ],
                    }
                  : {}),
              })),
            },
          ],
        },
      },
    ],
  };
}

export interface WebSearchSource {
  url: string;
  title: string;
  domain: string;
  age?: string;
  snippet?: string;
}

export interface WebSearchInfo {
  query: string;
  answer?: string;
  provider?: string;
  sources: WebSearchSource[];
}

function pickStringField(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return undefined;
}

function pickAnyField(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    const value = obj[key];
    if (value !== undefined && value !== null && value !== "") return value;
  }
  return undefined;
}

function deriveDomain(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return "";
  }
}

function formatRelativeAge(diffMs: number): string | undefined {
  if (!Number.isFinite(diffMs) || diffMs <= 0) return undefined;
  const minutes = Math.floor(diffMs / 60_000);
  if (minutes < 60) return minutes <= 1 ? "1m" : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  if (months < 12) return `${months}mo`;
  return `${Math.floor(months / 12)}y`;
}

function formatWebAge(raw: unknown): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw === "string") {
    const s = raw.trim();
    if (!s) return undefined;
    if (/^\d+\s*(mo|y|w|d|h|m)$/i.test(s)) return s.replace(/\s+/g, "");
    if (/^\d{4}-\d{2}-\d{2}/.test(s) || /^[A-Z][a-z]{2}\s+\d{1,2},?\s+\d{4}/.test(s)) {
      const ts = Date.parse(s);
      if (!Number.isNaN(ts)) return formatRelativeAge(Date.now() - ts);
    }
    return s.length <= 16 ? s : undefined;
  }
  if (typeof raw === "number" && Number.isFinite(raw) && raw > 0) {
    if (raw >= 1e11) return formatRelativeAge(Date.now() - raw);
    if (raw >= 1e8) return formatRelativeAge(Date.now() - raw * 1000);
    return formatRelativeAge(raw * 1000);
  }
  return undefined;
}

function normalizeWebSource(raw: unknown): WebSearchSource | undefined {
  if (typeof raw === "string") {
    const url = raw.trim();
    if (!/^https?:\/\//i.test(url)) return undefined;
    const domain = deriveDomain(url);
    return { url, title: domain || url, domain };
  }
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const nested =
    obj.source && typeof obj.source === "object" && !Array.isArray(obj.source)
      ? (obj.source as Record<string, unknown>)
      : undefined;
  const url =
    pickStringField(obj, [
      "url",
      "uri",
      "link",
      "href",
      "sourceUrl",
      "source_url",
      "webUrl",
      "web_url",
      "redirectUrl",
      "redirect_url",
      "finalUrl",
      "final_url",
    ]) ?? (nested ? pickStringField(nested, ["url", "uri", "link"]) : undefined);
  if (!url || !/^https?:\/\//i.test(url)) return undefined;
  const domain =
    pickStringField(obj, ["domain", "site", "host", "displayLink", "display_link", "publisher"]) ??
    (nested ? pickStringField(nested, ["domain", "site", "host"]) : undefined) ??
    deriveDomain(url);
  const title =
    pickStringField(obj, ["title", "name", "label", "heading", "pageTitle", "page_title"]) ??
    (nested ? pickStringField(nested, ["title", "name"]) : undefined) ??
    domain ??
    url;
  const ageRaw = pickAnyField(obj, [
    "age",
    "published",
    "publishedAt",
    "published_at",
    "publishDate",
    "publish_date",
    "date",
    "timestamp",
    "updatedAt",
    "updated_at",
    "time",
    "lastUpdated",
  ]);
  const age = formatWebAge(ageRaw);
  const snippet = pickStringField(obj, ["snippet", "description", "summary", "excerpt", "content", "text"]);
  return {
    url,
    title,
    domain: domain || deriveDomain(url) || url,
    ...(age ? { age } : {}),
    ...(snippet ? { snippet } : {}),
  };
}

function collectWebSources(value: unknown, out: WebSearchSource[], depth = 0): void {
  if (depth > 5 || value === null || value === undefined) return;
  if (Array.isArray(value)) {
    for (const item of value) {
      const direct = normalizeWebSource(item);
      if (direct) {
        out.push(direct);
      } else if (item && typeof item === "object") {
        collectWebSources(item, out, depth + 1);
      }
    }
    return;
  }
  if (typeof value !== "object") return;
  const obj = value as Record<string, unknown>;
  const direct = normalizeWebSource(obj);
  if (direct) {
    out.push(direct);
    return;
  }
  const containerKeys = [
    "sources",
    "results",
    "references",
    "citations",
    "items",
    "searchResults",
    "search_results",
    "webResults",
    "web_results",
    "organic",
    "groundingChunks",
    "grounding_chunks",
    "groundingMetadata",
    "grounding_metadata",
    "web",
    "data",
    "result",
    "response",
    "output",
    "candidates",
  ];
  for (const key of containerKeys) {
    if (obj[key] !== undefined && typeof obj[key] === "object") {
      collectWebSources(obj[key], out, depth + 1);
    }
  }
}

interface ParsedSourceText {
  answer: string;
  sources: WebSearchSource[];
}

function parseSourcesFromText(rawText: string): ParsedSourceText {
  const text = rawText.replace(/\r\n/g, "\n").trim();
  if (!text) return { answer: "", sources: [] };
  const sourceMarker = /\n\s*(?:Sources|References|Citations|Nguồn)\s*:\s*\n/i.exec(text);
  const answer = (sourceMarker ? text.slice(0, sourceMarker.index) : text).trim();
  const tail = sourceMarker ? text.slice(sourceMarker.index) : text;
  const sources: WebSearchSource[] = [];
  const linkRegex = /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g;
  // Only treat lines after an explicit Sources heading (or bare link lines) as sources.
  for (const rawLine of tail.split("\n")) {
    const line = rawLine.trim();
    if (!line) continue;
    const matches = [...line.matchAll(linkRegex)];
    for (const match of matches) {
      const label = (match[1] ?? "").trim();
      const url = (match[2] ?? "").trim();
      if (!url || !/^https?:\/\//i.test(url)) continue;
      const domainLike = label && /^[a-z0-9.-]+\.[a-z]{2,}$/i.test(label.replace(/^www\./i, ""));
      const domain = domainLike ? label.replace(/^www\./i, "") : deriveDomain(url);
      const title = domainLike ? domain : label || domain || url;
      sources.push({ url, title, domain: domain || deriveDomain(url) || url });
    }
  }
  return { answer, sources };
}

function dedupeWebSources(sources: WebSearchSource[]): WebSearchSource[] {
  const seen = new Set<string>();
  const out: WebSearchSource[] = [];
  for (const src of sources) {
    let key = src.url;
    try {
      const u = new URL(src.url);
      key = `${u.hostname}${u.pathname}`.toLowerCase();
    } catch {}
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(src);
  }
  return out;
}

/**
 * Recognizes Antigravity web-search tool calls (`search_web` / `web_search`) and
 * extracts query, summary and source cards from rawInput/rawOutput/content.
 */
export function extractWebSearchInfo(tool: ToolBlock): WebSearchInfo | null {
  const rawName = (tool.name ?? "").toLowerCase();
  const titleLow = (tool.title ?? "").toLowerCase();
  const input =
    tool.rawInput && typeof tool.rawInput === "object" && !Array.isArray(tool.rawInput)
      ? (tool.rawInput as Record<string, unknown>)
      : {};
  const hasDomainQuery = typeof input.domain === "string" && typeof input.query === "string";
  const looksWebSearch =
    rawName.includes("search_web") ||
    rawName.includes("web_search") ||
    rawName.includes("websearch") ||
    titleLow.includes("web search") ||
    titleLow.includes("search web") ||
    (tool.kind === "search" && hasDomainQuery && rawName !== "grep_search");
  if (!looksWebSearch) return null;

  const query =
    pickStringField(input, ["query", "Query", "q", "search_query", "SearchQuery", "searchQuery"]) ??
    (tool.title && !/^web ?search$/i.test(tool.title.trim()) ? tool.title.trim() : "") ??
    "";

  const sources: WebSearchSource[] = [];
  let provider: string | undefined;
  let structuredAnswer: string | undefined;

  // Structured rawOutput (object or JSON string)
  const inspectStructured = (value: unknown): void => {
    if (typeof value === "string") {
      const trimmed = value.trim();
      if ((trimmed.startsWith("{") || trimmed.startsWith("[")) && /"(sources|results|references|answer|items)"/i.test(trimmed)) {
        try {
          inspectStructured(JSON.parse(trimmed));
          return;
        } catch {}
      }
      return;
    }
    if (!value || typeof value !== "object") return;
    const obj = value as Record<string, unknown>;
    provider =
      provider ??
      pickStringField(obj, ["provider", "engine", "searchProvider", "search_provider", "sourceEngine"]);
    structuredAnswer =
      structuredAnswer ??
      pickStringField(obj, ["answer", "summary", "text", "content", "markdown", "resultText"]);
    collectWebSources(value, sources);
  };
  inspectStructured(tool.rawOutput);

  // Content blocks: text summaries + resource_link citations
  const textBlocks: string[] = [];
  for (const part of tool.content) {
    if (part.type === "content") {
      const block = part.content;
      if (block.type === "text" && block.text) {
        textBlocks.push(block.text);
        const blockWithJson = block.text.trim();
        if (
          (blockWithJson.startsWith("{") || blockWithJson.startsWith("[")) &&
          /"(sources|results|references|answer|items)"/i.test(blockWithJson)
        ) {
          try {
            inspectStructured(JSON.parse(blockWithJson));
          } catch {}
        }
      } else if (block.type === "resource_link" && block.uri) {
        const src = normalizeWebSource({
          url: block.uri,
          title: block.name,
          domain: block.uri,
        });
        if (src) sources.push(src);
      } else if (block.type === "resource" && block.resource?.uri) {
        const src = normalizeWebSource({
          url: block.resource.uri,
          title: block.name,
        });
        if (src) sources.push(src);
      }
    } else if (part.type === "terminal") {
      // ignore
    }
  }

  const textContent = textBlocks.join("\n\n").trim();
  let answer = structuredAnswer ?? "";
  if (textContent) {
    const parsed = parseSourcesFromText(textContent);
    if (parsed.sources.length > 0) {
      for (const src of parsed.sources) sources.push(src);
    }
    if (!answer && parsed.answer) answer = parsed.answer;
    if (!answer) answer = textContent;
  }

  // Also parse rawOutput string for markdown Sources list
  if (typeof tool.rawOutput === "string" && sources.length === 0) {
    const parsed = parseSourcesFromText(tool.rawOutput);
    for (const src of parsed.sources) sources.push(src);
    if (!answer && parsed.answer) answer = parsed.answer;
  }

  return {
    query,
    ...(answer ? { answer } : {}),
    ...(provider ? { provider } : {}),
    sources: dedupeWebSources(sources),
  };
}

const WEB_SOURCE_TONES = ["accent", "info", "success", "warning", "error", "pending"];

function webSourceTone(domain: string): string {
  let hash = 0;
  for (let i = 0; i < domain.length; i++) {
    hash = (hash * 31 + domain.charCodeAt(i)) >>> 0;
  }
  return WEB_SOURCE_TONES[hash % WEB_SOURCE_TONES.length]!;
}

function buildWebSourceNode(
  baseId: string,
  idx: number,
  src: WebSearchSource,
  layout: "card" | "list",
): TspNode {
  const tone = webSourceTone(src.domain || src.title);
  const initial = (src.domain || src.title || "?").replace(/^www\./i, "").charAt(0).toUpperCase() || "?";
  const metaSpans = [
    { t: src.domain, s: "muted" },
    ...(src.age ? [{ t: ` · ${src.age}`, s: "muted" }] : []),
  ];
  if (layout === "list") {
    return {
      id: `${baseId}.sources.${idx}`,
      k: "row",
      p: {
        key: `src-${idx}`,
        role: "omp.tool.source.list",
        href: src.url,
        align: "center",
        gap: "sm",
        title: `${src.title}\n${src.url}`,
      },
      c: [
        {
          id: `${baseId}.sources.${idx}.badge`,
          k: "badge",
          p: { key: "badge", text: initial, tone, role: "omp.tool.source.badge" },
        },
        {
          id: `${baseId}.sources.${idx}.title`,
          k: "text",
          p: {
            key: "title",
            grow: 1,
            lines: 1,
            truncate: "end",
            wrap: "none",
            spans: [{ t: src.title, s: "link", href: src.url }],
          },
        },
        {
          id: `${baseId}.sources.${idx}.meta`,
          k: "text",
          p: { key: "meta", wrap: "none", spans: metaSpans },
        },
      ],
    };
  }
  // Tern's built-in OMP sheet turns [data-role="omp.tool.sources"] into a 3-column
  // grid and styles each direct row[role="omp.tool.source"] as a source card.
  return {
    id: `${baseId}.sources.${idx}`,
    k: "row",
    p: {
      key: `src-${idx}`,
      role: "omp.tool.source",
      href: src.url,
      gap: "sm",
      align: "baseline",
      title: `${src.title}\n${src.url}`,
    },
    c: [
      {
        id: `${baseId}.sources.${idx}.badge`,
        k: "badge",
        p: { key: "badge", text: initial, title: src.domain || src.url },
      },
      {
        id: `${baseId}.sources.${idx}.title`,
        k: "text",
        p: {
          key: "title",
          lines: 2,
          truncate: "end",
          spans: [{ t: src.title, s: "link", href: src.url }],
        },
      },
      {
        id: `${baseId}.sources.${idx}.meta`,
        k: "text",
        p: { key: "meta", lines: 1, spans: metaSpans },
      },
    ],
  };
}

function buildWebSearchToolNode(
  baseId: string,
  tool: ToolBlock,
  web: WebSearchInfo,
  tspStatus: string,
  previewLines: number,
  age: number | undefined,
  took: number | undefined,
  ctx: TranscriptContext,
): TspNode {
  const toolStyle = ctx.settings.toolCallStyle ?? "cards";
  const webStyle = ctx.settings.webSearchStyle ?? "cards";
  const sourceLabel =
    web.sources.length > 0
      ? web.sources.length === 1
        ? "1 source"
        : `${web.sources.length} sources`
      : undefined;
  const meta =
    sourceLabel && web.sources.length > 1 ? [`Parallel · ${sourceLabel}`] : sourceLabel ? [sourceLabel] : [];

  const approvalProps = tool.pendingApproval ? buildInlineApprovalProps(tool.pendingApproval) : {};
  const headerProps = {
    name: "web_search",
    key: `tool:${tool.toolCallId}`,
    role: "omp.tool.web_search",
    title: "Web search",
    status: tspStatus,
    targetKind: "query" as const,
    ...(web.query ? { target: web.query } : {}),
    access: "read" as const,
    ...(meta.length > 0 ? { meta } : {}),
    ...(web.provider ? { provider: web.provider } : {}),
    ...(age !== undefined ? { age } : {}),
    ...(took !== undefined ? { took } : {}),
    at: tool.startedAt,
    ...(tool.approved ? { approved: tool.approved } : {}),
    ...approvalProps,
  };

  if (toolStyle === "minimal") {
    return {
      id: baseId,
      k: "tool",
      p: {
        ...headerProps,
        frame: "inline",
        collapsible: false,
      },
    };
  }

  const bodyChildren: TspNode[] = [];
  if (webStyle === "summary" || web.sources.length === 0) {
    if (web.answer) {
      bodyChildren.push({
        id: `${baseId}.answer`,
        k: "md",
        p: { key: "answer", text: web.answer, role: "omp.tool.webSearch.answer" },
      });
    } else {
      bodyChildren.push({
        id: `${baseId}.empty`,
        k: "text",
        p: { key: "empty", spans: [{ t: "No sources returned", s: "muted" }] },
      });
    }
  } else if (webStyle === "list") {
    bodyChildren.push({
      id: `${baseId}.sources`,
      k: "col",
      p: { key: "sources", role: "omp.tool.sources.list", gap: "xs" },
      c: web.sources.map((src, idx) => buildWebSourceNode(baseId, idx, src, "list")),
    });
  } else {
    bodyChildren.push({
      id: `${baseId}.sources`,
      k: "col",
      p: { key: "sources", role: "omp.tool.sources" },
      c: web.sources.map((src, idx) => buildWebSourceNode(baseId, idx, src, "card")),
    });
  }

  const compact = toolStyle === "compact";
  return {
    id: baseId,
    k: "tool",
    p: {
      ...headerProps,
      frame: compact ? "inline" : "card",
      collapsible: bodyChildren.length > 0,
      collapsed: compact || (webStyle === "summary" && !ctx.toolsExpandedAll),
      preview: "none",
      ...(bodyChildren.length > 0 ? { tools: [{ id: "copy", label: "Copy" }] } : {}),
    },
    ...(bodyChildren.length > 0 ? { c: bodyChildren } : {}),
  };
}

export function buildToolNode(tool: ToolBlock, ctx: TranscriptContext): TspNode {
  const baseId = `main.tool:${tool.toolCallId}`;
  const mapped = mapToolPresentation(tool, ctx.cwd);
  const tspStatus = mapToolStatus(tool.status);
  const exitCode = extractToolExitCode(tool);
  const previewLines = Math.max(3, ctx.settings.toolPreviewLines || 10);
  const took = tool.endedAt !== undefined ? Math.max(0, tool.endedAt - tool.startedAt) : undefined;
  const age =
    tspStatus === "running" || tspStatus === "pending"
      ? Math.max(0, ctx.now - tool.startedAt)
      : undefined;

  const webInfo = extractWebSearchInfo(tool);
  if (webInfo) {
    return buildWebSearchToolNode(baseId, tool, webInfo, tspStatus, previewLines, age, took, ctx);
  }

  if (mapped.ompName === "bash") {
    return buildBashToolNode(baseId, tool, mapped, tspStatus, exitCode, previewLines, age, took, ctx);
  }

  const bodyChildren: TspNode[] = [];
  let totalAdded = 0;
  let totalRemoved = 0;
  let hasDiff = false;
  let childIdx = 0;

  for (const part of tool.content) {
    if (part.type === "diff") {
      hasDiff = true;
      const diff = buildDiffHunks(part.oldText, part.newText);
      totalAdded += diff.added;
      totalRemoved += diff.removed;
      if (diff.hunks.length > 0) {
        const lang = guessLangFromPath(part.path);
        bodyChildren.push({
          id: `${baseId}.diff${childIdx === 0 ? "" : `.${childIdx}`}`,
          k: "diff",
          p: {
            key: childIdx === 0 ? "diff" : `diff.${childIdx}`,
            hunks: diff.hunks,
            ...(lang ? { lang } : {}),
            ...(ctx.settings.diffMode !== "auto" ? { mode: ctx.settings.diffMode } : {}),
          },
        });
        childIdx++;
      }
    } else if (part.type === "content" && part.content.type === "text" && part.content.text) {
      const text = part.content.text.replace(/\r?\n$/, "");
      const lang = guessLangFromPath(tool.locations[0]?.path);
      bodyChildren.push({
        id: `${baseId}.c${childIdx + 1}`,
        k: "code",
        p: {
          text,
          key: `c${childIdx + 1}`,
          numbers: true,
          start: tool.locations[0]?.line ?? 1,
          ...(lang ? { lang } : {}),
        },
      });
      childIdx++;
    }
  }

  if (bodyChildren.length === 0 && tool.rawOutput !== undefined && tool.rawOutput !== null) {
    const isStructuredJson =
      ctx.supportsJsonKind &&
      typeof tool.rawOutput === "object" &&
      (Array.isArray(tool.rawOutput)
        ? tool.rawOutput.length > 0
        : Object.keys(tool.rawOutput as Record<string, unknown>).length > 0);
    if (isStructuredJson) {
      bodyChildren.push({
        id: `${baseId}.raw`,
        k: "json",
        p: {
          key: "raw",
          value: tool.rawOutput,
          open: 1,
        },
      });
    } else {
      const rawStr = (
        typeof tool.rawOutput === "string"
          ? tool.rawOutput
          : JSON.stringify(tool.rawOutput, null, 2)
      ).replace(/\r?\n$/, "");
      if (rawStr && rawStr !== "{}") {
        bodyChildren.push({
          id: `${baseId}.raw`,
          k: "code",
          p: {
            text: rawStr.length > 16000 ? `${rawStr.slice(0, 16000)}\n…(truncated)` : rawStr,
            key: "raw",
            lang: "json",
          },
        });
      }
    }
  }

  const meta: string[] = [];
  const diffStat = formatDiffStat(totalAdded, totalRemoved);
  if (diffStat) meta.push(diffStat);

  const toolStyle = ctx.settings.toolCallStyle ?? "cards";
  const approvalProps = tool.pendingApproval ? buildInlineApprovalProps(tool.pendingApproval) : {};

  if (toolStyle === "minimal") {
    return {
      id: baseId,
      k: "tool",
      p: {
        name: mapped.ompName,
        key: `tool:${tool.toolCallId}`,
        role: `omp.tool.${mapped.ompName}`,
        title: mapped.verb,
        status: tspStatus,
        frame: "inline",
        collapsible: false,
        ...(mapped.target ? { target: mapped.target, targetKind: mapped.targetKind } : {}),
        ...(mapped.href ? { href: mapped.href } : {}),
        ...(mapped.access ? { access: mapped.access } : {}),
        ...(meta.length > 0 ? { meta } : {}),
        ...(exitCode !== undefined && exitCode !== 0 ? { exit: exitCode } : {}),
        ...(age !== undefined ? { age } : {}),
        ...(took !== undefined ? { took } : {}),
        at: tool.startedAt,
        ...approvalProps,
      },
    };
  }

  const compact = toolStyle === "compact";
  const isCard =
    !compact &&
    (hasDiff ||
      mapped.ompName === "edit" ||
      mapped.ompName === "write" ||
      Boolean(tool.pendingApproval));
  const collapsed = compact ? true : !ctx.toolsExpandedAll;

  return {
    id: baseId,
    k: "tool",
    p: {
      name: mapped.ompName,
      key: `tool:${tool.toolCallId}`,
      role: `omp.tool.${mapped.ompName}`,
      title: mapped.verb,
      status: tspStatus,
      frame: isCard ? "card" : "inline",
      collapsible: true,
      ...(mapped.target ? { target: mapped.target, targetKind: mapped.targetKind } : {}),
      ...(mapped.href ? { href: mapped.href } : {}),
      ...(mapped.access ? { access: mapped.access } : {}),
      ...(meta.length > 0 ? { meta } : {}),
      collapsed,
      preview: isCard ? { lines: previewLines } : "none",
      ...(exitCode !== undefined && exitCode !== 0 ? { exit: exitCode } : {}),
      ...(tool.intent ? { intent: tool.intent } : {}),
      ...(tool.note ? { note: tool.note } : {}),
      ...(bodyChildren.length > 0 ? { tools: [{ id: "copy", label: "Copy" }] } : {}),
      ...(age !== undefined ? { age } : {}),
      ...(took !== undefined ? { took } : {}),
      at: tool.startedAt,
      ...(tool.approved ? { approved: tool.approved } : {}),
      ...approvalProps,
    },
    ...(bodyChildren.length > 0 ? { c: bodyChildren } : {}),
  };
}

function buildBashToolNode(
  baseId: string,
  tool: ToolBlock,
  mapped: ReturnType<typeof mapToolPresentation>,
  tspStatus: string,
  exitCode: number | undefined,
  previewLines: number,
  age: number | undefined,
  took: number | undefined,
  ctx: TranscriptContext,
): TspNode {
  const commandText = mapped.command ?? tool.title ?? "command";
  const outputChunks: string[] = [];
  for (const part of tool.content) {
    if (part.type === "content" && part.content.type === "text" && part.content.text) {
      outputChunks.push(part.content.text);
    }
  }
  if (outputChunks.length === 0 && tool.rawOutput !== undefined && tool.rawOutput !== null) {
    const rawStr =
      typeof tool.rawOutput === "string"
        ? tool.rawOutput
        : JSON.stringify(tool.rawOutput, null, 2);
    if (rawStr && rawStr !== "{}") outputChunks.push(rawStr);
  }
  const combinedOutput = outputChunks.join("\n").replace(/\r?\n$/, "");

  const stateWord =
    tspStatus === "done"
      ? "Done"
      : tspStatus === "error"
        ? "Failed"
        : tspStatus === "cancelled"
          ? "Cancelled"
          : "Running";
  const stateTone =
    tspStatus === "done"
      ? "success"
      : tspStatus === "error"
        ? "error"
        : tspStatus === "cancelled"
          ? "muted"
          : "pending";

  const runChildren: TspNode[] = [
    {
      id: `${baseId}.run.input`,
      k: "code",
      p: {
        text: commandText,
        key: "input",
        role: "omp.tool.bash.command",
        wrap: true,
        lang: "bash",
        preview: { lines: Math.min(6, previewLines) },
      },
    },
  ];

  if (combinedOutput.length > 0) {
    runChildren.push({
      id: `${baseId}.run.output`,
      k: "ansi",
      p: {
        text: combinedOutput.length > 24000 ? `${combinedOutput.slice(0, 24000)}\n…(truncated)` : combinedOutput,
        key: "output",
        role: "omp.tool.bash.output",
        follow: true,
        preview: { tail: previewLines },
      },
    });
  }

  runChildren.push({
    id: `${baseId}.run.foot`,
    k: "row",
    p: {
      key: "foot",
      role: "omp.run.foot",
      gap: "sm",
      align: "center",
    },
    c: [
      {
        id: `${baseId}.run.foot.0`,
        k: "text",
        p: {
          spans: [{ t: stateWord }],
          role: "omp.run.state",
          tone: stateTone,
        },
      },
      {
        id: `${baseId}.run.foot.1`,
        k: "elapsed",
        p: {
          role: "omp.run.time",
          age: took !== undefined ? took : (age ?? 0),
          ...(took !== undefined ? { stopped: took } : {}),
        },
      },
    ],
  });

  const approvalProps = tool.pendingApproval ? buildInlineApprovalProps(tool.pendingApproval) : {};
  const toolStyle = ctx.settings.toolCallStyle ?? "cards";

  if (toolStyle === "minimal") {
    return {
      id: baseId,
      k: "tool",
      p: {
        name: "bash",
        key: `tool:${tool.toolCallId}`,
        role: "omp.tool.bash",
        title: "Bash",
        status: tspStatus,
        frame: "inline",
        collapsible: false,
        command: commandText,
        access: "execute",
        ...(exitCode !== undefined && exitCode !== 0 ? { exit: exitCode } : {}),
        ...(age !== undefined ? { age } : {}),
        ...(took !== undefined ? { took } : {}),
        at: tool.startedAt,
        ...approvalProps,
      },
    };
  }

  const compact = toolStyle === "compact";
  return {
    id: baseId,
    k: "tool",
    p: {
      name: "bash",
      key: `tool:${tool.toolCallId}`,
      role: "omp.tool.bash",
      title: "Bash",
      status: tspStatus,
      frame: compact ? "inline" : "card",
      collapsible: true,
      command: commandText,
      access: "execute",
      collapsed: compact ? true : !ctx.toolsExpandedAll,
      preview: compact ? "none" : "children",
      tools: [{ id: "copy", label: "Copy" }],
      ...(exitCode !== undefined && exitCode !== 0 ? { exit: exitCode } : {}),
      ...(tool.intent ? { intent: tool.intent } : {}),
      ...(tool.note ? { note: tool.note } : {}),
      ...(age !== undefined ? { age } : {}),
      ...(took !== undefined ? { took } : {}),
      at: tool.startedAt,
      ...(tool.approved ? { approved: tool.approved } : {}),
      ...approvalProps,
    },
    c: [
      {
        id: `${baseId}.run`,
        k: "col",
        p: {
          key: "run",
          role: "omp.run",
          gap: "none",
        },
        c: runChildren,
      },
    ],
  };
}

export function buildInlineApprovalProps(
  approval: NonNullable<ToolBlock["pendingApproval"]>,
): Record<string, unknown> {
  const allowOpts = approval.options.filter(
    (o) => o.kind !== "reject_once" && o.kind !== "reject_always",
  );
  const primaryAllow = allowOpts.find((o) => o.kind === "allow_once") ?? allowOpts[0];

  if (allowOpts.length > 1) {
    return {
      status: "ask",
      confirm: "scopes",
      collapsed: false,
      ask: {
        text: approval.title || "Allow this action?",
        allow: primaryAllow?.name ?? "Allow",
        deny: "Deny",
        scopes: allowOpts.map((o) => ({ id: o.optionId, label: o.name })),
        scope: approval.selectedOptionId || primaryAllow?.optionId || allowOpts[0]!.optionId,
      },
    };
  }

  return {
    status: "ask",
    confirm: "card",
    collapsed: false,
    ask: {
      text: approval.title || "Allow this action?",
      allow: primaryAllow?.name ?? "Allow",
      deny: "Deny",
      always: false,
    },
  };
}

export function extractToolExitCode(tool: ToolBlock): number | undefined {
  if (typeof tool.exitCode === "number" && Number.isFinite(tool.exitCode)) {
    return tool.exitCode;
  }
  if (tool.rawOutput && typeof tool.rawOutput === "object" && !Array.isArray(tool.rawOutput)) {
    const out = tool.rawOutput as Record<string, unknown>;
    for (const key of ["exitCode", "exit_code", "exitStatus", "code"]) {
      const val = out[key];
      if (typeof val === "number" && Number.isFinite(val)) return val;
    }
  }
  return undefined;
}

function buildTextReplyNode(item: Extract<TranscriptItem, { kind: "reply" }>): TspNode {
  const baseId = `main.${item.id}`;
  const children: TspNode[] = [
    {
      id: `${baseId}.body`,
      k: "md",
      p: {
        text: item.text,
        key: "body",
        ...(item.live ? { stream: true } : {}),
      },
    },
  ];

  if (!item.live && item.durationMs !== undefined) {
    children.push({
      id: `${baseId}.usage`,
      k: "row",
      p: {
        key: "usage",
        role: "omp.turn.usage",
        gap: "xs",
        align: "center",
      },
      c: [
        {
          id: `${baseId}.usage.icon`,
          k: "icon",
          p: { name: "clock", key: "icon" },
        },
        {
          id: `${baseId}.usage.text`,
          k: "text",
          p: { text: formatDuration(item.durationMs), key: "text" },
        },
      ],
    });
  }

  return {
    id: baseId,
    k: "col",
    p: {
      key: item.id,
      role: "omp.assistant",
      chatPart: "reply",
      at: item.at,
      ...(item.interrupted ? { interrupted: true } : {}),
    },
    c: children,
  };
}

function buildAgentNoticeNode(
  item: Extract<TranscriptItem, { kind: "agent-notice" }>,
): TspNode {
  const baseId = `main.${item.id}`;
  const tone =
    item.severity === "error" ? "error" : item.severity === "warning" ? "warning" : "info";
  const iconName =
    item.severity === "error" ? "x-circle" : item.severity === "warning" ? "warn" : "info";

  const children: TspNode[] = [
    {
      id: `${baseId}.head`,
      k: "row",
      p: {
        key: "head",
        gap: "sm",
        align: "center",
      },
      c: [
        {
          id: `${baseId}.head.icon`,
          k: "icon",
          p: {
            name: iconName,
            key: "icon",
            tone,
          },
        },
        {
          id: `${baseId}.head.title`,
          k: "text",
          p: {
            spans: [{ t: item.title, s: tone }],
            key: "title",
            truncate: "end",
          },
        },
      ],
    },
  ];

  if (item.description) {
    children.push({
      id: `${baseId}.body`,
      k: "md",
      p: {
        text: item.description,
        key: "body",
        tone: "muted",
      },
    });
  }

  return {
    id: baseId,
    k: "section",
    p: {
      key: item.id,
      role: "omp.notice.agent",
      tone,
      head: `${baseId}.head`,
      chatPart: "notice",
    },
    c: children,
  };
}

function buildNoticeRowNode(item: Extract<TranscriptItem, { kind: "notice" }>): TspNode {
  const baseId = `main.${item.id}`;
  const tone =
    item.severity === "error" ? "error" : item.severity === "warning" ? "warning" : "info";
  const role =
    item.severity === "error"
      ? "omp.notice.error"
      : item.severity === "warning"
        ? "omp.notice.warn"
        : "omp.notice.info";
  const iconName =
    item.severity === "error" ? "x-circle" : item.severity === "warning" ? "warn" : "info";

  return {
    id: baseId,
    k: "row",
    p: {
      role,
      tone,
      gap: "sm",
      align: "start",
      key: item.id,
      chatPart: "notice",
    },
    c: [
      {
        id: `${baseId}.icon`,
        k: "icon",
        p: {
          name: iconName,
          key: "icon",
        },
      },
      {
        id: `${baseId}.text`,
        k: "text",
        p: {
          spans: [{ t: item.text }],
          key: "text",
          wrap: "word",
          grow: 1,
          shrink: 1,
        },
      },
    ],
  };
}

function mapToolStatus(status: ToolBlock["status"]): string {
  switch (status) {
    case "pending":
      return "pending";
    case "in_progress":
      return "running";
    case "completed":
      return "done";
    case "failed":
      return "error";
    case "cancelled":
      return "cancelled";
    default:
      return "pending";
  }
}

export function toRelativePath(rawPath: string, cwd: string): string {
  const normPath = rawPath.replace(/\\/g, "/");
  const normCwd = cwd.replace(/\\/g, "/").replace(/\/+$/, "");
  if (normCwd && normPath.toLowerCase().startsWith(`${normCwd.toLowerCase()}/`)) {
    return normPath.slice(normCwd.length + 1);
  }
  return rawPath;
}

export function buildFileHref(rawPath: string, cwd: string): string {
  const abs = isAbsolute(rawPath) ? rawPath : resolve(cwd, rawPath);
  return `file://${abs}`;
}

function mapToolPresentation(
  tool: ToolBlock,
  cwd: string,
): {
  ompName: string;
  verb: string;
  target?: string;
  targetKind: "command" | "path" | "pattern" | "query" | "text";
  command?: string;
  href?: string;
  access?: "read" | "write" | "execute";
} {
  const rawName = (tool.name ?? "").toLowerCase();
  const input =
    tool.rawInput && typeof tool.rawInput === "object"
      ? (tool.rawInput as Record<string, unknown>)
      : {};

  let ompName = "tool";
  let verb = tool.title || tool.name || "Tool";
  let access: "read" | "write" | "execute" | undefined;
  let targetKind: "command" | "path" | "pattern" | "query" | "text" = "text";
  let target: string | undefined;
  let command: string | undefined;
  let href: string | undefined;

  if (
    tool.kind === "execute" ||
    rawName.includes("command") ||
    rawName.includes("bash") ||
    rawName.includes("shell")
  ) {
    ompName = "bash";
    verb = "Bash";
    access = "execute";
    targetKind = "command";
    const cmd = strField(input, ["CommandLine", "command", "cmd"]);
    if (cmd) {
      target = cmd;
      command = cmd;
    }
  } else if (tool.kind === "edit" || rawName.includes("edit") || rawName.includes("replace")) {
    ompName = "edit";
    verb = "Edit";
    access = "write";
    targetKind = "path";
  } else if (rawName.includes("write") || rawName.includes("create")) {
    ompName = "write";
    verb = "Write";
    access = "write";
    targetKind = "path";
  } else if (tool.kind === "read" || rawName.includes("read") || rawName.includes("view")) {
    ompName = "read";
    verb = "Read";
    access = "read";
    targetKind = "path";
  } else if (
    rawName.includes("search_web") ||
    rawName.includes("web_search") ||
    rawName.includes("websearch") ||
    ((tool.title ?? "").toLowerCase().includes("web search") && tool.kind !== "other") ||
    (tool.kind === "search" &&
      typeof input.domain === "string" &&
      typeof input.query === "string" &&
      !rawName.includes("grep"))
  ) {
    ompName = "web_search";
    verb = "Web search";
    access = "read";
    targetKind = "query";
    target =
      strField(input, ["query", "Query", "q", "search_query", "SearchQuery", "searchQuery"]) ??
      (tool.title && !/^web ?search$/i.test(tool.title.trim()) ? tool.title.trim() : undefined);
  } else if (tool.kind === "search" || rawName.includes("grep") || rawName.includes("search")) {
    ompName = rawName.includes("glob") || rawName.includes("find") ? "glob" : "grep";
    verb = "Search";
    access = "read";
    targetKind = "query";
    target = strField(input, ["Query", "query", "pattern", "Pattern"]);
  } else if (tool.kind === "fetch" || rawName.includes("web") || rawName.includes("url")) {
    ompName = "web";
    verb = "Fetch";
    access = "read";
    targetKind = "query";
    target = strField(input, ["url", "Url", "query", "Query"]);
  } else if (rawName.includes("subagent") || rawName.includes("agent") || rawName.includes("task")) {
    ompName = "task";
    verb = "Agent";
  } else if (rawName.includes("todo") || rawName.includes("step")) {
    ompName = "todo";
    verb = "Todo";
  }

  const loc = tool.locations[0];
  const diffPart = tool.content.find((c) => c.type === "diff");
  const rawFilePath =
    loc?.path ??
    (diffPart?.type === "diff" ? diffPart.path : undefined) ??
    strField(input, ["Path", "path", "TargetFile", "file_path", "filePath", "AbsolutePath"]);

  if (rawFilePath) {
    href = buildFileHref(rawFilePath, cwd);
    if (!target && (targetKind === "path" || loc || diffPart)) {
      const rel = toRelativePath(rawFilePath, cwd);
      target = loc?.line ? `${rel}:${loc.line}` : rel;
      targetKind = "path";
    }
  }

  if (!target && tool.title && tool.title.toLowerCase() !== verb.toLowerCase()) {
    target = tool.title;
  }

  return { ompName, verb, target, targetKind, command, href, access };
}

function strField(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const k of keys) {
    const v = obj[k];
    if (typeof v === "string" && v.trim().length > 0) return v.trim();
  }
  return undefined;
}

export function guessLangFromPath(path?: string): string | undefined {
  if (!path) return undefined;
  const ext = path.split(".").pop()?.toLowerCase();
  const map: Record<string, string> = {
    ts: "typescript",
    tsx: "tsx",
    js: "javascript",
    jsx: "jsx",
    json: "json",
    md: "markdown",
    rs: "rust",
    py: "python",
    go: "go",
    lua: "lua",
    luau: "lua",
    css: "css",
    html: "html",
    sh: "bash",
    ps1: "powershell",
    toml: "toml",
    yaml: "yaml",
    yml: "yaml",
    sql: "sql",
  };
  return ext ? map[ext] : undefined;
}

function formatClockTime(ts: number, hour12 = true): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      hour: "numeric",
      minute: "2-digit",
      hour12,
    }).format(new Date(ts));
  } catch {
    const d = new Date(ts);
    return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
}

function formatFullTimestamp(ts: number): string {
  try {
    return new Intl.DateTimeFormat("en-US", {
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
      second: "2-digit",
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString();
  }
}

export function formatDuration(ms: number): string {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  const secs = ms / 1000;
  if (secs < 60) return `${secs.toFixed(1).replace(/\.0$/, "")}s`;
  const mins = Math.floor(secs / 60);
  const rem = Math.round(secs % 60);
  return `${mins}m${rem}s`;
}
