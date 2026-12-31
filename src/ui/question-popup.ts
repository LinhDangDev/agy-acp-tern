import type {
  AcpElicitationOption,
  AcpElicitationProperty,
  AcpElicitationSchema,
} from "../acp/types.ts";

export interface InteractiveQuestionOption {
  /** Schema `const` value submitted back to Antigravity for this option. */
  value: string;
  /** 1-based label index shown to the user (matches Antigravity's numbering). */
  index: number;
  label: string;
  recommended: boolean;
}

export interface InteractiveQuestion {
  /** Elicitation schema property key (e.g. `q1`). */
  key: string;
  /** Optional companion property key for a free-form answer (e.g. `q1_other`). */
  otherKey?: string;
  question: string;
  options: InteractiveQuestionOption[];
  multiSelect: boolean;
}

export interface QuestionAnswerEntry {
  /** 0-based positions into `options`. */
  selected: number[];
  customText?: string;
}

export interface QuestionPopupState {
  questions: InteractiveQuestion[];
  activeIndex: number;
  cursorIndex: number;
  answers: Record<number, QuestionAnswerEntry>;
  editingCustom: boolean;
  customDraft: string;
  /** True while the question panel is collapsed into the compact bottom bar to view chat. */
  minimized: boolean;
}

function stripInlineMd(raw: string): string {
  return raw
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/^\s*[-*•]\s+/, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function parseRecommended(rawLabel: string): { label: string; recommended: boolean } {
  let clean = rawLabel.trim();
  let recommended = false;

  const leading = /^\**\((?:recommended|khuyến nghị)\)\**\s*[:\-–—]?\s*/i.exec(clean);
  if (leading) {
    recommended = true;
    clean = clean.slice(leading[0].length).trim();
  }

  const trailing = /\s*\**\((?:recommended|khuyến nghị)\)\**\s*$/i.exec(clean);
  if (trailing) {
    recommended = true;
    clean = clean.slice(0, trailing.index).trim();
  }

  return { label: stripInlineMd(clean), recommended };
}

function collectOptions(
  source: AcpElicitationOption[] | Array<string | number | boolean> | undefined,
): InteractiveQuestionOption[] {
  if (!Array.isArray(source)) return [];
  const options: InteractiveQuestionOption[] = [];
  for (const raw of source) {
    if (raw === null || raw === undefined) continue;
    if (typeof raw === "object") {
      const titleRaw =
        typeof raw.title === "string"
          ? raw.title
          : raw.const !== undefined
            ? String(raw.const)
            : "";
      const title = titleRaw.trim();
      if (!title) continue;
      const { label, recommended } = parseRecommended(title);
      if (!label) continue;
      options.push({
        value: raw.const === undefined ? String(options.length + 1) : String(raw.const),
        index: options.length + 1,
        label,
        recommended,
      });
    } else {
      const title = stripInlineMd(String(raw));
      if (!title) continue;
      const { label, recommended } = parseRecommended(title);
      if (!label) continue;
      options.push({
        value: String(raw),
        index: options.length + 1,
        label,
        recommended,
      });
    }
  }
  return options;
}

function optionsForProperty(prop: AcpElicitationProperty, multiSelect: boolean): InteractiveQuestionOption[] {
  const container = multiSelect ? prop.items : prop;
  if (!container) return [];
  if (Array.isArray(container.oneOf)) return collectOptions(container.oneOf);
  if (Array.isArray(container.anyOf)) return collectOptions(container.anyOf);
  if (Array.isArray(container.enum)) return collectOptions(container.enum);
  return [];
}

/**
 * Converts the `requestedSchema` of an ACP `elicitation/create` request (the
 * Antigravity `ask_question` tool) into interactive questions.
 */
export function questionsFromElicitationSchema(
  schema?: AcpElicitationSchema | null,
): InteractiveQuestion[] {
  const props = schema?.properties;
  if (!props || typeof props !== "object") return [];

  const questions: InteractiveQuestion[] = [];
  for (const [key, prop] of Object.entries(props)) {
    if (!prop || typeof prop !== "object") continue;
    if (key.endsWith("_other")) continue;

    const multiSelect = prop.type === "array";
    const options = optionsForProperty(prop, multiSelect);
    if (options.length === 0) continue;

    const title =
      typeof prop.title === "string" && prop.title.trim()
        ? stripInlineMd(prop.title)
        : key;
    const otherKey = props[`${key}_other`] ? `${key}_other` : undefined;
    questions.push({
      key,
      ...(otherKey ? { otherKey } : {}),
      question: title,
      options,
      multiSelect,
    });
  }
  return questions;
}

export function createQuestionPopupState(questions: InteractiveQuestion[]): QuestionPopupState {
  const answers: Record<number, QuestionAnswerEntry> = {};
  questions.forEach((q, idx) => {
    const recIdx = q.options.findIndex((o) => o.recommended);
    if (!q.multiSelect && recIdx >= 0) {
      answers[idx] = { selected: [recIdx] };
    } else {
      answers[idx] = { selected: [] };
    }
  });

  const firstRec = questions[0]?.options.findIndex((o) => o.recommended) ?? -1;
  return {
    questions,
    activeIndex: 0,
    cursorIndex: firstRec >= 0 ? firstRec : 0,
    answers,
    editingCustom: false,
    customDraft: "",
    minimized: false,
  };
}

export function isQuestionAnswered(state: QuestionPopupState, qIdx: number): boolean {
  const ans = state.answers[qIdx];
  if (!ans) return false;
  return ans.selected.length > 0 || Boolean(ans.customText && ans.customText.trim().length > 0);
}

export function getActiveQuestion(state: QuestionPopupState): InteractiveQuestion {
  return state.questions[state.activeIndex] ?? state.questions[0]!;
}

/**
 * Applies selecting/toggling option `optionIdx` on the active question.
 * `optionIdx === q.options.length` activates the "Other (custom answer)" row.
 */
export function applyQuestionOptionAction(
  state: QuestionPopupState,
  optionIdx: number,
): { state: QuestionPopupState; submitNow: boolean } {
  const qIdx = state.activeIndex;
  const q = getActiveQuestion(state);

  // "Other..." custom text row
  if (optionIdx === q.options.length) {
    const existingCustom = state.answers[qIdx]?.customText ?? "";
    return {
      state: {
        ...state,
        cursorIndex: optionIdx,
        editingCustom: true,
        customDraft: existingCustom,
      },
      submitNow: false,
    };
  }

  if (optionIdx < 0 || optionIdx >= q.options.length) {
    return { state, submitNow: false };
  }

  const prev = state.answers[qIdx] ?? { selected: [] };
  if (q.multiSelect) {
    const exists = prev.selected.includes(optionIdx);
    const nextSelected = exists
      ? prev.selected.filter((x) => x !== optionIdx)
      : [...prev.selected, optionIdx].sort((a, b) => a - b);
    return {
      state: {
        ...state,
        cursorIndex: optionIdx,
        answers: {
          ...state.answers,
          [qIdx]: { selected: nextSelected },
        },
      },
      submitNow: false,
    };
  }

  // Single-select: save choice and advance to next question or submit if on last question
  const nextAnswers = {
    ...state.answers,
    [qIdx]: { selected: [optionIdx] },
  };
  if (qIdx < state.questions.length - 1) {
    const nextIdx = qIdx + 1;
    const nextQ = state.questions[nextIdx]!;
    const nextSaved = nextAnswers[nextIdx]?.selected[0];
    const nextRec = nextQ.options.findIndex((o) => o.recommended);
    return {
      state: {
        ...state,
        activeIndex: nextIdx,
        cursorIndex: nextSaved ?? (nextRec >= 0 ? nextRec : 0),
        answers: nextAnswers,
        editingCustom: false,
        customDraft: "",
      },
      submitNow: false,
    };
  }

  return {
    state: {
      ...state,
      cursorIndex: optionIdx,
      answers: nextAnswers,
      editingCustom: false,
    },
    submitNow: true,
  };
}

export function commitCustomQuestionAnswer(
  state: QuestionPopupState,
): { state: QuestionPopupState; submitNow: boolean } {
  const txt = state.customDraft.trim();
  if (!txt) {
    return {
      state: { ...state, editingCustom: false, customDraft: "" },
      submitNow: false,
    };
  }

  const qIdx = state.activeIndex;
  const q = getActiveQuestion(state);
  const prevSelected = state.answers[qIdx]?.selected ?? [];
  const nextEntry: QuestionAnswerEntry = q.multiSelect
    ? { selected: prevSelected, customText: txt }
    : { selected: [], customText: txt };
  const nextAnswers = {
    ...state.answers,
    [qIdx]: nextEntry,
  };

  if (qIdx < state.questions.length - 1) {
    const nextIdx = qIdx + 1;
    const nextQ = state.questions[nextIdx]!;
    const nextSaved = nextAnswers[nextIdx]?.selected[0];
    const nextRec = nextQ.options.findIndex((o) => o.recommended);
    return {
      state: {
        ...state,
        activeIndex: nextIdx,
        cursorIndex: nextSaved ?? (nextRec >= 0 ? nextRec : 0),
        answers: nextAnswers,
        editingCustom: false,
        customDraft: "",
      },
      submitNow: false,
    };
  }

  return {
    state: {
      ...state,
      answers: nextAnswers,
      editingCustom: false,
      customDraft: "",
    },
    submitNow: true,
  };
}

/**
 * Builds the `content` payload for an `elicitation/create` accept response.
 * Single-select questions send the chosen option `const`; multi-select send an
 * array of `const`s; free-form answers send the companion `<key>_other` field.
 */
export function buildElicitationAcceptContent(
  state: QuestionPopupState,
): Record<string, string | string[]> {
  const content: Record<string, string | string[]> = {};

  state.questions.forEach((q, qIdx) => {
    const ans = state.answers[qIdx];
    const custom = ans?.customText?.trim();

    if (q.multiSelect) {
      const values = (ans?.selected ?? [])
        .map((optIdx) => q.options[optIdx]?.value)
        .filter((v): v is string => typeof v === "string");
      content[q.key] = values;
    } else if (!(custom && (ans?.selected?.length ?? 0) === 0)) {
      // Single-select: chosen option, falling back to the recommended one.
      const chosenIdx = ans?.selected?.[0];
      const recIdx = q.options.findIndex((o) => o.recommended);
      const opt = q.options[chosenIdx ?? (recIdx >= 0 ? recIdx : 0)];
      if (opt) content[q.key] = opt.value;
    }

    if (q.otherKey && custom) {
      content[q.otherKey] = custom;
    }
  });

  return content;
}
