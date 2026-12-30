import { describe, expect, test } from "bun:test";
import type { SubagentEntry } from "../src/subagents.ts";
import {
  buildAgentHubItems,
  buildAgentPreviewNodes,
  buildSubagentsHud,
  formatSubagentDuration,
  type AgentHubMasterInfo,
} from "../src/ui/agents-hub.ts";
import type { TspNode } from "../src/tsp/types.ts";

const NOW = Date.parse("2026-12-30T16:00:30Z");

const master: AgentHubMasterInfo = {
  sessionId: "master-0000",
  cwd: "D:/repo",
  modelLabel: "Gemini Neon (High)",
  modeLabel: "Auto",
  busy: true,
  workingLabel: "Running tool",
  turnStartedAt: NOW - 10_000,
  toolCount: 4,
};

function entry(overrides: Partial<SubagentEntry> & Pick<SubagentEntry, "id">): SubagentEntry {
  return {
    parentId: "master-0000",
    depth: 1,
    name: "Worker",
    agentType: "research",
    task: "Investigate the failing test",
    status: "running",
    startedAt: NOW - 5_000,
    toolCount: 2,
    stepCount: 3,
    steps: [],
    ...overrides,
  };
}

const running = entry({
  id: "child-1",
  name: "Researcher",
  agentType: "research",
  status: "running",
  startedAt: NOW - 8_000,
  toolCount: 3,
  stepCount: 4,
  model: "gemini-4-neon-high",
  currentTool: { name: "run_command", intent: "Sleep 5 seconds", ageMs: 2_000 },
  steps: [
    {
      index: 1,
      source: "MODEL",
      type: "PLANNER_RESPONSE",
      status: "DONE",
      at: NOW - 7_000,
      text: "",
      toolCalls: [{ name: "run_command", intent: "Sleep 5 seconds" }],
      model: "gemini-4-neon-high",
    },
  ],
});

const done = entry({
  id: "child-2",
  name: "Refactorer",
  agentType: "code",
  task: "Refactor the parser",
  status: "done",
  startedAt: NOW - 20_000,
  endedAt: NOW - 4_000,
  toolCount: 1,
  stepCount: 2,
  latestOutput: "Finished: refactored the parser.",
  steps: [
    {
      index: 1,
      source: "MODEL",
      type: "PLANNER_RESPONSE",
      status: "DONE",
      at: NOW - 6_000,
      text: "Finished: refactored the parser.",
      toolCalls: [],
    },
  ],
});

const failed = entry({
  id: "child-3",
  parentId: "child-1",
  depth: 2,
  name: "verify",
  agentType: "verify",
  task: "Check the tests",
  status: "failed",
  startedAt: NOW - 3_000,
  endedAt: NOW - 1_000,
});

