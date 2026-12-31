import { describe, expect, test } from "bun:test";
import type { TranscriptContext, ToolBlock } from "../src/ui/transcript.ts";
import { buildToolNode, extractWebSearchInfo } from "../src/ui/transcript.ts";
import { getToolPresetSuggestion } from "../src/ui/prefs.ts";

function makeCtx(settings: Partial<TranscriptContext["settings"]> = {}): TranscriptContext {
  const baseSettings: TranscriptContext["settings"] = {
    diffMode: "auto",
    foldThinking: false,
    toolPreviewLines: 10,
    showRate: true,
    showUsage: true,
  };
  return {
    agentName: "Antigravity",
    agentVersion: "1.0",
    cwd: "/workspace",
    modelLabel: "Gemini 3",
    modeLabel: "Default",
    effortLabel: null,
    connecting: false,
    connectionError: null,
    items: [],
    settings: { ...baseSettings, ...settings },
    now: 1000,
  };
}

function makeTool(overrides: Partial<ToolBlock> = {}): ToolBlock {
  return {
    id: "t1",
    toolCallId: "tc-1",
    name: "search_web",
    title: "Web search",
    kind: "search",
    status: "completed",
    startedAt: 500,
    endedAt: 700,
    content: [],
    locations: [],
    ...overrides,
  };
}

function collectNodes(node: unknown, out: Array<Record<string, unknown>> = []): Array<Record<string, unknown>> {
  if (!node || typeof node !== "object") return out;
  const obj = node as Record<string, unknown>;
  out.push(obj);
  if (Array.isArray(obj.c)) {
    for (const child of obj.c) collectNodes(child, out);
  }
  return out;
}

describe("web search tool rendering", () => {
  test("extracts query, answer, and structured sources from search_web", () => {
    const tool = makeTool({
      rawInput: { query: "lingokids safety", domain: "web" },
      rawOutput: {
        answer: "Lingokids is safe for kids.",
        sources: [
          { title: "Lingokids Safety", url: "https://lingokids.com/safety", publishedAt: "2025-05-01" },
          { title: "Help Center", url: "https://help.lingokids.com/is-safe", age: "2mo" },
        ],
      },
    });
    const info = extractWebSearchInfo(tool);
    expect(info).not.toBeNull();
    expect(info!.query).toBe("lingokids safety");
    expect(info!.answer).toBe("Lingokids is safe for kids.");
    expect(info!.sources.length).toBe(2);
    expect(info!.sources[0]!.domain).toBe("lingokids.com");
    expect(info!.sources[0]!.title).toBe("Lingokids Safety");
  });

  test("parses markdown Sources list and resource_link citations from content", () => {
    const tool = makeTool({
      rawInput: { query: "continuous discovery" },
      content: [
        {
          type: "content",
          content: {
            type: "text",
            text: "Discovery needs weekly interviews.\n\nSources:\n- [product-talk.com](https://product-talk.com/a)\n- [dotwork.com](https://www.dotwork.com/b)",
          },
        },
        {
          type: "content",
          content: { type: "resource_link", name: "Lingo Help", uri: "https://help.lingo.com/faq", mimeType: "text/html" },
        },
      ],
    });
    const info = extractWebSearchInfo(tool)!;
    expect(info.answer).toContain("weekly interviews");
    expect(info.sources.length).toBe(3);
    expect(info.sources.some((s) => s.domain === "product-talk.com")).toBe(true);
    expect(info.sources.some((s) => s.title === "Lingo Help")).toBe(true);
  });

  test("cards style builds OMP header + 3-column source grid", () => {
    const tool = makeTool({
      rawInput: { query: "lingokids safety" },
      rawOutput: {
        answer: "Summary text",
        sources: [
          { title: "Lingokids Safety", url: "https://lingokids.com/safety", age: "2mo" },
          { title: "No Ads Parental", url: "https://help.lingokids.com/ads", age: "1mo" },
        ],
      },
    });
    const node = buildToolNode(tool, makeCtx());
    expect(node.p!.role).toBe("omp.tool.web_search");
    expect(node.p!.name).toBe("web_search");
    expect(node.p!.title).toBe("Web search");
    expect(node.p!.target).toBe("lingokids safety");
    expect(node.p!.meta).toEqual(["Parallel · 2 sources"]);
    const all = collectNodes(node);
    const sourcesNode = all.find(
      (n) => n.p && (n.p as Record<string, unknown>).role === "omp.tool.sources",
    );
    expect(sourcesNode).toBeDefined();
    expect(all.filter((n) => n.p && (n.p as Record<string, unknown>).role === "omp.tool.source")).toHaveLength(2);
    expect(node.p!.preview).toBe("none");
    expect(node.p!.collapsed).toBe(false);
  });

  test("list style stacks source rows and summary style hides cards", () => {
    const tool = makeTool({
      rawInput: { query: "q" },
      rawOutput: { answer: "Answer only", sources: [{ title: "A", url: "https://a.example/x" }] },
    });
    const listNode = buildToolNode(tool, makeCtx({ webSearchStyle: "list" }));
    const listRoles = collectNodes(listNode)
      .map((n) => (n.p as Record<string, unknown> | undefined)?.role)
      .filter(Boolean);
    expect(listRoles).toContain("omp.tool.source.list");

    const summaryNode = buildToolNode(tool, makeCtx({ webSearchStyle: "summary" }));
    const answer = collectNodes(summaryNode).find(
      (n) => n.p && (n.p as Record<string, unknown>).role === "omp.tool.webSearch.answer",
    );
    expect(answer).toBeDefined();
    const roles = collectNodes(summaryNode).map((n) => (n.p as Record<string, unknown> | undefined)?.role);
    expect(roles).not.toContain("omp.tool.source");
  });

  test("toolCallStyle minimal collapses web search to an inline header", () => {
    const tool = makeTool({
      rawInput: { query: "q" },
      rawOutput: { sources: [{ title: "A", url: "https://a.example/x" }] },
    });
    const node = buildToolNode(tool, makeCtx({ toolCallStyle: "minimal" }));
    expect(node.p!.frame).toBe("inline");
    expect(node.p!.collapsible).toBe(false);
    expect(node.c).toBeUndefined();
  });
});

describe("tool preset suggestion", () => {
  test("suggests Web research when search_web dominates", () => {
    const preset = getToolPresetSuggestion({ search_web: 3, read_file: 2 });
    expect(preset.id).toBe("web-research");
    expect(preset.toolCallStyle).toBe("cards");
    expect(preset.webSearchStyle).toBe("cards");
  });

  test("suggests Coding with list web style when file tools dominate", () => {
    const preset = getToolPresetSuggestion({ read_file: 10, run_command: 4, search_web: 1 });
    expect(preset.id).toBe("coding");
    expect(preset.toolCallStyle).toBe("cards");
    expect(preset.webSearchStyle).toBe("list");
  });

  test("suggests the default OMP Cards preset when no tool calls exist", () => {
    const preset = getToolPresetSuggestion({});
    expect(preset.id).toBe("balanced");
    expect(preset.webSearchStyle).toBe("cards");
  });
});
