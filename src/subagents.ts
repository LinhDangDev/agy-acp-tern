/**
 * Live discovery of Antigravity subagents for the Agent Hub.
 *
 * Antigravity's ACP stream only announces `invoke_subagent` (role, type and
 * task) — it does not relay child progress. The CLI writes each child's state
 * to its local store (`~/.gemini/antigravity-cli`): `conversation_summaries.db`
 * rows with `parent_conversation_id`, and per-conversation brain transcripts
 * under `brain/<id>/.system_generated/`. This module reads those artifacts
 * (read-only) and turns them into a flat, tree-ordered roster of subagents.
 */
import { Database } from "bun:sqlite";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export type SubagentStatus = "pending" | "running" | "done" | "failed" | "aborted";

export interface SubagentLaunch {
  toolCallId: string;
  startedAt: number;
  prompt: string;
  role?: string;
  typeName?: string;
}

export interface SubagentToolCall {
  name: string;
  intent?: string;
}

export interface SubagentStep {
  index: number;
  source: string;
  type: string;
  status: string;
  at: number;
  text: string;
  thinking?: string;
  model?: string;
  toolCalls: SubagentToolCall[];
}

export interface SubagentCurrentTool {
  name: string;
  intent?: string;
  ageMs?: number;
}

export interface SubagentEntry {
  id: string;
  parentId: string;
  depth: number;
  name: string;
  agentType: string;
  task: string;
  status: SubagentStatus;
  startedAt: number;
  endedAt?: number;
  model?: string;
  toolCount: number;
  stepCount: number;
  currentTool?: SubagentCurrentTool;
  latestOutput?: string;
  steps: SubagentStep[];
}

export interface DiscoverSubagentsOptions {
  /** Override the Antigravity CLI data dir (tests use a temp fixture). */
  root?: string;
  now?: number;
}

interface ParsedInvokeSubagent {
  prompt: string;
  role?: string;
  typeName?: string;
}

interface SummaryRow {
  conversationId: string;
  status: string;
  agentName: string;
  killed: boolean;
  notFullyIdle: boolean;
  stepCount: number;
  lastModifiedAt?: number;
}

interface ChildParentMeta {
  role?: string;
  text?: string;
  at?: number;
}

const TRANSCRIPT_TAIL_BYTES = 600_000;
const TRANSCRIPT_FULL_LIMIT = 1_500_000;

const CHILD_META_CACHE = new Map<string, ChildParentMeta | undefined>();
const LAUNCH_MESSAGE_CACHE = new Map<string, { text?: string; at?: number } | undefined>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  return 0;
}

function collapse(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

export function collapseSubagentText(text: string): string {
  return collapse(text);
}

function pickString(obj: Record<string, unknown>, keys: string[]): string | undefined {
  for (const key of keys) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value;
  }
  return undefined;
}

/** Parse the `rawInput` of an `invoke_subagent` tool call. */
export function parseInvokeSubagentInput(rawInput: unknown): ParsedInvokeSubagent | null {
  if (!isRecord(rawInput)) return null;
  const prompt = pickString(rawInput, ["Prompt", "prompt", "Task", "task", "Message", "message"]);
  const role = pickString(rawInput, ["Role", "role", "Name", "name"]);
  const typeName = pickString(rawInput, ["TypeName", "typeName", "type_name", "AgentType", "agentType", "agent"]);
  if (!prompt && !role && !typeName) return null;
  return {
    prompt: prompt ?? "",
    ...(role ? { role: collapse(role) } : {}),
    ...(typeName ? { typeName: collapse(typeName) } : {}),
  };
}

/**
 * Append a launch record for an `invoke_subagent` call. Returns the same array
 * reference when the launch is unknown or already recorded.
 */
