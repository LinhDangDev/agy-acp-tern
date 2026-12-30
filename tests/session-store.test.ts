import { afterEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  listSessionSummaries,
  listSessionTree,
  normalizeFsPath,
  parseSessionTimestamp,
  parseWorkspaceUris,
  workspaceFromUri,
} from "../src/session-store.ts";

const dirs: string[] = [];

function makeStore(): string {
  const root = mkdtempSync(join(tmpdir(), "agy-sessions-test-"));
  dirs.push(root);
  const db = new Database(join(root, "conversation_summaries.db"));
  db.run(`create table conversation_summaries (
    conversation_id text,
    title text not null default '',
    preview text not null default '',
    step_count integer not null default 0,
    last_modified_time datetime not null,
    workspace_uris text not null default '',
    status text not null default '',
    parent_conversation_id text not null default '',
    nesting_depth integer not null default 0,
    agent_name text not null default '',
    pinned integer not null default 0
  )`);
  db.run(`create table conversation_parents (conversation_id text primary key, parent_id text not null)`);
  try {
    db.run(`create virtual table conversations_fts using fts5(
      conversation_id UNINDEXED,
      chunk_index UNINDEXED,
      chunk_first_step UNINDEXED,
      chunk_last_step UNINDEXED,
      last_modified_time UNINDEXED,
      step_count UNINDEXED,
      last_step_created_at UNINDEXED,
      archived UNINDEXED,
      user_step_byte_offsets UNINDEXED,
      agent_step_byte_offsets UNINDEXED,
      title,
      workspace,
      project,
      user_body,
      agent_body,
      tokenize = 'unicode61 remove_diacritics 2'
    )`);
  } catch {
    // FTS5 unavailable in this runtime; tests below handle absence by skipping FTS assertions
  }

  const insertSummary = db.query(
    `insert into conversation_summaries
      (conversation_id, title, preview, step_count, last_modified_time, workspace_uris, status, parent_conversation_id, nesting_depth, agent_name, pinned)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const insertParent = db.query(
    `insert into conversation_parents (conversation_id, parent_id) values (?, ?)`,
  );
  const insertFts = db.query(
    `insert into conversations_fts
      (conversation_id, title, workspace, project, user_body, agent_body)
     values (?, ?, ?, ?, ?, ?)`,
  );

  insertSummary.run(
    "root-1111",
    "Root session",
    "Started the project",
    10,
    "2026-12-20 10:00:00+00:00",
    '["file:///D:/Work/App"]',
    "CASCADE_RUN_STATUS_IDLE",
    "",
    0,
    "",
    0,
  );
  insertSummary.run(
    "fork-bbbb",
    "Fork branch B",
    "Alternative approach",
    5,
    "2026-12-21 11:00:00+00:00",
    '["file:///D:/Work/App"]',
    "CASCADE_RUN_STATUS_IDLE",
    "",
    0,
    "",
    0,
  );
  insertSummary.run(
    "current-cc",
    "Current branch C",
    "Working on parser",
    7,
    "2026-12-30 12:00:00+00:00",
    '["file:///D:/Work/App"]',
    "CASCADE_RUN_STATUS_IDLE",
    "",
    0,
    "",
    1,
  );
  insertSummary.run(
    "sub-dddd",
    "Subagent verify",
    "",
    3,
    "2026-12-30 12:05:00+00:00",
    '["file:///D:/Work/App"]',
    "CASCADE_RUN_STATUS_IDLE",
    "current-cc",
    1,
    "research",
    0,
  );
  insertSummary.run(
    "other-eeee",
    "Other project",
    "Unrelated work",
    2,
    "2026-11-10 09:00:00+00:00",
    '["file:///D:/Other/Repo"]',
    "CASCADE_RUN_STATUS_IDLE",
    "",
    0,
    "",
    0,
  );

  insertParent.run("fork-bbbb", "root-1111");
  insertParent.run("current-cc", "root-1111");

  try {
    insertFts.run(
      "current-cc",
      "Current branch C",
      "D:/Work/App",
      "default-cli-project",
      "Please fix the quokka parser edge case",
      "I updated the quokka parser and ran the tests",
    );
    insertFts.run(
      "current-cc",
      "Current branch C",
      "D:/Work/App",
      "default-cli-project",
      "Another chunk mentioning quokka again",
      "More quokka parser output",
    );
    insertFts.run(
      "other-eeee",
      "Other project",
      "D:/Other/Repo",
      "default-cli-project",
      "Deploy the sandbox service",
      "Sandbox deployment done",
    );
  } catch {
    // ignore when FTS5 insert fails
  }
  db.close();
  return root;
}

afterEach(() => {
  while (dirs.length > 0) rmSync(dirs.pop()!, { recursive: true, force: true });
});

describe("session store", () => {
  test("parses workspace URIs and timestamps", () => {
    expect(workspaceFromUri("file:///D:/Work/My%20App")).toBe("D:/Work/My App");
    expect(parseWorkspaceUris('["file:///D:/Work/App"]')).toEqual(["D:/Work/App"]);
    expect(parseWorkspaceUris("not json")).toEqual([]);
    expect(parseSessionTimestamp("2026-12-30 17:13:51.1509733+00:00")).toBeGreaterThan(0);
    expect(normalizeFsPath("D:\\Work\\App\\")).toBe("d:/work/app");
  });

  test("lists sessions sorted by recency and filters by folder/time", () => {
    const root = makeStore();
    const all = listSessionSummaries({ root });
    expect(all.map((s) => s.id)).toEqual([
      "sub-dddd",
      "current-cc",
      "fork-bbbb",
      "root-1111",
      "other-eeee",
    ]);
    expect(all[0]?.workspaces).toEqual(["D:/Work/App"]);
    expect(all[1]?.pinned).toBe(true);

    const folder = listSessionSummaries({ root, cwd: "D:\\Work\\App\\" });
    expect(folder.map((s) => s.id)).toEqual([
      "sub-dddd",
      "current-cc",
      "fork-bbbb",
      "root-1111",
    ]);

    const recent = listSessionSummaries({
      root,
      sinceMs: Date.parse("2026-12-25T00:00:00Z"),
    });
    expect(recent.map((s) => s.id)).toEqual(["sub-dddd", "current-cc"]);
  });

  test("full-text searches session bodies and returns snippets", () => {
    const root = makeStore();
    const results = listSessionSummaries({ root, query: "quokka" });
    expect(results.length).toBeGreaterThanOrEqual(1);
    expect(results[0]?.id).toBe("current-cc");
    expect(results[0]?.snippet?.toLowerCase()).toContain("quokka");
    expect(results.filter((r) => r.id === "current-cc")).toHaveLength(1);

    const scoped = listSessionSummaries({ root, query: "quokka", cwd: "D:/Other/Repo" });
    expect(scoped).toEqual([]);

    const fallback = listSessionSummaries({
      root,
      query: "branch",
      disableFts: true,
    });
    expect(fallback.map((s) => s.id)).toContain("current-cc");
  });

  test("builds the fork/branch tree with relations and depths", () => {
    const root = makeStore();
    const rows = listSessionTree("current-cc", { root });
    expect(rows.map((r) => [r.summary.id, r.depth, r.relation])).toEqual([
      ["root-1111", 0, "ancestor"],
      ["current-cc", 1, "current"],
      ["sub-dddd", 2, "descendant"],
      ["fork-bbbb", 1, "fork"],
    ]);
    expect(rows[1]?.isCurrent).toBe(true);
    expect(listSessionTree("unknown-id", { root })).toEqual([]);
  });

  test("returns empty for missing store", () => {
    expect(listSessionSummaries({ root: join(tmpdir(), "no-such-agy-store") })).toEqual([]);
    expect(listSessionTree("x", { root: join(tmpdir(), "no-such-agy-store") })).toEqual([]);
  });
});
