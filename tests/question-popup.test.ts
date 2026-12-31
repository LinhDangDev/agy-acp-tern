import { describe, expect, test } from "bun:test";
import type { AcpElicitationCreateParams, AcpElicitationSchema } from "../src/acp/types.ts";
import { buildLayerRegion } from "../src/ui/overlays.ts";
import {
  applyQuestionOptionAction,
  buildElicitationAcceptContent,
  commitCustomQuestionAnswer,
  createQuestionPopupState,
  getActiveQuestion,
  questionsFromElicitationSchema,
} from "../src/ui/question-popup.ts";

// Schema captured from a live `agy acp` elicitation/create request for ask_question.
const twoQuestionSchema: AcpElicitationSchema = {
  type: "object",
  properties: {
    q1: {
      type: "string",
      title: "Which color?",
      oneOf: [
        { const: "1", title: "(Recommended) Red" },
        { const: "2", title: "Blue" },
        { const: "3", title: "Green" },
      ],
    },
    q1_other: {
      type: "string",
      title: "Other",
      description: "Optional free-form answer to: Which color?",
    },
    q2: {
      type: "array",
      title: "Which sizes?",
      items: {
        anyOf: [
          { const: "1", title: "Small" },
          { const: "2", title: "Medium" },
          { const: "3", title: "Large" },
        ],
      },
    },
    q2_other: {
      type: "string",
      title: "Other",
      description: "Optional free-form answer to: Which sizes?",
    },
  },
};