export function addSubagentLaunch(
  launches: SubagentLaunch[],
  toolCallId: string,
  rawInput: unknown,
  startedAt: number,
): SubagentLaunch[] {
  if (!toolCallId) return launches;
  if (launches.some((l) => l.toolCallId === toolCallId)) return launches;
  const parsed = parseInvokeSubagentInput(rawInput);
  if (!parsed) return launches;
  return [...launches, { toolCallId, startedAt, ...parsed }];
}

export function summarizeToolIntent(args: unknown): string | undefined {
  if (!isRecord(args)) return undefined;
  const raw = pickString(args, [
    "toolSummary",
    "description",
    "Description",
    "intent",
    "title",
    "query",
    "Prompt",
    "CommandLine",
    "command",
    "file_path",
    "Path",
    "AbsolutePath",
    "TargetFile",
    "PathTo",
    "SearchDirectory",
  ]);
  if (!raw) return undefined;
  const text = collapse(raw);
  return text.length > 160 ? `${text.slice(0, 157)}…` : text;
}

function parseTimestamp(value: unknown): number | undefined {
  if (typeof value !== "string" || !value.trim()) return undefined;
  const normalized = value
    .trim()
    .replace(" ", "T")
    .replace(/(\.\d{3})\d+/, "$1");
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function dirBirthMs(path: string): number | undefined {
  try {
    const stat = statSync(path);
    if (Number.isFinite(stat.birthtimeMs) && stat.birthtimeMs > 0) return stat.birthtimeMs;
    return stat.mtimeMs;
  } catch {
    return undefined;
  }
}

function readTranscriptSteps(
  root: string,
  childId: string,
): { steps: SubagentStep[]; mtimeMs?: number } {
  const file = join(root, "brain", childId, ".system_generated", "logs", "transcript_full.jsonl");
  if (!existsSync(file)) return { steps: [] };
  let text: string;
  let mtimeMs: number | undefined;
  try {
    const stat = statSync(file);
    mtimeMs = stat.mtimeMs;
    if (stat.size > TRANSCRIPT_FULL_LIMIT) {
      const buf = readFileSync(file);
      const start = Math.max(0, buf.length - TRANSCRIPT_TAIL_BYTES);
      const slice = buf.subarray(start).toString("utf8");
      const firstNewline = slice.indexOf("\n");
      text = firstNewline >= 0 ? slice.slice(firstNewline + 1) : slice;
    } else {
      text = readFileSync(file, "utf8");
    }
  } catch {
    return { steps: [] };
  }

  const steps: SubagentStep[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    if (!isRecord(parsed)) continue;

    const toolCalls: SubagentToolCall[] = [];
    const rawTools = Array.isArray(parsed.tool_calls) ? parsed.tool_calls : [];
    for (const rawTool of rawTools) {
      if (!isRecord(rawTool)) continue;
      const name = asString(rawTool.name) || "tool";
      const intent = summarizeToolIntent(rawTool.args);
      toolCalls.push(intent ? { name, intent } : { name });
    }

    const thinking = asString(parsed.thinking);
    const step: SubagentStep = {
      index: typeof parsed.step_index === "number" ? parsed.step_index : steps.length,
      source: asString(parsed.source),
      type: asString(parsed.type),
      status: asString(parsed.status),
      at: parseTimestamp(parsed.created_at) ?? 0,
      text: asString(parsed.content),
      ...(thinking ? { thinking } : {}),
      ...(typeof parsed.model === "string" && parsed.model ? { model: parsed.model } : {}),
      toolCalls,
    };
    steps.push(step);
  }
  steps.sort((a, b) => a.index - b.index);
  return { steps, mtimeMs };
}

function toSummaryRow(value: unknown): SummaryRow | null {
  if (!isRecord(value)) return null;
  const conversationId = asString(value.conversation_id);
  if (!conversationId) return null;
  return {
    conversationId,
    status: asString(value.status),
    agentName: asString(value.agent_name),
    killed: asNumber(value.killed) !== 0,
    notFullyIdle: asNumber(value.not_fully_idle) !== 0,
    stepCount: asNumber(value.step_count),
    lastModifiedAt: parseTimestamp(value.last_modified_time),
  };
}

function readParentChildMeta(
  root: string,
  parentConversationId: string,
  childId: string,
): ChildParentMeta | undefined {
  const key = `${root}|${parentConversationId}|${childId}`;
  if (CHILD_META_CACHE.has(key)) return CHILD_META_CACHE.get(key);

  let meta: ChildParentMeta | undefined;
  const dir = join(root, "brain", parentConversationId, ".system_generated", "messages");
  try {
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".json") || name === "read.json") continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(readFileSync(join(dir, name), "utf8"));
      } catch {
        continue;
      }
      if (!isRecord(parsed) || parsed.sender !== childId) continue;
      const renderDetails = isRecord(parsed.renderDetails) ? parsed.renderDetails : undefined;
      const title = renderDetails ? asString(renderDetails.messageTitle) : "";
      const roleMatch = /^Message from (.+?)(?: \([^)]*\))?$/.exec(title);
      if (roleMatch?.[1] && !meta?.role) {
        meta = { ...(meta ?? {}), role: roleMatch[1].trim() };
      }
      const content = asString(parsed.content);
      if (content.trim()) {
        const at = parseTimestamp(parsed.timestamp) ?? 0;
        if (meta?.at === undefined || at >= meta.at) {
          meta = { ...(meta ?? {}), text: content.trim(), at };
        }
      }
    }
  } catch {
    // No messages directory — historical child without parent notes.
  }

  if (CHILD_META_CACHE.size > 2000) CHILD_META_CACHE.clear();
  CHILD_META_CACHE.set(key, meta);
  return meta;
}

