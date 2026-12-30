/**
 * View builders for the Agent Hub (master + subagent roster) and the pinned
 * subagents HUD above the composer. Mirrors OMP's Agent Hub: a tree picker
 * with live status/activity, plus a HUD strip that opens it.
 */
import type { SubagentEntry, SubagentStatus, SubagentStep } from "../subagents.ts";
import type { TspNode, TspNodeProps } from "../tsp/types.ts";
import type { PickerItemData } from "./overlays.ts";

export interface AgentHubMasterInfo {
  sessionId: string;
  cwd?: string;
  modelLabel: string;
  modeLabel?: string;
  busy: boolean;
  workingLabel: string;
  turnStartedAt: number | null;
  toolCount?: number;
}

interface SubagentCounts {
  running: number;
  pending: number;
  done: number;
  failed: number;
  aborted: number;
}

const STATUS_TONE: Record<SubagentStatus, string> = {
  running: "accent",
  pending: "muted",
  done: "success",
  failed: "error",
  aborted: "warning",
};

function statusLabel(status: SubagentStatus): string {
  switch (status) {
    case "running":
      return "running";
    case "pending":
      return "pending";
    case "done":
      return "done";
    case "failed":
      return "failed";
    case "aborted":
      return "aborted";
  }
}

function countAgents(entries: SubagentEntry[]): SubagentCounts {
  const counts: SubagentCounts = { running: 0, pending: 0, done: 0, failed: 0, aborted: 0 };
  for (const entry of entries) counts[entry.status] += 1;
  return counts;
}

function clipText(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  return `${clean.slice(0, Math.max(0, max - 1))}…`;
}

function clipBlock(text: string, max: number): string {
  const trimmed = text.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max)}…`;
}

export function formatSubagentDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  if (totalSeconds < 60) return `${totalSeconds}s`;
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`;
}

function agentDurationMs(entry: SubagentEntry, now: number): number {
  const end = entry.status === "running" || entry.status === "pending" ? now : (entry.endedAt ?? now);
  return Math.max(0, end - entry.startedAt);
}

function agentActivityLine(entry: SubagentEntry): string {
  if (entry.status === "running" && entry.currentTool) {
    return `${entry.currentTool.name}${entry.currentTool.intent ? ` · ${entry.currentTool.intent}` : ""}`;
  }
  if (entry.status === "running" || entry.status === "pending") {
    if (entry.latestOutput) return clipText(entry.latestOutput, 100);
    if (entry.task) return clipText(entry.task, 100);
    return "working…";
  }
  if (entry.task) return clipText(entry.task, 110);
  if (entry.latestOutput) return clipText(entry.latestOutput, 110);
  return statusLabel(entry.status);
}

/** Roster rows for the Agent Hub picker: Master at depth 0, subagents below. */
export function buildAgentHubItems(
  entries: SubagentEntry[],
  master: AgentHubMasterInfo,
  now: number,
): PickerItemData[] {
  const counts = countAgents(entries);
  const active = counts.running + counts.pending;

  const masterFacts: Record<string, unknown> = {};
  if (master.toolCount !== undefined) masterFacts.tools = master.toolCount;
  if (master.busy && master.turnStartedAt !== null) {
    masterFacts.time = Math.max(0, now - master.turnStartedAt);
  }

  const masterDetail = master.busy
    ? master.workingLabel || "Working"
    : entries.length > 0
      ? `${entries.length} subagent${entries.length === 1 ? "" : "s"} · ${active} running`
      : "Idle — no subagents yet";

  const items: PickerItemData[] = [
    {
      id: "master",
      label: "Master",
      detail: masterDetail,
      icon: "model",
      badges: [
        { text: "master", tone: "accent" },
        ...(master.busy ? [{ text: "working", tone: "info" }] : []),
      ],
      ...(Object.keys(masterFacts).length > 0 ? { facts: masterFacts } : {}),
      depth: 0,
    },
  ];

  for (const entry of entries) {
    const badges: PickerItemData["badges"] = [
      { text: statusLabel(entry.status), tone: STATUS_TONE[entry.status] },
    ];
    if (entry.agentType && entry.agentType !== entry.name) {
      badges.push({ text: entry.agentType, tone: "muted" });
    }
    items.push({
      id: entry.id,
      label: entry.name,
      detail: agentActivityLine(entry),
      icon: "agents",
      badges,
      facts: { tools: entry.toolCount, time: agentDurationMs(entry, now) },
      depth: entry.depth,
      ...(entry.status === "failed"
        ? { tone: "error" }
        : entry.status === "aborted"
          ? { tone: "warning" }
          : {}),
    });
  }
  return items;
}