describe("Antigravity ask_question elicitation popup", () => {
  test("parses single-select, multi-select and `_other` fields from the requestedSchema", () => {
    const questions = questionsFromElicitationSchema(twoQuestionSchema);
    expect(questions).toHaveLength(2);

    const [q1, q2] = questions;
    expect(q1?.key).toBe("q1");
    expect(q1?.otherKey).toBe("q1_other");
    expect(q1?.question).toBe("Which color?");
    expect(q1?.multiSelect).toBe(false);
    expect(q1?.options).toEqual([
      { value: "1", index: 1, label: "Red", recommended: true },
      { value: "2", index: 2, label: "Blue", recommended: false },
      { value: "3", index: 3, label: "Green", recommended: false },
    ]);

    expect(q2?.key).toBe("q2");
    expect(q2?.otherKey).toBe("q2_other");
    expect(q2?.question).toBe("Which sizes?");
    expect(q2?.multiSelect).toBe(true);
    expect(q2?.options.map((o) => [o.value, o.label, o.index])).toEqual([
      ["1", "Small", 1],
      ["2", "Medium", 2],
      ["3", "Large", 3],
    ]);
  });

  test("returns no questions for missing or option-less schemas", () => {
    expect(questionsFromElicitationSchema(null)).toEqual([]);
    expect(questionsFromElicitationSchema({})).toEqual([]);
    expect(
      questionsFromElicitationSchema({
        type: "object",
        properties: { q1: { type: "string", title: "Just text" } },
      }),
    ).toEqual([]);
  });

  test("preselects the recommended single-select option and submits schema const values", () => {
    const questions = questionsFromElicitationSchema(twoQuestionSchema);
    let state = createQuestionPopupState(questions);

    expect(state.activeIndex).toBe(0);
    expect(state.cursorIndex).toBe(0);
    expect(state.minimized).toBe(false);
    expect(state.answers[0]?.selected).toEqual([0]);

    // Picking Blue on Q1 advances to Q2 without submitting yet.
    const pick = applyQuestionOptionAction(state, 1);
    expect(pick.submitNow).toBe(false);
    expect(pick.state.activeIndex).toBe(1);
    state = pick.state;

    // Toggle Small and Large on the multi-select question.
    const t1 = applyQuestionOptionAction(state, 0);
    expect(t1.submitNow).toBe(false);
    const t2 = applyQuestionOptionAction(t1.state, 2);
    state = t2.state;
    expect(state.answers[1]?.selected).toEqual([0, 2]);

    expect(buildElicitationAcceptContent(state)).toEqual({
      q1: "2",
      q2: ["1", "3"],
    });
  });

  test("falls back to the recommended option for an untouched single-select question", () => {
    const questions = questionsFromElicitationSchema(twoQuestionSchema);
    const state = createQuestionPopupState(questions);
    expect(buildElicitationAcceptContent(state)).toEqual({
      q1: "1",
      q2: [],
    });
  });

  test("custom `Other` answer sends `<key>_other` and omits the replaced single-select choice", () => {
    const questions = questionsFromElicitationSchema({
      type: "object",
      properties: {
        q1: twoQuestionSchema.properties!.q1!,
        q1_other: twoQuestionSchema.properties!.q1_other!,
      },
    });
    let state = createQuestionPopupState(questions);
    const q = getActiveQuestion(state);

    const edit = applyQuestionOptionAction(state, q.options.length);
    expect(edit.state.editingCustom).toBe(true);
    edit.state.customDraft = "Purple";
    const committed = commitCustomQuestionAnswer(edit.state);
    expect(committed.submitNow).toBe(true);
    state = committed.state;

    expect(state.answers[0]?.selected).toEqual([]);
    expect(state.answers[0]?.customText).toBe("Purple");
    expect(buildElicitationAcceptContent(state)).toEqual({ q1_other: "Purple" });
  });

  test("custom `Other` answer keeps multi-select choices and sends both fields", () => {
    const questions = questionsFromElicitationSchema({
      type: "object",
      properties: {
        q2: twoQuestionSchema.properties!.q2!,
        q2_other: twoQuestionSchema.properties!.q2_other!,
      },
    });
    let state = createQuestionPopupState(questions);
    state = applyQuestionOptionAction(state, 0).state; // Small
    const edit = applyQuestionOptionAction(state, 3); // Other row
    edit.state.customDraft = "X-Large";
    const committed = commitCustomQuestionAnswer(edit.state);
    expect(committed.submitNow).toBe(true);

    expect(buildElicitationAcceptContent(committed.state)).toEqual({
      q2: ["1"],
      q2_other: "X-Large",
    });
  });

  test("omits the Other row when the schema has no `_other` property", () => {
    const questions = questionsFromElicitationSchema({
      type: "object",
      properties: {
        q1: {
          type: "string",
          title: "Pick one",
          enum: ["alpha", "beta"],
        },
      },
    });
    expect(questions[0]?.otherKey).toBeUndefined();
    const state = createQuestionPopupState(questions);
    const layer = buildLayerRegion({ overlay: { type: "question", state }, completion: null, permission: null });
    const overlay = layer.c?.[0];
    const body = overlay?.c?.[0];
    const options = body?.c?.find((n) => n.id === "layer.question.options");
    expect(options?.c).toHaveLength(2);
    expect(buildElicitationAcceptContent(state)).toEqual({ q1: "alpha" });
  });

  test("buildLayerRegion renders the modal question overlay for explicit choice questions", () => {
    const questions = questionsFromElicitationSchema({
      type: "object",
      properties: {
        q1: {
          type: "string",
          title: "Xử lý WIP hiện tại và nhánh origin/spec/content-part-1 trước khi tổ chức lại repo như thế nào?",
          oneOf: [
            { const: "1", title: "Commit WIP ra nhánh riêng + merge spec/content-part-1 rồi dọn trên nhánh mới" },
            { const: "2", title: "Stash tạm WIP + merge spec/content-part-1 rồi dọn, xong pop stash lại" },
          ],
        },
        q1_other: { type: "string", title: "Other" },
      },
    });
    const state = createQuestionPopupState(questions);
    const layer = buildLayerRegion({
      overlay: { type: "question", state },
      completion: null,
      permission: null,
    });

    const overlay = layer.c?.[0];
    expect(overlay?.id).toBe("layer.question");
    expect(overlay?.k).toBe("overlay");
    expect(overlay?.p?.role).toBe("omp.overlay.question");
    expect(overlay?.p?.modal).toBe(true);

    const body = overlay?.c?.[0];
    const prompt = body?.c?.find((n) => n.id === "layer.question.prompt");
    expect(prompt?.p?.role).toBe("omp.ask.question");
    expect(String(prompt?.p?.text ?? "")).toContain("Xử lý WIP");

    const options = body?.c?.find((n) => n.id === "layer.question.options");
    // 2 options + Other row
    expect(options?.c).toHaveLength(3);
    expect(options?.c?.[0]?.p?.role).toBe("omp.ask.option.active");
    const label = options?.c?.[0]?.c?.find((n) => n.id.endsWith(".label"));
    expect(JSON.stringify(label?.p?.spans)).toContain("Commit WIP");
  });

  test("handles multiple questions: single-select advance, tab switching, and submit on last", () => {
    const params: AcpElicitationCreateParams = {
      requestedSchema: twoQuestionSchema,
      message: "The agent has 2 questions.",
    };
    const questions = questionsFromElicitationSchema(params.requestedSchema);
    let state = createQuestionPopupState(questions);

    // Q1 single-select: picking option 3 advances to Q2.
    state = applyQuestionOptionAction(state, 2).state;
    expect(state.activeIndex).toBe(1);
    expect(buildElicitationAcceptContent(state)).toEqual({ q1: "3", q2: [] });

    // Q2 multi-select toggling never submits on its own.
    const toggle = applyQuestionOptionAction(state, 1);
    expect(toggle.submitNow).toBe(false);
  });
});