function readChildLaunchMessage(
  root: string,
  childId: string,
  parentConversationId: string,
): { text?: string; at?: number } | undefined {
  const key = `${root}|${childId}|${parentConversationId}`;
  if (LAUNCH_MESSAGE_CACHE.has(key)) return LAUNCH_MESSAGE_CACHE.get(key);

  let result: { text?: string; at?: number } | undefined;
  const dir = join(root, "brain", childId, ".system_generated", "messages");
  try {
    for (const name of readdirSync(dir)) {
      if (!name.endsWith(".json") || name === "read.json") continue;
      let parsed: unknown;
      try {
        parsed = JSON.parse(readFileSync(join(dir, name), "utf8"));
      } catch {
        continue;
      }
      if (!isRecord(parsed) || parsed.sender !== parentConversationId) continue;
      const content = asString(parsed.content).trim();
      if (!content) continue;
      const at = parseTimestamp(parsed.timestamp) ?? Number.POSITIVE_INFINITY;
      if (!result || at < (result.at ?? Number.POSITIVE_INFINITY)) {
        result = { text: content, at: Number.isFinite(at) ? at : undefined };
      }
    }
  } catch {
    // Child brain messages not written yet.
  }

  if (LAUNCH_MESSAGE_CACHE.size > 2000) LAUNCH_MESSAGE_CACHE.clear();
  LAUNCH_MESSAGE_CACHE.set(key, result);
  return result;
}

function extractPromptFromSystemStep(step: SubagentStep | undefined): string | undefined {
  if (!step || !step.text) return undefined;
  const match = /content=([\s\S]+?)(?:\n<\/SYSTEM_MESSAGE>|$)/.exec(step.text);
  const raw = match?.[1]?.trim();
  return raw || undefined;
}

function findLastStep(
  steps: SubagentStep[],
  predicate: (step: SubagentStep) => boolean,
): SubagentStep | undefined {
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i]!;
    if (predicate(step)) return step;
  }
  return undefined;
}