/** Preview pane content for the Agent Hub: Master summary or the selected agent. */
export function buildAgentPreviewNodes(args: {
  selectedId: string | null;
  entries: SubagentEntry[];
  master: AgentHubMasterInfo;
  now: number;
  expanded: boolean;
}): TspNode[] {
  const { selectedId, entries, master, now, expanded } = args;

  if (!selectedId || selectedId === "master") {
    const counts = countAgents(entries);
    const active = counts.running + counts.pending;
    const kvItems = [
      { k: "Session", v: master.sessionId || "—" },
      { k: "Model", v: master.modelLabel || "—" },
      ...(master.modeLabel ? [{ k: "Mode", v: master.modeLabel }] : []),
      { k: "Status", v: master.busy ? master.workingLabel || "Working" : "Idle" },
      {
        k: "Subagents",
        v:
          entries.length === 0
            ? "None yet"
            : `${entries.length} · ${active} running${counts.failed > 0 ? ` · ${counts.failed} failed` : ""}`,
      },
      ...(master.cwd ? [{ k: "Workspace", v: master.cwd }] : []),
    ];
    const nodes: TspNode[] = [
      { id: "layer.agents.pv.kv", k: "kv", p: { key: "pv-kv", items: kvItems } },
    ];
    if (entries.length === 0) {
      nodes.push({
        id: "layer.agents.pv.empty",
        k: "md",
        p: {
          key: "pv-empty",
          text: "No subagents yet. When the master delegates work with `invoke_subagent`, each worker appears here with live status, task and tool activity.",
        },
      });
    } else {
      const lines = entries.map((entry) => {
        const kind = entry.agentType ? ` \`${entry.agentType}\`` : "";
        const task = entry.task ? ` · ${clipText(entry.task, 80)}` : "";
        return `- **${entry.name}**${kind} — ${statusLabel(entry.status)}${task}`;
      });
      nodes.push({
        id: "layer.agents.pv.list",
        k: "md",
        p: { key: "pv-list", text: `**Subagents**\n\n${lines.join("\n")}` },
      });
    }
    return nodes;
  }

  const entry = entries.find((e) => e.id === selectedId);
  if (!entry) return [];

  const kvItems = [
    { k: "Status", v: statusLabel(entry.status) },
    { k: "Agent", v: entry.agentType || entry.name },
    ...(entry.model ? [{ k: "Model", v: entry.model }] : []),
    { k: "Tools", v: String(entry.toolCount) },
    { k: "Steps", v: String(entry.stepCount) },
    { k: "Duration", v: formatSubagentDuration(agentDurationMs(entry, now)) },
  ];
  const nodes: TspNode[] = [
    { id: "layer.agents.pv.kv", k: "kv", p: { key: "pv-kv", items: kvItems } },
  ];

  if (entry.task) {
    nodes.push({
      id: "layer.agents.pv.task",
      k: "md",
      p: {
        key: "pv-task",
        text: `**Task**\n\n${expanded ? entry.task : clipBlock(entry.task, 1200)}`,
      },
    });
  }

  if (entry.status === "running" && entry.currentTool) {
    const call = entry.currentTool;
    nodes.push({
      id: "layer.agents.pv.activity",
      k: "md",
      p: {
        key: "pv-activity",
        text: `**Current activity**\n\n\`${call.name}\`${call.intent ? ` — ${call.intent}` : ""}`,
      },
    });
  }

  if (entry.latestOutput) {
    nodes.push({
      id: "layer.agents.pv.output",
      k: "md",
      p: {
        key: "pv-output",
        text: `**Latest output**\n\n${expanded ? clipBlock(entry.latestOutput, 8000) : clipBlock(entry.latestOutput, 1400)}`,
      },
    });
  }

  const recent = expanded ? entry.steps : entry.steps.slice(-6);
  if (recent.length > 0) {
    const lines = recent.map((step) => {
      const kind = step.type || step.source || "step";
      const tools = step.toolCalls
        .map((call) => `${call.name}${call.intent ? ` (${call.intent})` : ""}`)
        .join(", ");
      const body = clipText(
        step.text || step.thinking || tools || "…",
        expanded ? 600 : 120,
      );
      return `- **#${step.index}** \`${kind}\` · ${step.status || "—"} — ${body}`;
    });
    nodes.push({
      id: "layer.agents.pv.steps",
      k: "md",
      p: {
        key: "pv-steps",
        text: `**Transcript${expanded ? ` (${entry.steps.length} steps)` : " · last steps"}**${expanded ? "" : " · Enter to expand"}\n\n${lines.join("\n")}`,
      },
    });
  } else if (!entry.task) {
    nodes.push({
      id: "layer.agents.pv.waiting",
      k: "md",
      p: { key: "pv-waiting", text: "Waiting for the first step…" },
    });
  }

  return nodes;
}

