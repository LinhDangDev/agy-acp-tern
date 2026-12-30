import { describe, expect, test } from "bun:test";
import type { SubagentEntry, SubagentStep } from "../src/subagents.ts";
import {
  ACTIVITY_KIND_FILTERS,
  AGENT_STATUS_FILTERS,
  buildActivityCopyText,
  buildActivityPreviewNodes,
  buildAgentActivity,
  buildAgentActivityItems,
  buildAgentPreviewNodes,
  buildAgentTranscriptText,
  buildMasterSummaryText,
  filterAgentActivity,
  filterSubagentsByStatus,
  type AgentHubMasterInfo,
} from "../src/ui/agents-hub.ts";

const NOW = Date.parse("2026-12-30T16:00:30Z");

const master: AgentHubMasterInfo = {
  sessionId: "master-1",
  cwd: "D:/repo",
  modelLabel: "Gemini Neon (High)",
  modeLabel: "Auto",
  busy: true,
  workingLabel: "Running tool",
  turnStartedAt: NOW - 20_000,
  toolCount: 4,
};

function step(overrides: Partial<SubagentStep> & Pick<SubagentStep, "index">): SubagentStep {
  return {
    source: "MODEL",
    type: "PLANNER_RESPONSE",
    status: "DONE",
    at: NOW - 10_000,
    text: "",
    toolCalls: [],
    ...overrides,
  };
}

const worker: SubagentEntry = {
  id: "worker-1",
  parentId: "master-1",
  depth: 1,
  name: "Researcher",
  agentType: "research",
  task: "Investigate the quokka parser",
  status: "running",
  startedAt: NOW - 15_000,
  toolCount: 2,
  stepCount: 4,
  currentTool: { name: "grep", intent: "search parser", ageMs: 1_000 },
  steps: [
    step({
      index: 1,
      at: NOW - 12_000,
      thinking: "Let me search the repo",
      text: "I will look at the parser",
      toolCalls: [{ name: "read_file", intent: "src/parser.ts" }],
    }),
    step({
      index: 2,
      at: NOW - 10_000,
      toolCalls: [{ name: "grep", intent: "search parser" }],
    }),
  ],
};

const finished: SubagentEntry = {
  id: "worker-2",
  parentId: "master-1",
  depth: 1,
  name: "Refactorer",
  agentType: "code",
  task: "Refactor the parser",
  status: "done",
  startedAt: NOW - 25_000,
  endedAt: NOW - 5_000,
  latestOutput: "All tests pass",
  toolCount: 1,
  stepCount: 2,
  steps: [
    step({
      index: 1,
      at: NOW - 8_000,
      text: "Done refactoring",
      toolCalls: [{ name: "edit_file", intent: "src/parser.ts" }],
    }),
  ],
};

