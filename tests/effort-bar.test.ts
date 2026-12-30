import { describe, expect, test } from "bun:test";
import { effortRank, normalizeEffortLevel, sortEffortSteps } from "../src/ui/composer.ts";

describe("effort bar ordering", () => {
  test("sorts the legacy model-list order into ascending effort levels", () => {
    // agy `models.availableModels` lists siblings as high, xhigh, medium, low.
    const raw = [
      { id: "high", label: "High" },
      { id: "xhigh", label: "Xhigh" },
      { id: "medium", label: "Medium" },
      { id: "low", label: "Low" },
    ];
    const steps = sortEffortSteps(raw);
    expect(steps.map((s) => s.id)).toEqual(["low", "medium", "high", "xhigh"]);
    // Fill fractions 0%, 33%, 67%, 100% — xhigh is the top step, not 33%.
    expect(steps.findIndex((s) => s.id === "medium")).toBe(1);
    expect(steps.findIndex((s) => s.id === "xhigh")).toBe(3);
  });

  test("keeps already-ordered options and handles extra level names", () => {
    const asc = [
      { id: "low", label: "Low" },
      { id: "medium", label: "Medium" },
      { id: "high", label: "High" },
      { id: "xhigh", label: "Extra" },
    ];
    expect(sortEffortSteps(asc).map((s) => s.id)).toEqual(["low", "medium", "high", "xhigh"]);

    const shuffled = [
      { id: "max", label: "Max" },
      { id: "minimal", label: "Minimal" },
      { id: "off", label: "Off" },
      { id: "extra", label: "Extra" },
    ];
    expect(sortEffortSteps(shuffled).map((s) => s.id)).toEqual([
      "off",
      "minimal",
      "extra",
      "max",
    ]);
    expect(effortRank("xhigh")).toBeGreaterThan(effortRank("medium"));
    expect(effortRank("unknown")).toBe(Number.MAX_SAFE_INTEGER);
  });

  test("unknown levels keep their relative order at the end", () => {
    const steps = sortEffortSteps([
      { id: "auto", label: "Auto" },
      { id: "high", label: "High" },
      { id: "custom", label: "Custom" },
      { id: "low", label: "Low" },
    ]);
    expect(steps.map((s) => s.id)).toEqual(["low", "high", "auto", "custom"]);
  });

  test("normalizes effort labels to canonical ids", () => {
    expect(normalizeEffortLevel("Extra")).toBe("xhigh");
    expect(normalizeEffortLevel("xhigh")).toBe("xhigh");
    expect(normalizeEffortLevel("High")).toBe("high");
    expect(normalizeEffortLevel("Medium")).toBe("medium");
    expect(normalizeEffortLevel("Low")).toBe("low");
  });
});