// ---------------------------------------------------------------------------
// Advanced Agent Hub: status filters, unified activity log, copy helpers
// ---------------------------------------------------------------------------

export const AGENT_STATUS_FILTERS = ["all", "running", "done", "failed"] as const;
export type AgentStatusFilter = (typeof AGENT_STATUS_FILTERS)[number];

export const ACTIVITY_KIND_FILTERS = ["all", "tool", "text", "thought", "status"] as const;
export type AgentActivityKind = Exclude<(typeof ACTIVITY_KIND_FILTERS)[number], "all">;
export type AgentActivityKindFilter = (typeof ACTIVITY_KIND_FILTERS)[number];

export interface AgentActivityEntry {
  id: string;
  agentId: string;
  agentName: string;
  agentType?: string;
  kind: AgentActivityKind;
  at: number;
  label: string;
  detail: string;
  body: string;
  stepIndex?: number;
  toolName?: string;
}

export function filterSubagentsByStatus(
  entries: SubagentEntry[],
  filter: AgentStatusFilter,
): SubagentEntry[] {
  if (filter === "all") return entries;
  return entries.filter((entry) => entry.status === filter);
}

export function filterAgentActivity(
  activity: AgentActivityEntry[],
  filter: AgentActivityKindFilter,
): AgentActivityEntry[] {
  if (filter === "all") return activity;
  return activity.filter((item) => item.kind === filter);
}

function activityStepBody(
  entry: SubagentEntry,
  step: SubagentStep,
  extra: string[],
): string {
  const lines = [
    `Agent: ${entry.name}${entry.agentType ? ` (${entry.agentType})` : ""}`,
    `Step #${step.index} · ${step.type || step.source || "step"} · ${step.status || "—"}`,
    `Time: ${new Date(step.at).toISOString()}`,
  ];
  if (step.model) lines.push(`Model: ${step.model}`);
  lines.push(...extra);
  return lines.join("\n");
}

/**
 * Build the merged activity log across the master and every subagent:
 * tool calls, text/thought steps, terminal status events and live tools.
 * Newest first; capped to keep the picker responsive.
 */