describe("Agent Hub advanced", () => {
  test("filter constants and helpers", () => {
    expect(AGENT_STATUS_FILTERS).toEqual(["all", "running", "done", "failed"]);
    expect(ACTIVITY_KIND_FILTERS).toEqual(["all", "tool", "text", "thought", "status"]);
    expect(filterSubagentsByStatus([worker, finished], "all")).toHaveLength(2);
    expect(filterSubagentsByStatus([worker, finished], "running").map((e) => e.id)).toEqual(["worker-1"]);
    expect(filterSubagentsByStatus([worker, finished], "failed")).toEqual([]);
  });

  test("builds a merged activity log with tool, text, thought, status and master events", () => {
    const activity = buildAgentActivity([worker, finished], master, NOW);
    const kinds = new Set(activity.map((e) => e.kind));
    expect(kinds.has("tool")).toBe(true);
    expect(kinds.has("text")).toBe(true);
    expect(kinds.has("thought")).toBe(true);
    expect(kinds.has("status")).toBe(true);

    const labels = activity.map((e) => e.label);
    expect(labels).toContain("Master · working");
    expect(labels).toContain("Researcher · read_file");
    expect(labels).toContain("Researcher · grep");
    expect(labels).toContain("Researcher · thought");
    expect(labels).toContain("Researcher · text");
    expect(labels).toContain("Refactorer · edit_file");
    expect(labels).toContain("Refactorer · done");

    // Newest first: the Refactorer done status (NOW-5000) is the newest.
    expect(activity[0]?.id).toBe("worker-2-status");
    expect(activity[0]?.detail).toContain("All tests pass");

    // currentTool grep already appears in a step → no duplicate current-tool event.
    expect(activity.some((e) => e.id === "worker-1-current-tool")).toBe(false);

    const toolEvent = activity.find((e) => e.id === "worker-1-1-tool-0");
    expect(toolEvent?.body).toContain("Agent: Researcher (research)");
    expect(toolEvent?.body).toContain("Tool: read_file");
    expect(toolEvent?.body).toContain("Intent: src/parser.ts");

    const filteredTools = filterAgentActivity(activity, "tool");
    expect(filteredTools.every((e) => e.kind === "tool")).toBe(true);
    expect(filteredTools.length).toBe(3);
    expect(filterAgentActivity(activity, "all")).toBe(activity);
  });

  test("adds a live tool event when currentTool is not already in the steps", () => {
    const onlyCurrent: SubagentEntry = {
      ...worker,
      steps: [step({ index: 1, at: NOW - 12_000, text: "Thinking about it" })],
      currentTool: { name: "run_command", intent: "npm test", ageMs: 2_000 },
    };
    const activity = buildAgentActivity([onlyCurrent], { ...master, busy: false }, NOW);
    const live = activity.find((e) => e.id === "worker-1-current-tool");
    expect(live).toBeDefined();
    expect(live?.label).toBe("Researcher · run_command");
    expect(live?.detail).toBe("npm test");
    expect(live?.body).toContain("Running for: 2s");
    expect(activity.some((e) => e.label === "Master · working")).toBe(false);
  });

  test("builds activity picker items and preview nodes", () => {
    const activity = buildAgentActivity([worker, finished], master, NOW);
    const items = buildAgentActivityItems(activity, NOW);
    expect(items.length).toBe(activity.length);
    const toolItem = items.find((i) => i.id === "worker-1-1-tool-0");
    expect(toolItem?.label).toBe("Researcher · read_file");
    expect(toolItem?.badges?.[0]).toEqual({ text: "tool", tone: "accent" });
    expect(toolItem?.facts?.when).toBe(12_000);

    const preview = buildActivityPreviewNodes({
      selectedId: "worker-1-1-tool-0",
      activity,
      entries: [worker, finished],
      now: NOW,
      expanded: false,
    });
    const kv = preview.find((n) => n.id === "layer.agents.pv.activity.kv");
    expect(JSON.stringify(kv)).toContain("Researcher (research)");
    const body = preview.find((n) => n.id === "layer.agents.pv.activity.body");
    expect(String(body?.p?.text)).toContain("Tool: read_file");
    expect(preview.some((n) => n.id === "layer.agents.pv.activity.more")).toBe(true);

    const expanded = buildActivityPreviewNodes({
      selectedId: "worker-1-1-tool-0",
      activity,
      entries: [worker, finished],
      now: NOW,
      expanded: true,
    });
    expect(expanded.some((n) => n.id === "layer.agents.pv.activity.more")).toBe(false);
  });

  test("expanded transcript shows all steps and full output", () => {
    const manySteps: SubagentEntry = {
      ...finished,
      latestOutput: "x".repeat(5000),
      steps: Array.from({ length: 10 }, (_, i) =>
        step({
          index: i + 1,
          at: NOW - 30_000 + i * 1000,
          text: `step text ${i + 1} ${"y".repeat(300)}`,
        }),
      ),
    };
    const collapsed = buildAgentPreviewNodes({
      selectedId: manySteps.id,
      entries: [manySteps],
      master,
      now: NOW,
      expanded: false,
    });
    const collapsedSteps = collapsed.find((n) => n.id === "layer.agents.pv.steps");
    expect(String(collapsedSteps?.p?.text)).toContain("#10");
    expect(String(collapsedSteps?.p?.text)).not.toContain("#1**");

    const expanded = buildAgentPreviewNodes({
      selectedId: manySteps.id,
      entries: [manySteps],
      master,
      now: NOW,
      expanded: true,
    });
    const expandedSteps = expanded.find((n) => n.id === "layer.agents.pv.steps");
    expect(String(expandedSteps?.p?.text)).toContain("(10 steps)");
    expect(String(expandedSteps?.p?.text)).toContain("#1**");
    const output = expanded.find((n) => n.id === "layer.agents.pv.output");
    expect(String(output?.p?.text).length).toBeGreaterThan(4000);
  });

  test("copy helpers include full transcript, activity body and master summary", () => {
    const transcript = buildAgentTranscriptText(worker);
    expect(transcript).toContain("Agent: Researcher (research)");
    expect(transcript).toContain("Task: Investigate the quokka parser");
    expect(transcript).toContain("tool: read_file — src/parser.ts");
    expect(transcript).toContain("tool: grep — search parser");

    const activity = buildAgentActivity([worker, finished], master, NOW);
    const first = activity.find((e) => e.id === "worker-2-status")!;
    expect(buildActivityCopyText(first)).toContain("All tests pass");

    const summary = buildMasterSummaryText(master, [worker, finished]);
    expect(summary).toContain("Session: master-1");
    expect(summary).toContain("Subagents: 2");
    expect(summary).toContain("Refactorer (code) · done");
  });
});