describe("Agent Hub builders", () => {
  test("formats durations compactly", () => {
    expect(formatSubagentDuration(4_000)).toBe("4s");
    expect(formatSubagentDuration(72_000)).toBe("1m 12s");
    expect(formatSubagentDuration(3_600_000)).toBe("1h");
  });

  test("roster items place Master first and indent workers by tree depth", () => {
    const items = buildAgentHubItems([running, failed, done], master, NOW);
    expect(items.map((i) => i.id)).toEqual(["master", "child-1", "child-3", "child-2"]);
    expect(items.map((i) => i.depth)).toEqual([0, 1, 2, 1]);

    const masterItem = items[0]!;
    expect(masterItem.label).toBe("Master");
    expect(masterItem.badges?.[0]?.text).toBe("master");
    expect(masterItem.facts).toEqual({ tools: 4, time: 10_000 });

    const runningItem = items[1]!;
    expect(runningItem.label).toBe("Researcher");
    expect(runningItem.detail).toBe("run_command · Sleep 5 seconds");
    expect(runningItem.badges?.map((b) => b.text)).toEqual(["running", "research"]);
    expect(runningItem.facts).toEqual({ tools: 3, time: 8_000 });

    const doneItem = items[3]!;
    expect(doneItem.label).toBe("Refactorer");
    expect(doneItem.detail).toBe("Refactor the parser");
    expect(doneItem.tone).toBeUndefined();
    expect(doneItem.facts).toEqual({ tools: 1, time: 16_000 });

    const failedItem = items[2]!;
    expect(failedItem.tone).toBe("error");
    expect(failedItem.badges?.[0]).toEqual({ text: "failed", tone: "error" });
  });

  test("preview for a running worker shows task, activity, output and transcript", () => {
    const nodes = buildAgentPreviewNodes({
      selectedId: running.id,
      entries: [running, failed, done],
      master,
      now: NOW,
      expanded: false,
    });
    const kv = nodes.find((n) => n.id === "layer.agents.pv.kv");
    expect(JSON.stringify(kv?.p?.items)).toContain("gemini-4-neon-high");
    const task = nodes.find((n) => n.id === "layer.agents.pv.task");
    expect(String(task?.p?.text)).toContain("Investigate the failing test");
    const activity = nodes.find((n) => n.id === "layer.agents.pv.activity");
    expect(String(activity?.p?.text)).toContain("run_command");
    expect(String(activity?.p?.text)).toContain("Sleep 5 seconds");
    const steps = nodes.find((n) => n.id === "layer.agents.pv.steps");
    expect(String(steps?.p?.text)).toContain("#1");
    expect(String(steps?.p?.text)).toContain("run_command");
    expect(nodes.some((n) => n.id === "layer.agents.pv.output")).toBe(false);
  });

  test("preview for a settled worker includes latest output and omits current activity", () => {
    const nodes = buildAgentPreviewNodes({
      selectedId: done.id,
      entries: [running, done],
      master,
      now: NOW,
      expanded: true,
    });
    expect(nodes.some((n) => n.id === "layer.agents.pv.activity")).toBe(false);
    const output = nodes.find((n) => n.id === "layer.agents.pv.output");
    expect(String(output?.p?.text)).toContain("Finished: refactored the parser.");
  });

  test("preview falls back to the Master summary for master selection", () => {
    const nodes = buildAgentPreviewNodes({
      selectedId: "master",
      entries: [running, done],
      master,
      now: NOW,
      expanded: false,
    });
    const kv = nodes[0];
    expect(kv?.id).toBe("layer.agents.pv.kv");
    expect(JSON.stringify(kv?.p?.items)).toContain("master-0000");
    const list = nodes.find((n) => n.id === "layer.agents.pv.list");
    expect(String(list?.p?.text)).toContain("**Researcher**");
    expect(String(list?.p?.text)).toContain("**Refactorer**");
  });

  test("HUD is hidden with no subagents and shows master-workforce rows otherwise", () => {
    expect(buildSubagentsHud({ entries: [], now: NOW, hasAgentKind: true })).toBeNull();

    const hud = buildSubagentsHud({
      entries: [running, failed, done],
      now: NOW,
      hasAgentKind: true,
    });
    expect(hud?.id).toBe("dock.agents");
    expect(hud?.k).toBe("col");
    const children = hud?.c ?? [];
    const head = children.find((n) => n.id === "dock.agents.head");
    expect(head?.k).toBe("row");
    expect(head?.p?.role).toBe("omp.hud");
    expect(head?.p?.actions).toEqual({ click: "agents.open" });
    expect(JSON.stringify(head?.c)).toContain("Subagents · 1 running");

    const wrappers = children.filter((n) => n.id.startsWith("dock.agents.row."));
    expect(wrappers).toHaveLength(3);
    // HUD priority: live agents first (running, then pending), settled after.
    expect(wrappers[0]?.id).toBe(`dock.agents.row.${running.id}`);
    expect(wrappers[2]?.id).toBe(`dock.agents.row.${done.id}`);

    const agentNode = wrappers[0]?.c?.[0];
    expect(agentNode?.k).toBe("agent");
    expect(agentNode?.p?.name).toBe("Researcher");
    expect(agentNode?.p?.status).toBe("running");
    expect(agentNode?.p?.depth).toBe(0); // direct child = HUD depth 0
    expect(agentNode?.p?.stats).toEqual({ tools: 3, age: 8_000 });
    expect(agentNode?.p?.tool).toEqual({
      name: "run_command",
      intent: "Sleep 5 seconds",
      age: 2_000,
    });

    const doneNode = wrappers[2]?.c?.[0];
    expect(doneNode?.p?.stats).toEqual({ tools: 1, took: 16_000 });
  });

  test("HUD caps visible rows at three and adds a more row", () => {
    const extras = [1, 2, 3, 4].map((n) =>
      entry({ id: `extra-${n}`, name: `Worker ${n}`, status: "done", endedAt: NOW }),
    );
    const hud = buildSubagentsHud({ entries: extras, now: NOW, hasAgentKind: true });
    const children = hud?.c ?? [];
    expect(children.filter((n) => n.id.startsWith("dock.agents.row."))).toHaveLength(3);
    const more = children.find((n) => n.id === "dock.agents.more");
    expect(JSON.stringify(more?.c)).toContain("1 more");
  });

  test("HUD falls back to plain rows when the host has no `agent` kind", () => {
    const hud = buildSubagentsHud({ entries: [running], now: NOW, hasAgentKind: false });
    const row = hud?.c?.find((n: TspNode) => n.id.startsWith("dock.agents.row."));
    expect(row?.k).toBe("row");
    expect(row?.c?.some((n) => n.k === "badge")).toBe(true);
    expect(hud?.c?.some((n) => n.k === "agent")).toBe(false);
  });
});