export function buildAgentActivity(
  entries: SubagentEntry[],
  master: AgentHubMasterInfo,
  now: number,
  limit = 200,
): AgentActivityEntry[] {
  const events: AgentActivityEntry[] = [];

  if (master.busy) {
    const at = master.turnStartedAt ?? now;
    events.push({
      id: "master:status",
      agentId: "master",
      agentName: "Master",
      kind: "status",
      at,
      label: "Master · working",
      detail: master.workingLabel || "Working",
      body: [
        `Agent: Master`,
        `Session: ${master.sessionId || "—"}`,
        `Model: ${master.modelLabel || "—"}`,
        `Status: ${master.workingLabel || "Working"}`,
        ...(master.cwd ? [`Workspace: ${master.cwd}`] : []),
      ].join("\n"),
    });
  }

  for (const entry of entries) {
    const agentTag = entry.agentType ? ` (${entry.agentType})` : "";
    const seenTools = new Set<string>();

    for (const step of entry.steps) {
      for (let callIdx = 0; callIdx < step.toolCalls.length; callIdx++) {
        const call = step.toolCalls[callIdx]!;
        const toolKey = `${call.name}:${call.intent ?? ""}`;
        seenTools.add(toolKey);
        events.push({
          id: `${entry.id}-${step.index}-tool-${callIdx}`,
          agentId: entry.id,
          agentName: entry.name,
          ...(entry.agentType ? { agentType: entry.agentType } : {}),
          kind: "tool",
          at: step.at,
          label: `${entry.name} · ${call.name}`,
          detail: call.intent || clipText(entry.task, 100),
          body: activityStepBody(entry, step, [
            `Tool: ${call.name}`,
            ...(call.intent ? [`Intent: ${call.intent}`] : []),
          ]),
          stepIndex: step.index,
          toolName: call.name,
        });
      }
      if (step.thinking && step.thinking.trim()) {
        events.push({
          id: `${entry.id}-${step.index}-thought`,
          agentId: entry.id,
          agentName: entry.name,
          ...(entry.agentType ? { agentType: entry.agentType } : {}),
          kind: "thought",
          at: step.at,
          label: `${entry.name} · thought`,
          detail: clipText(step.thinking, 120),
          body: activityStepBody(entry, step, ["Thought:", step.thinking]),
          stepIndex: step.index,
        });
      }
      if (step.text && step.text.trim()) {
        events.push({
          id: `${entry.id}-${step.index}-text`,
          agentId: entry.id,
          agentName: entry.name,
          ...(entry.agentType ? { agentType: entry.agentType } : {}),
          kind: "text",
          at: step.at,
          label: `${entry.name} · text`,
          detail: clipText(step.text, 120),
          body: activityStepBody(entry, step, ["Text:", step.text]),
          stepIndex: step.index,
        });
      }
    }

    if (entry.status === "done" || entry.status === "failed" || entry.status === "aborted") {
      const at = entry.endedAt ?? entry.startedAt;
      events.push({
        id: `${entry.id}-status`,
        agentId: entry.id,
        agentName: entry.name,
        ...(entry.agentType ? { agentType: entry.agentType } : {}),
        kind: "status",
        at,
        label: `${entry.name} · ${statusLabel(entry.status)}`,
        detail: clipText(entry.latestOutput || entry.task || statusLabel(entry.status), 120),
        body: [
          `Agent: ${entry.name}${agentTag}`,
          `Status: ${statusLabel(entry.status)}`,
          `Task: ${entry.task || "—"}`,
          ...(entry.latestOutput ? [`\nLatest output:\n${entry.latestOutput}`] : []),
        ].join("\n"),
      });
    }

    if ((entry.status === "running" || entry.status === "pending") && entry.currentTool) {
      const call = entry.currentTool;
      const toolKey = `${call.name}:${call.intent ?? ""}`;
      if (!seenTools.has(toolKey)) {
        const at = now - Math.max(0, call.ageMs ?? 0);
        events.push({
          id: `${entry.id}-current-tool`,
          agentId: entry.id,
          agentName: entry.name,
          ...(entry.agentType ? { agentType: entry.agentType } : {}),
          kind: "tool",
          at,
          label: `${entry.name} · ${call.name}`,
          detail: call.intent || clipText(entry.task, 100),
          body: [
            `Agent: ${entry.name}${agentTag}`,
            `Status: ${statusLabel(entry.status)}`,
            `Tool: ${call.name} (running)`,
            ...(call.intent ? [`Intent: ${call.intent}`] : []),
            ...(call.ageMs !== undefined
              ? [`Running for: ${formatSubagentDuration(call.ageMs)}`]
              : []),
          ].join("\n"),
          toolName: call.name,
        });
      }
    }
  }

  events.sort((a, b) => {
    const byTime = b.at - a.at;
    if (byTime !== 0) return byTime;
    return a.id.localeCompare(b.id);
  });
  return events.slice(0, limit);
}

const ACTIVITY_ICON: Record<AgentActivityKind, string> = {
  tool: "tools",
  text: "action",
  thought: "memory",
  status: "circle-dot",
};

const ACTIVITY_TONE: Record<AgentActivityKind, string> = {
  tool: "accent",
  text: "info",
  thought: "muted",
  status: "success",
};

export function buildAgentActivityItems(
  activity: AgentActivityEntry[],
  now: number,
): PickerItemData[] {
  return activity.map((item) => ({
    id: item.id,
    label: item.label,
    detail: item.detail,
    icon: ACTIVITY_ICON[item.kind],
    badges: [{ text: item.kind, tone: ACTIVITY_TONE[item.kind] }],
    facts: { when: Math.max(0, now - item.at) },
    title: new Date(item.at).toISOString(),
    ...(item.kind === "status" && /failed|aborted/.test(item.label) ? { tone: "warning" } : {}),
  }));
}

