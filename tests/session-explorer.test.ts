import { describe, expect, test } from "bun:test";
import type { SessionSummary, SessionTreeRow } from "../src/session-store.ts";
import {
  SESSION_TIME_RANGES,
  buildExplorerSearchHint,
  buildSessionExplorerItem,
  buildSessionExplorerItems,
  buildSessionPreviewNodes,
  buildSessionTreeItems,
  formatSessionAge,
  sessionRangeLabel,
  sinceMsForSessionRange,
} from "../src/ui/session-explorer.ts";

const NOW = Date.parse("2026-12-30T16:00:00Z");

function summary(overrides: Partial<SessionSummary> & Pick<SessionSummary, "id">): SessionSummary {
  return {
    title: "Test session",
    preview: "Preview text",
    stepCount: 10,
    lastModifiedAt: NOW - 3_600_000,
    workspaceUris: ["file:///D:/Work/App"],
    workspaces: ["D:/Work/App"],
    status: "CASCADE_RUN_STATUS_IDLE",
    parentId: "",
    depth: 0,
    agentName: "",
    pinned: false,
    ...overrides,
  };
}

describe("Session Explorer UI builders", () => {
  test("time ranges and labels", () => {
    expect(SESSION_TIME_RANGES).toEqual(["all", "7d", "30d"]);
    expect(sinceMsForSessionRange("all", NOW)).toBeUndefined();
    expect(sinceMsForSessionRange("7d", NOW)).toBe(NOW - 7 * 24 * 60 * 60 * 1000);
    expect(sinceMsForSessionRange("30d", NOW)).toBe(NOW - 30 * 24 * 60 * 60 * 1000);
    expect(sessionRangeLabel("all")).toBe("all time");
    expect(sessionRangeLabel("7d")).toBe("last 7 days");
    expect(formatSessionAge(30_000)).toBe("30s ago");
    expect(formatSessionAge(5 * 60_000)).toBe("5m ago");
    expect(formatSessionAge(3 * 3_600_000)).toBe("3h ago");
    expect(formatSessionAge(4 * 86_400_000)).toBe("4d ago");
  });

  test("builds session items with current badge, snippet priority and workspace detail", () => {
    const current = summary({
      id: "current-1",
      title: "Current session",
      pinned: true,
      snippet: "matched quokka parser text",
    });
    const regular = summary({
      id: "other-1",
      title: "",
      preview: "Fallback preview title",
      agentName: "research",
      stepCount: 3,
    });

    const items = buildSessionExplorerItems({
      summaries: [current, regular],
      currentSessionId: "current-1",
      showWorkspace: true,
      now: NOW,
    });
    expect(items).toHaveLength(2);
    const first = items[0]!;
    expect(first.id).toBe("current-1");
    expect(first.label).toBe("Current session");
    expect(first.detail).toBe("matched quokka parser text");
    expect(first.badges?.map((b) => b.text)).toEqual(["current", "pinned", "10 steps"]);
    expect(first.facts?.when).toBe(3_600_000);

    const second = items[1]!;
    expect(second.label).toBe("Fallback preview title");
    expect(second.detail).toBe("D:/Work/App");
    expect(second.badges?.map((b) => b.text)).toEqual(["research", "3 steps"]);
  });

  test("builds tree items with depth and relation badges", () => {
    const rows: SessionTreeRow[] = [
      { summary: summary({ id: "root", title: "Root" }), depth: 0, isCurrent: false, relation: "ancestor" },
      { summary: summary({ id: "cur", title: "Current" }), depth: 1, isCurrent: true, relation: "current" },
      { summary: summary({ id: "fork", title: "Fork" }), depth: 2, isCurrent: false, relation: "descendant" },
    ];
    const items = buildSessionTreeItems({ rows, currentSessionId: "cur", now: NOW });
    expect(items.map((i) => i.depth)).toEqual([0, 1, 2]);
    expect(items[0]?.badges?.map((b) => b.text)).toEqual(["parent"]);
    expect(items[1]?.badges?.map((b) => b.text)).toEqual(["current"]);
    expect(items[2]?.badges?.map((b) => b.text)).toEqual(["fork"]);
    // Tree items don't show step badge noise.
    expect(items[0]?.badges?.some((b) => b.text.includes("steps"))).toBeFalsy();
  });

  test("builds preview nodes with kv details, search match and hint", () => {
    const s = summary({
      id: "abc",
      title: "Parser work",
      preview: "Preview body",
      snippet: "matched quokka text",
      pinned: true,
    });
    const nodes = buildSessionPreviewNodes({
      summary: s,
      currentSessionId: "abc",
      depth: 1,
      relation: "current",
      now: NOW,
    });
    const kv = nodes.find((n) => n.id === "layer.explorer.pv.kv");
    const kvText = JSON.stringify(kv);
    expect(kvText).toContain("D:/Work/App");
    const snippet = nodes.find((n) => n.id === "layer.explorer.pv.snippet");
    expect(JSON.stringify(snippet)).toContain("quokka");
    expect(kvText).toContain("yes — current session");
    expect(kvText).toContain('"v":"current"');
    expect(kvText).toContain("IDLE");
    expect(nodes.some((n) => n.id === "layer.explorer.pv.snippet")).toBe(true);
    expect(nodes.some((n) => n.id === "layer.explorer.pv.preview")).toBe(true);
    expect(nodes.some((n) => n.id === "layer.explorer.pv.hint")).toBe(true);
  });

  test("explorer search hint describes count and truncated query", () => {
    expect(buildExplorerSearchHint("", 3)).toBe("3 sessions");
    expect(buildExplorerSearchHint("", 1)).toBe("1 session");
    expect(buildExplorerSearchHint("quokka", 1)).toBe("1 match for “quokka”");
    expect(buildExplorerSearchHint("a".repeat(40), 2)).toContain("…");
    expect(buildSessionExplorerItem({
      summary: summary({ id: "x", preview: "Test session" }),
      currentSessionId: null,
      showWorkspace: false,
      now: NOW,
    }).detail).toBe("D:/Work/App");
  });
});
