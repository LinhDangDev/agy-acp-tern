import { describe, expect, test } from "bun:test";
import { EditorState } from "../src/editor/state.ts";

describe("EditorState", () => {
  test("handles Vietnamese text, native edit events, and undo", () => {
    const ed = new EditorState();
    ed.insert("Phần UI trong Tern");
    expect(ed.text).toBe("Phần UI trong Tern");
    expect(ed.cursor).toBe("Phần UI trong Tern".length);

    // Replace "Tern" with "OMP" via native edit event
    const ok = ed.applyNativeEdit(14, 18, "OMP", 17, ed.text.length);
    expect(ok).toBe(true);
    expect(ed.text).toBe("Phần UI trong OMP");
    expect(ed.cursor).toBe(17);

    // Undo restores previous snapshot
    expect(ed.undo()).toBe(true);
    expect(ed.text).toBe("Phần UI trong Tern");
  });

  test("detects slash and @file completion triggers and applies replacements", () => {
    const ed = new EditorState();
    ed.insert("/mod");
    const slash = ed.getCompletionTrigger();
    expect(slash).toEqual({
      kind: "slash",
      triggerStart: 0,
      queryStart: 1,
      queryEnd: 4,
      query: "mod",
    });

    ed.clear();
    ed.insert("inspect @src/app");
    const fileTrig = ed.getCompletionTrigger();
    expect(fileTrig).toEqual({
      kind: "file",
      triggerStart: 8,
      queryStart: 9,
      queryEnd: 16,
      query: "src/app",
    });

    ed.applyCompletion(fileTrig!, "@src/app.ts ");
    expect(ed.text).toBe("inspect @src/app.ts ");
    expect(ed.getDecorations()).toEqual([{ from: 8, to: 19, s: "accent" }]);
  });

  test("handles surrogate pair emoji without splitting", () => {
    const ed = new EditorState();
    ed.insert("hi 🚀");
    expect(ed.cursor).toBe(5);
    ed.backspace();
    expect(ed.text).toBe("hi ");
    expect(ed.cursor).toBe(3);
  });

  test("detects inline /skill: triggers and --flag triggers after slash commands", () => {
    const ed = new EditorState();
    ed.insert("please use /skill:co");
    expect(ed.getCompletionTrigger()).toEqual({
      kind: "slash",
      triggerStart: 11,
      queryStart: 12,
      queryEnd: 20,
      query: "skill:co",
      inline: true,
    });

    ed.clear();
    ed.insert("/ck:cook --t");
    expect(ed.getCompletionTrigger()).toEqual({
      kind: "flag",
      triggerStart: 9,
      queryStart: 9,
      queryEnd: 12,
      query: "--t",
      commandName: "ck:cook",
    });

    ed.applyCompletion(ed.getCompletionTrigger()!, "--tdd ");
    expect(ed.text).toBe("/ck:cook --tdd ");
    expect(ed.getDecorations()).toEqual([
      { from: 0, to: 8, s: "accent" },
      { from: 9, to: 14, s: "accent" },
    ]);

    // Normal paths with slashes must NOT trigger inline slash completion
    ed.clear();
    ed.insert("check src/app");
    expect(ed.getCompletionTrigger()).toBeNull();
  });

  test("renders skill commands as OMP-style atoms and expands them on send", () => {
    const ed = new EditorState();
    ed.setSkillResolver((token) => {
      const name = token.startsWith("skill:") ? token.slice(6) : token;
      if (name === "ck:fable-thinking") {
        return { name: "ck:fable-thinking", path: "/skills/fable/SKILL.md" };
      }
      if (name === "ck:cook") return { name: "ck:cook" };
      return null;
    });

    // Typing a token at the end stays raw until a delimiter arrives.
    ed.insert("/ck:fable-thinking");
    expect(ed.atoms).toHaveLength(0);
    ed.insert(" ");
    expect(ed.text).toBe("\uF0EB ck:fable-thinking ");
    expect(ed.cursor).toBe(ed.text.length);
    expect(ed.toPromptText()).toBe("/ck:fable-thinking ");
    expect(ed.getDecorations()).toEqual([
      {
        from: 0,
        to: "\uF0EB ck:fable-thinking".length,
        s: "customMessageLabel strong",
        atom: true,
        richAtom: { type: "skill", name: "ck:fable-thinking", path: "/skills/fable/SKILL.md" },
        plain: "/ck:fable-thinking",
      },
    ]);

    // Backspace at the atom boundary deletes the whole atom.
    ed.backspace();
    expect(ed.text).toBe("\uF0EB ck:fable-thinking");
    ed.backspace();
    expect(ed.text).toBe("");
    expect(ed.atoms).toHaveLength(0);

    // /skill: aliases resolve to the canonical skill name, keeping the typed plain token.
    ed.insert("/skill:ck-cook");
    ed.insert(" ");
    expect(ed.atoms).toHaveLength(0);
    ed.clear();
    ed.insert("/skill:ck:cook ");
    expect(ed.text).toBe("\uF0EB ck:cook ");
    expect(ed.toPromptText()).toBe("/skill:ck:cook ");
  });

  test("supports flag completion, cursor jumps and canonical submit after a skill atom", () => {
    const ed = new EditorState();
    ed.setSkillResolver((token) =>
      token === "ck:cook" ? { name: "ck:cook", path: "/skills/cook/SKILL.md" } : null,
    );

    ed.insert("/ck:cook ");
    expect(ed.atoms).toHaveLength(1);
    ed.insert("--t");
    const trig = ed.getCompletionTrigger();
    expect(trig).toMatchObject({
      kind: "flag",
      query: "--t",
      commandName: "ck:cook",
    });
    ed.applyCompletion(trig!, "--tdd ");
    expect(ed.getPromptCursor()).toBe(ed.toPromptText().length);
    expect(ed.toPromptText()).toBe("/ck:cook --tdd ");

    // Cursor navigation jumps over the atom as one unit.
    ed.moveEnd(true);
    ed.moveLeft();
    ed.moveLeft();
    // Undo restores the atom snapshot before the flag completion.
    expect(ed.undo()).toBe(true);
    expect(ed.atoms).toHaveLength(1);
    expect(ed.toPromptText()).toBe("/ck:cook --t");
  });

  test("history round-trip keeps skill atoms and removing a paste token preserves them", () => {
    const ed = new EditorState();
    ed.setSkillResolver((token) =>
      token === "ck:cook" ? { name: "ck:cook" } : null,
    );
    ed.recordHistory("/ck:cook run tests");
    ed.insert("/ck:cook ");
    ed.insert("[Paste #1]");
    expect(ed.atoms).toHaveLength(1);
    expect(ed.removeToken("[Paste #1]")).toBe(true);
    expect(ed.text).toBe("\uF0EB ck:cook ");
    expect(ed.toPromptText()).toBe("/ck:cook ");

    ed.historyPrev();
    expect(ed.atoms).toHaveLength(1);
    expect(ed.toPromptText()).toBe("/ck:cook run tests");
    ed.historyNext();
    expect(ed.atoms).toHaveLength(1);
    expect(ed.toPromptText()).toBe("/ck:cook ");
  });

  test("supports redo, kill-line, and yank ring", () => {
    const ed = new EditorState();
    ed.insert("hello world");
    expect(ed.killToLineStart()).toBe(true);
    expect(ed.text).toBe("");
    expect(ed.undo()).toBe(true);
    expect(ed.text).toBe("hello world");
    expect(ed.redo()).toBe(true);
    expect(ed.text).toBe("");

    // Yank restores killed text
    expect(ed.yank()).toBe(true);
    expect(ed.text).toBe("hello world");

    // Kill to end of line + word motion update yank buffer
    ed.moveHome();
    ed.moveRight(true); // moves past "hello "
    expect(ed.killToLineEnd()).toBe(true);
    expect(ed.text).toBe("hello ");
    ed.insert("!");
    expect(ed.yank()).toBe(true);
    expect(ed.text).toBe("hello !world");
  });
});