export function buildActivityPreviewNodes(args: {
  selectedId: string | null;
  activity: AgentActivityEntry[];
  entries: SubagentEntry[];
  now: number;
  expanded: boolean;
}): TspNode[] {
  const { selectedId, activity, entries, now, expanded } = args;
  if (!selectedId) return [];
  const item = activity.find((a) => a.id === selectedId);
  if (!item) return [];
  const entry = entries.find((e) => e.id === item.agentId);
  const kvItems = [
    { k: "Agent", v: `${item.agentName}${item.agentType ? ` (${item.agentType})` : ""}` },
    { k: "Kind", v: item.kind },
    { k: "When", v: `${formatSubagentDuration(Math.max(0, now - item.at))} ago` },
    ...(entry ? [{ k: "Status", v: statusLabel(entry.status) }] : []),
    ...(entry?.model ? [{ k: "Model", v: entry.model }] : []),
    ...(item.stepIndex !== undefined ? [{ k: "Step", v: `#${item.stepIndex}` }] : []),
  ];
  const nodes: TspNode[] = [
    { id: "layer.agents.pv.activity.kv", k: "kv", p: { key: "pv-activity-kv", items: kvItems } },
    {
      id: "layer.agents.pv.activity.body",
      k: "md",
      p: {
        key: "pv-activity-body",
        text: `**${item.label}**\n\n${expanded ? clipBlock(item.body, 12000) : clipBlock(item.body, 3000)}`,
      },
    },
    ...(entry?.task
      ? [
          {
            id: "layer.agents.pv.activity.task",
            k: "md",
            p: {
              key: "pv-activity-task",
              text: `**Task**\n\n${clipBlock(entry.task, 1200)}`,
            },
          } satisfies TspNode,
        ]
      : []),
    ...(expanded
      ? []
      : [
          {
            id: "layer.agents.pv.activity.more",
            k: "text",
            p: {
              key: "pv-activity-more",
              spans: [{ t: "Enter: full detail · Ctrl+Y: copy", s: "dim" }],
            },
          } satisfies TspNode,
        ]),
  ];
  return nodes;
}

export function buildAgentTranscriptText(entry: SubagentEntry): string {
  const lines = [
    `Agent: ${entry.name}${entry.agentType ? ` (${entry.agentType})` : ""}`,
    `Status: ${statusLabel(entry.status)}`,
    `Task: ${entry.task || "—"}`,
    ...(entry.model ? [`Model: ${entry.model}`] : []),
    `Tools: ${entry.toolCount} · Steps: ${entry.stepCount}`,
  ];
  if (entry.latestOutput) lines.push(`\nLatest output:\n${entry.latestOutput}`);
  if (entry.steps.length > 0) {
    lines.push("\nTranscript:");
    for (const step of entry.steps) {
      const kind = step.type || step.source || "step";
      lines.push(`#${step.index} [${kind}] ${step.status || "—"} · ${new Date(step.at).toISOString()}`);
      if (step.thinking) lines.push(`  thought: ${step.thinking}`);
      if (step.text) lines.push(`  text: ${step.text}`);
      for (const call of step.toolCalls) {
        lines.push(`  tool: ${call.name}${call.intent ? ` — ${call.intent}` : ""}`);
      }
    }
  }
  return lines.join("\n");
}

export function buildActivityCopyText(item: AgentActivityEntry): string {
  return item.body;
}

export function buildMasterSummaryText(master: AgentHubMasterInfo, entries: SubagentEntry[]): string {
  const lines = [
    `Session: ${master.sessionId || "—"}`,
    `Model: ${master.modelLabel || "—"}`,
    ...(master.modeLabel ? [`Mode: ${master.modeLabel}`] : []),
    `Status: ${master.busy ? master.workingLabel || "Working" : "Idle"}`,
    ...(master.cwd ? [`Workspace: ${master.cwd}`] : []),
    `Subagents: ${entries.length}`,
  ];
  for (const entry of entries) {
    lines.push(`- ${entry.name}${entry.agentType ? ` (${entry.agentType})` : ""} · ${entry.status} · ${clipText(entry.task, 120)}`);
  }
  return lines.join("\n");
}