function deriveCurrentTool(
  steps: SubagentStep[],
  status: SubagentStatus,
  now: number,
): SubagentCurrentTool | undefined {
  if (status !== "running" || steps.length === 0) return undefined;
  const last = steps[steps.length - 1]!;
  if (last.toolCalls.length > 0) {
    const call = last.toolCalls[last.toolCalls.length - 1]!;
    return {
      name: call.name,
      ...(call.intent ? { intent: call.intent } : {}),
      ...(last.at > 0 ? { ageMs: Math.max(0, now - last.at) } : {}),
    };
  }
  if (last.type === "GENERIC" && last.status === "RUNNING") {
    const prior = findLastStep(steps.slice(0, -1), (s) => s.toolCalls.length > 0);
    const priorCall = prior?.toolCalls[prior.toolCalls.length - 1];
    const description = /Task Description:\s*([^\n]+)/.exec(last.text)?.[1]?.trim();
    const firstLine = last.text
      .split("\n")
      .map((line) => line.trim())
      .find(Boolean);
    const intent = description ?? priorCall?.intent ?? firstLine;
    return {
      name: priorCall?.name ?? "task",
      ...(intent ? { intent } : {}),
      ...(last.at > 0 ? { ageMs: Math.max(0, now - last.at) } : {}),
    };
  }
  return undefined;
}

/**
 * Discover subagents spawned by `masterSessionId` and return them in tree
 * order (direct child, its children, next sibling...). Empty when the local
 * store is missing or the session has no children.
 */
