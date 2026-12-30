import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import {
  addSubagentLaunch,
  discoverSubagents,
  parseInvokeSubagentInput,
  summarizeToolIntent,
  type SubagentLaunch,
} from "../src/subagents.ts";

const MASTER = "master-0000";
const CHILD_RUN = "child-run-0001";
const CHILD_DONE = "child-done-0002";
const GRANDCHILD = "grand-0003";

let root = "";

function writeJson(path: string, value: unknown): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value), "utf8");
}

function writeBrainTranscript(
  conversationId: string,
  lines: Array<Record<string, unknown>>,
): void {
  const dir = join(root, "brain", conversationId, ".system_generated", "logs");
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "transcript_full.jsonl"), lines.map((l) => JSON.stringify(l)).join("\n"), "utf8");
}

function writeMessage(
  ownerConversationId: string,
  fileName: string,
  value: Record<string, unknown>,
): void {
  writeJson(
    join(root, "brain", ownerConversationId, ".system_generated", "messages", fileName),
    value,
  );
}

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "agy-subagents-test-"));
  const db = new Database(join(root, "conversation_summaries.db"));
  db.run(`create table conversation_summaries (
    conversation_id text,
    title text not null default '',
    preview text not null default '',
    step_count integer not null default 0,
    last_modified_time datetime not null,
    status text not null default '',
    agent_name text not null default '',
    parent_conversation_id text not null default '',
    nesting_depth integer not null default 0,
    killed numeric not null default false,
    not_fully_idle numeric not null default false
  )`);

  const insert = db.query(
    `insert into conversation_summaries
      (conversation_id, title, preview, step_count, last_modified_time, status, agent_name, parent_conversation_id, nesting_depth, killed, not_fully_idle)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const stamp = (offsetSeconds: number) =>
    new Date(Date.parse("2026-12-30T16:00:00.000Z") + offsetSeconds * 1000)
      .toISOString()
      .replace("T", " ")
      .replace("Z", "+00:00");

  insert.run(CHILD_RUN, "", "", 3, stamp(30), "CASCADE_RUN_STATUS_RUNNING", "research", MASTER, 1, 0, 1);
  insert.run(CHILD_DONE, "", "", 2, stamp(40), "CASCADE_RUN_STATUS_IDLE", "code", MASTER, 1, 0, 0);
  insert.run(GRANDCHILD, "", "", 2, stamp(35), "CASCADE_RUN_STATUS_RUNNING", "verify", CHILD_RUN, 2, 0, 1);
  db.close();

  // Child 1 (running): launch message + live transcript ending on a running background task.
  writeMessage(CHILD_RUN, "launch.json", {
    sender: MASTER,
    recipient: CHILD_RUN,
    timestamp: "2026-12-30T16:00:10Z",
    renderDetails: { messageTitle: "Message from Parent Agent" },
    content: "Research the repo and report findings.",
  });
  writeBrainTranscript(CHILD_RUN, [
    {
      step_index: 0,
      source: "SYSTEM",
      type: "SYSTEM_MESSAGE",
      status: "DONE",
      created_at: "2026-12-30T16:00:10Z",
      content:
        "The following is a <SYSTEM_MESSAGE> not actually sent by the user.\n\n<SYSTEM_MESSAGE>\n[Message] timestamp=2026-12-30T16:00:10Z sender=master content=Research the repo and report findings.\n</SYSTEM_MESSAGE>",
    },
    {
      step_index: 1,
      source: "MODEL",
      type: "PLANNER_RESPONSE",
      status: "DONE",
      created_at: "2026-12-30T16:00:15Z",
      model: "gemini-4-neon-high",
      thinking: "Let me run the command.",
      content: "",
      tool_calls: [
        {
          name: "run_command",
          args: { CommandLine: "sleep 5; echo ok", toolSummary: "Sleep 5 seconds" },
        },
      ],
    },
    {
      step_index: 2,
      source: "MODEL",
      type: "GENERIC",
      status: "RUNNING",
      created_at: "2026-12-30T16:00:20Z",
      content:
        "Created At: 2026-12-30T16:00:20Z\nTool is running as a background task with task id: child-run-0001/task-1\nTask Description: sleep 5; echo ok\nTask logs are available at: file:///tmp/x",
    },
  ]);

  // Child 2 (done historical): no launch (restarted app) → role + final output from parent inbox.
  writeMessage(CHILD_DONE, "launch.json", {
    sender: MASTER,
    recipient: CHILD_DONE,
    timestamp: "2026-12-30T16:00:25Z",
    renderDetails: { messageTitle: "Message from Parent Agent" },
    content: "Refactor the parser and report back.",
  });
  writeBrainTranscript(CHILD_DONE, [
    {
      step_index: 0,
      source: "SYSTEM",
      type: "SYSTEM_MESSAGE",
      status: "DONE",
      created_at: "2026-12-30T16:00:25Z",
      content: "[Message] sender=master content=Refactor the parser and report back.",
    },
    {
      step_index: 1,
      source: "MODEL",
      type: "PLANNER_RESPONSE",
      status: "DONE",
      created_at: "2026-12-30T16:00:30Z",
      model: "gemini-4-neon-high",
      thinking: "Finished.",
      content: "",
    },
  ]);
  writeMessage(MASTER, "done.json", {
    sender: CHILD_DONE,
    recipient: MASTER,
    timestamp: "2026-12-30T16:00:40Z",
    renderDetails: { messageTitle: "Message from Refactorer (code)" },
    content: "Finished: refactored the parser.",
  });

  // Grandchild: no launch message; task derived from the SYSTEM step.
  writeBrainTranscript(GRANDCHILD, [
    {
      step_index: 0,
      source: "SYSTEM",
      type: "SYSTEM_MESSAGE",
      status: "DONE",
      created_at: "2026-12-30T16:00:31Z",
      content:
        "The following is a <SYSTEM_MESSAGE> not actually sent by the user.\n\n<SYSTEM_MESSAGE>\n[Message] sender=child-run-0001 content=Check the tests\n</SYSTEM_MESSAGE>",
    },
    {
      step_index: 1,
      source: "MODEL",
      type: "PLANNER_RESPONSE",
      status: "DONE",
      created_at: "2026-12-30T16:00:36Z",
      model: "gemini-4-carbon-high",
      tool_calls: [{ name: "read_file", args: { file_path: "src/a.ts" } }],
    },
  ]);
});

afterAll(() => {
  if (root) rmSync(root, { recursive: true, force: true });
});

describe("subagent tracker", () => {
  const NOW = Date.parse("2026-12-30T16:00:47Z");

  test("parses invoke_subagent rawInput and dedupes launches", () => {
    expect(
      parseInvokeSubagentInput({
        Prompt: "Do the thing",
        Role: "Slow worker",
        TypeName: "research",
      }),
    ).toEqual({ prompt: "Do the thing", role: "Slow worker", typeName: "research" });
    expect(parseInvokeSubagentInput({ Prompt: "  ", Role: "", TypeName: "" })).toBeNull();
    expect(parseInvokeSubagentInput("nope")).toBeNull();

    const first = addSubagentLaunch([], "call-1", { Prompt: "p", Role: "R", TypeName: "t" }, 100);
    expect(first).toHaveLength(1);
    expect(addSubagentLaunch(first, "call-1", { Prompt: "p", Role: "R", TypeName: "t" }, 200)).toBe(first);
    expect(addSubagentLaunch(first, "call-2", {}, 300)).toBe(first);
  });

  test("summarizes tool intent from args", () => {
    expect(summarizeToolIntent({ toolSummary: "Sleep 5 seconds" })).toBe("Sleep 5 seconds");
    expect(summarizeToolIntent({ file_path: "src/a.ts" })).toBe("src/a.ts");
    expect(summarizeToolIntent(null)).toBeUndefined();
  });

  test("discovers master→worker→grandchild tree with live activity and history fallback", () => {
    const launches: SubagentLaunch[] = [
      {
        toolCallId: "call-research",
        startedAt: Date.parse("2026-12-30T16:00:05Z"),
        prompt: "Research the repo and report findings.",
        role: "Researcher",
        typeName: "research",
      },
    ];

    const entries = discoverSubagents(MASTER, launches, { root, now: NOW });
    expect(entries.map((e) => e.id)).toEqual([CHILD_RUN, GRANDCHILD, CHILD_DONE]);

    const running = entries[0]!;
    expect(running.depth).toBe(1);
    expect(running.name).toBe("Researcher");
    expect(running.agentType).toBe("research");
    expect(running.status).toBe("running");
    expect(running.task).toBe("Research the repo and report findings.");
    expect(running.startedAt).toBe(Date.parse("2026-12-30T16:00:05Z"));
    expect(running.model).toBe("gemini-4-neon-high");
    expect(running.toolCount).toBe(1);
    expect(running.stepCount).toBe(3);
    expect(running.currentTool?.name).toBe("run_command");
    expect(running.currentTool?.intent).toBe("sleep 5; echo ok");
    expect(running.endedAt).toBeUndefined();

    const grand = entries[1]!;
    expect(grand.id).toBe(GRANDCHILD);
    expect(grand.parentId).toBe(CHILD_RUN);
    expect(grand.depth).toBe(2);
    expect(grand.name).toBe("verify");
    expect(grand.task).toBe("Check the tests");
    expect(grand.status).toBe("running");
    expect(grand.currentTool?.name).toBe("read_file");
    expect(grand.currentTool?.intent).toBe("src/a.ts");
    expect(grand.toolCount).toBe(1);

    const done = entries[2]!;
    expect(done.id).toBe(CHILD_DONE);
    expect(done.depth).toBe(1);
    expect(done.status).toBe("done");
    expect(done.name).toBe("Refactorer");
    expect(done.task).toBe("Refactor the parser and report back.");
    expect(done.latestOutput).toBe("Finished: refactored the parser.");
    expect(done.endedAt).toBeGreaterThanOrEqual(Date.parse("2026-12-30T16:00:40Z"));
    expect(done.toolCount).toBe(0);
  });

  test("matches launches by agent type even when other siblings exist", () => {
    // Only the code launch is recorded now; it must bind to the code child, not research.
    const launches: SubagentLaunch[] = [
      {
        toolCallId: "call-code",
        startedAt: Date.parse("2026-12-30T16:00:09Z"),
        prompt: "Refactor the parser and report back.",
        role: "Refactorer",
        typeName: "code",
      },
    ];
    const entries = discoverSubagents(MASTER, launches, { root, now: NOW });
    const done = entries.find((e) => e.id === CHILD_DONE);
    expect(done?.name).toBe("Refactorer");
    const running = entries.find((e) => e.id === CHILD_RUN);
    // Still equals DB agent_name fallback.
    expect(running?.name).toBe("research");
  });

  test("returns empty when the store has no children for the session", () => {
    expect(discoverSubagents("unknown-session", [], { root, now: NOW })).toEqual([]);
    expect(discoverSubagents(MASTER, [], { root: join(root, "missing"), now: NOW })).toEqual([]);
  });
});