/** Pinned subagents HUD above the composer; returns null when there are none. */
export function buildSubagentsHud(args: {
  entries: SubagentEntry[];
  now: number;
  hasAgentKind: boolean;
}): TspNode | null {
  const { entries, now, hasAgentKind } = args;
  if (entries.length === 0) return null;
  const counts = countAgents(entries);
  const active = counts.running + counts.pending;

  const label =
    active > 0
      ? `Subagents · ${active} running`
      : counts.failed > 0
        ? `Subagents · ${counts.failed} failed`
        : `Subagents · ${entries.length}`;

  const headerChildren: TspNode[] = [
    {
      id: "dock.agents.head.icon",
      k: "icon",
      p: { key: "icon", name: "agents", ...(active > 0 ? { tone: "accent" } : {}) },
    },
    {
      id: "dock.agents.head.label",
      k: "text",
      p: { key: "label", spans: [{ t: label, s: "strong" }] },
    },
  ];
  if (counts.failed > 0) {
    headerChildren.push({
      id: "dock.agents.head.fail",
      k: "badge",
      p: { key: "fail", text: `${counts.failed} failed`, tone: "error" },
    });
  }
  headerChildren.push(
    { id: "dock.agents.head.fill", k: "spacer", p: { key: "fill", grow: 1 } },
    { id: "dock.agents.head.kbd", k: "kbd", p: { key: "kbd", keys: ["alt", "a"] } },
    { id: "dock.agents.head.chev", k: "icon", p: { key: "chev", name: "chev" } },
  );

  const children: TspNode[] = [
    {
      id: "dock.agents.head",
      k: "row",
      p: {
        key: "agents-head",
        role: "omp.hud",
        align: "center",
        gap: "sm",
        title: "Open Agent Hub  alt+a / ctrl+a",
        actions: { click: "agents.open" },
      },
      c: headerChildren,
    },
  ];

  const live = entries
    .filter((entry) => entry.status === "running" || entry.status === "pending")
    .sort((a, b) => a.startedAt - b.startedAt);
  const settled = entries
    .filter((entry) => entry.status !== "running" && entry.status !== "pending")
    .sort((a, b) => (b.endedAt ?? b.startedAt) - (a.endedAt ?? a.startedAt));
  const visible = [...live, ...settled].slice(0, 3);

  for (const entry of visible) {
    const running = entry.status === "running" || entry.status === "pending";
    const task = clipText(entry.task, 400);
    if (hasAgentKind) {
      const agentProps: TspNodeProps = {
        key: entry.id,
        name: entry.name,
        status: entry.status,
        depth: Math.max(0, Math.min(6, entry.depth - 1)),
        stats: {
          ...(entry.toolCount > 0 ? { tools: entry.toolCount } : {}),
          ...(running
            ? { age: Math.max(0, now - entry.startedAt) }
            : { took: Math.max(0, (entry.endedAt ?? now) - entry.startedAt) }),
        },
        actions: { click: "agents.open" },
        ...(task ? { task } : {}),
        ...(entry.agentType ? { agent: entry.agentType } : {}),
        ...(entry.model ? { model: entry.model } : {}),
        ...(entry.status === "running" && entry.currentTool
          ? {
              tool: {
                name: entry.currentTool.name,
                ...(entry.currentTool.intent ? { intent: entry.currentTool.intent } : {}),
                ...(entry.currentTool.ageMs !== undefined
                  ? { age: entry.currentTool.ageMs }
                  : {}),
              },
            }
          : {}),
      };
      children.push({
        id: `dock.agents.row.${entry.id}`,
        k: "row",
        p: { key: `wrap-${entry.id}`, role: "omp.hud" },
        c: [{ id: `dock.agents.agent.${entry.id}`, k: "agent", p: agentProps }],
      });
    } else {
      children.push({
        id: `dock.agents.row.${entry.id}`,
        k: "row",
        p: {
          key: `fallback-${entry.id}`,
          role: "omp.hud",
          align: "center",
          gap: "sm",
          ...(task ? { title: task } : {}),
          actions: { click: "agents.open" },
        },
        c: [
          { id: `dock.agents.row.${entry.id}.icon`, k: "icon", p: { key: "icon", name: "agents" } },
          { id: `dock.agents.row.${entry.id}.name`, k: "text", p: { key: "name", text: entry.name } },
          {
            id: `dock.agents.row.${entry.id}.status`,
            k: "badge",
            p: { key: "status", text: statusLabel(entry.status), tone: STATUS_TONE[entry.status] },
          },
          {
            id: `dock.agents.row.${entry.id}.time`,
            k: "elapsed",
            p: { key: "time", age: agentDurationMs(entry, now), format: "short" },
          },
        ],
      });
    }
  }

  const extra = entries.length - visible.length;
  if (extra > 0) {
    children.push({
      id: "dock.agents.more",
      k: "row",
      p: {
        key: "agents-more",
        role: "omp.hud",
        align: "center",
        gap: "sm",
        actions: { click: "agents.open" },
      },
      c: [
        {
          id: "dock.agents.more.text",
          k: "text",
          p: { key: "more", spans: [{ t: `… ${extra} more`, s: "muted" }] },
        },
      ],
    });
  }

  return {
    id: "dock.agents",
    k: "col",
    p: { key: "agents-hud", gap: "xs" },
    c: children,
  };
}