export function discoverSubagents(
  masterSessionId: string,
  launches: SubagentLaunch[],
  options: DiscoverSubagentsOptions = {},
): SubagentEntry[] {
  if (!masterSessionId) return [];
  const root = options.root ?? join(homedir(), ".gemini", "antigravity-cli");
  const now = options.now ?? Date.now();
  const dbPath = join(root, "conversation_summaries.db");
  if (!existsSync(dbPath)) return [];

  let db: Database;
  try {
    db = new Database(dbPath, { readonly: true });
  } catch {
    return [];
  }

  try {
    const rowsByParent = new Map<string, SummaryRow[]>();
    const fetchChildren = (parentId: string): SummaryRow[] => {
      const cached = rowsByParent.get(parentId);
      if (cached) return cached;
      const raw = db
        .query(
          `select conversation_id, status, agent_name, killed, not_fully_idle, step_count, last_modified_time
           from conversation_summaries
           where parent_conversation_id = ?
           order by rowid`,
        )
        .all(parentId) as unknown[];
      const rows: SummaryRow[] = [];
      for (const value of raw) {
        const row = toSummaryRow(value);
        if (row) rows.push(row);
      }
      rowsByParent.set(parentId, rows);
      return rows;
    };

    interface TreeNode {
      row: SummaryRow;
      parentId: string;
      depth: number;
    }
    const nodes: TreeNode[] = [];
    const queue: TreeNode[] = fetchChildren(masterSessionId).map((row) => ({
      row,
      parentId: masterSessionId,
      depth: 1,
    }));
    const seen = new Set<string>();
    while (queue.length > 0) {
      const node = queue.shift()!;
      if (seen.has(node.row.conversationId)) continue;
      seen.add(node.row.conversationId);
      nodes.push(node);
      for (const child of fetchChildren(node.row.conversationId)) {
        queue.push({ row: child, parentId: node.row.conversationId, depth: node.depth + 1 });
      }
    }
    if (nodes.length === 0) return [];

    // Match `invoke_subagent` launches from the master ACP stream to direct
    // children (oldest launch ↔ oldest child row, preferring the agent type).
    const sortedLaunches = [...launches].sort((a, b) => a.startedAt - b.startedAt);
    const usedLaunches = new Set<number>();
    const launchByChild = new Map<string, SubagentLaunch>();
    for (const node of nodes) {
      if (node.parentId !== masterSessionId) continue;
      const agentName = node.row.agentName.toLowerCase();
      let matchIdx = -1;
      for (let i = 0; i < sortedLaunches.length; i++) {
        if (usedLaunches.has(i)) continue;
        const launch = sortedLaunches[i]!;
        const launchType = launch.typeName?.toLowerCase() ?? "";
        if (launchType && agentName && launchType !== agentName) continue;
        matchIdx = i;
        break;
      }
      if (matchIdx >= 0) {
        usedLaunches.add(matchIdx);
        launchByChild.set(node.row.conversationId, sortedLaunches[matchIdx]!);
      }
    }

    const entries: SubagentEntry[] = [];
    for (const node of nodes) {
      const { row, parentId, depth } = node;
      const launch = launchByChild.get(row.conversationId);
      const { steps, mtimeMs } = readTranscriptSteps(root, row.conversationId);

      const running = !row.killed && (/RUNNING/i.test(row.status) || row.notFullyIdle);
      let status: SubagentStatus;
      if (row.killed) status = "aborted";
      else if (running) status = "running";
      else if (/FAILED|ERROR|CANCEL/i.test(row.status)) status = "failed";
      else if (steps.length === 0 && row.stepCount === 0) status = "pending";
      else status = "done";

      const meta = launch ? undefined : readParentChildMeta(root, parentId, row.conversationId);
      const launchMessage = launch?.prompt
        ? undefined
        : readChildLaunchMessage(root, row.conversationId, parentId);
      const task =
        launch?.prompt || launchMessage?.text || extractPromptFromSystemStep(steps[0]) || "";
      const name =
        launch?.role || meta?.role || row.agentName || `subagent ${row.conversationId.slice(0, 8)}`;

      const brainDir = join(root, "brain", row.conversationId);
      const startedAt =
        launch?.startedAt ??
        launchMessage?.at ??
        steps[0]?.at ??
        dirBirthMs(brainDir) ??
        row.lastModifiedAt ??
        now;

      const lastStepAt = steps.length > 0 ? steps[steps.length - 1]!.at : 0;
      const lastActiveAt = Math.max(lastStepAt, row.lastModifiedAt ?? 0, mtimeMs ?? 0);
      const settled = status === "done" || status === "failed" || status === "aborted";
      const endedAt = settled ? Math.max(startedAt, lastActiveAt || now) : undefined;

      let latestOutput =
        findLastStep(steps, (s) => s.type === "PLANNER_RESPONSE" && Boolean(s.text.trim()))?.text.trim() ??
        undefined;
      if (!latestOutput && settled && meta?.text) latestOutput = meta.text;

      const toolCount = steps.reduce((sum, step) => sum + step.toolCalls.length, 0);
      const model = findLastStep(steps, (s) => Boolean(s.model))?.model;
      const currentTool = deriveCurrentTool(steps, status, now);

      entries.push({
        id: row.conversationId,
        parentId,
        depth,
        name,
        agentType: row.agentName,
        task,
        status,
        startedAt,
        ...(endedAt !== undefined ? { endedAt } : {}),
        ...(model ? { model } : {}),
        toolCount,
        stepCount: Math.max(row.stepCount, steps.length),
        ...(currentTool ? { currentTool } : {}),
        ...(latestOutput ? { latestOutput } : {}),
        steps,
      });
    }

    // Tree order: direct children sorted by start time, each followed by its subtree.
    const childrenByParent = new Map<string, SubagentEntry[]>();
    for (const entry of entries) {
      const list = childrenByParent.get(entry.parentId) ?? [];
      list.push(entry);
      childrenByParent.set(entry.parentId, list);
    }
    for (const list of childrenByParent.values()) {
      list.sort((a, b) => a.startedAt - b.startedAt);
    }
    const ordered: SubagentEntry[] = [];
    const walk = (parentId: string): void => {
      for (const child of childrenByParent.get(parentId) ?? []) {
        ordered.push(child);
        walk(child.id);
      }
    };
    walk(masterSessionId);
    return ordered;
  } finally {
    try {
      db.close();
    } catch {
      // ignore close errors
    }
  }
}
