export interface CompletionTrigger {
  kind: "slash" | "file" | "flag";
  /** UTF-16 offset where `/`, `@`, or `-` begins */
  triggerStart: number;
  /** UTF-16 offset where the filter query begins */
  queryStart: number;
  /** UTF-16 offset at caret */
  queryEnd: number;
  query: string;
  /** True when `/skill` or `/cmd` was triggered mid-prompt rather than at index 0 */
  inline?: boolean;
  /** Leading slash command name when `kind === "flag"` */
  commandName?: string;
}

/** Structured rich-text atom payload matching Tern's editor `richAtom` wire shape. */
export interface EditorAtomData {
  type: "skill";
  name: string;
  path?: string;
}

export interface EditorAtom {
  /** Display start offset (UTF-16) in `text`. */
  from: number;
  /** Display end offset (UTF-16) in `text`. */
  to: number;
  data: EditorAtomData;
  /** Rendered label (icon glyph + skill name). */
  label: string;
  /** Canonical prompt token expanded when sending (e.g. `/ck:fable-thinking`). */
  plain: string;
}

export interface EditorDecor {
  from: number;
  to: number;
  s: string;
  fx?: string;
  atom?: boolean;
  richAtom?: EditorAtomData;
  plain?: string;
}

export interface SkillTokenResolution {
  name: string;
  path?: string;
}

export type SkillTokenResolver = (token: string) => SkillTokenResolution | null;

/** Nerd Font lightbulb glyph OMP uses for skill chips (U+F0EB). */
const SKILL_ICON = "\uF0EB";

interface Snapshot {
  text: string;
  cursor: number;
  atoms: EditorAtom[];
}

function cloneAtoms(atoms: EditorAtom[]): EditorAtom[] {
  return atoms.map((a) => ({ ...a, data: { ...a.data } }));
}

/**
 * Multi-line UTF-16 composer editor state machine compatible with Tern TSP
 * native editing (`edit`, `undo`, `send` events) and IME commits (including Vietnamese).
 *
 * Skill slash commands are shown as OMP-style rich-text atoms (lightbulb glyph + name)
 * backed by their canonical `/command` token, expanded again via `toPromptText()` on send.
 */
export class EditorState {
  /** Display text (skill atoms appear as `\uF0EB name`). */
  text = "";
  cursor = 0;
  /** Sorted, non-overlapping rich-text atoms in display offsets. */
  atoms: EditorAtom[] = [];
  private skillResolver?: SkillTokenResolver;
  private undoStack: Snapshot[] = [];
  private redoStack: Snapshot[] = [];
  private lastKilled = "";
  private history: string[] = [];
  private historyIdx = -1;
  private historyDraft = "";

  setSkillResolver(resolver: SkillTokenResolver | undefined): void {
    this.skillResolver = resolver;
  }

  /** Canonical prompt text with skill atoms expanded back to their slash tokens. */
  toPromptText(): string {
    if (this.atoms.length === 0) return this.text;
    let out = "";
    let prev = 0;
    for (const atom of this.atoms) {
      if (atom.from > prev) out += this.text.slice(prev, atom.from);
      out += atom.plain;
      prev = atom.to;
    }
    if (prev < this.text.length) out += this.text.slice(prev);
    return out;
  }

  /** Cursor offset in canonical prompt coordinates (`toPromptText()`). */
  getPromptCursor(): number {
    let out = 0;
    let last = 0;
    for (const atom of this.atoms) {
      if (this.cursor <= atom.from) break;
      out += atom.from - last;
      if (this.cursor >= atom.to) {
        out += atom.plain.length;
        last = atom.to;
      } else {
        return out + (this.cursor - atom.from < atom.to - this.cursor ? 0 : atom.plain.length);
      }
    }
    return out + Math.max(0, this.cursor - last);
  }

  setText(text: string, cursor = text.length, pushUndo = true): void {
    if (pushUndo && text !== this.text) {
      this.pushUndo();
      this.redoStack = [];
    }
    this.text = text;
    this.atoms = [];
    this.cursor = clamp(cursor, 0, this.text.length);
    this.materializeSkills();
  }

  clear(): void {
    this.text = "";
    this.cursor = 0;
    this.atoms = [];
    this.undoStack = [];
    this.redoStack = [];
    this.historyIdx = -1;
    this.historyDraft = "";
  }

  recordHistory(sent: string): void {
    const trimmed = sent.trim();
    if (!trimmed) return;
    if (this.history[this.history.length - 1] !== trimmed) {
      this.history.push(trimmed);
      if (this.history.length > 200) this.history.shift();
    }
    this.historyIdx = -1;
    this.historyDraft = "";
  }

  insert(str: string): void {
    if (!str) return;
    const normalized = str.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    this.pushUndo();
    this.redoStack = [];
    const at = this.clampPoint(this.cursor, "after");
    this.replaceRange(at, at, normalized);
    this.cursor = at + normalized.length;
    this.materializeSkills();
  }

  backspace(word = false): boolean {
    if (this.cursor <= 0) return false;
    const cur = this.clampPoint(this.cursor, "before");
    if (cur !== this.cursor) this.cursor = cur;
    if (this.cursor <= 0) return false;
    if (!word) {
      const ending = this.atoms.find((a) => a.to === this.cursor);
      if (ending) {
        this.pushUndo();
        this.redoStack = [];
        this.deleteRange(ending.from, ending.to);
        this.cursor = ending.from;
        return true;
      }
    }
    const target = word ? this.prevWordOffset() : prevGraphemeOffset(this.text, this.cursor);
    const range = this.snapRange(target, this.cursor);
    if (range.from === range.to) return false;
    this.pushUndo();
    this.redoStack = [];
    if (word) this.lastKilled = this.expandRange(range.from, range.to);
    this.deleteRange(range.from, range.to);
    this.cursor = range.from;
    return true;
  }

  deleteForward(word = false): boolean {
    this.cursor = this.clampPoint(this.cursor, "after");
    if (this.cursor >= this.text.length) return false;
    if (!word) {
      const starting = this.atoms.find((a) => a.from === this.cursor);
      if (starting) {
        this.pushUndo();
        this.redoStack = [];
        const at = starting.from;
        this.deleteRange(starting.from, starting.to);
        this.cursor = at;
        return true;
      }
    }
    const target = word ? this.nextWordOffset() : nextGraphemeOffset(this.text, this.cursor);
    const range = this.snapRange(this.cursor, target);
    if (range.from === range.to) return false;
    this.pushUndo();
    this.redoStack = [];
    if (word) this.lastKilled = this.expandRange(range.from, range.to);
    const at = range.from;
    this.deleteRange(range.from, range.to);
    this.cursor = Math.min(at, this.text.length);
    return true;
  }

  killToLineStart(): boolean {
    const start = this.lineStartOffset();
    if (start === this.cursor) return false;
    const range = this.snapRange(start, this.cursor);
    if (range.from === range.to) return false;
    this.pushUndo();
    this.redoStack = [];
    this.lastKilled = this.expandRange(range.from, range.to);
    this.deleteRange(range.from, range.to);
    this.cursor = range.from;
    return true;
  }

  killToLineEnd(): boolean {
    const end = this.lineEndOffset();
    if (end === this.cursor) return false;
    const range = this.snapRange(this.cursor, end);
    if (range.from === range.to) return false;
    this.pushUndo();
    this.redoStack = [];
    this.lastKilled = this.expandRange(range.from, range.to);
    this.deleteRange(range.from, range.to);
    this.cursor = Math.min(this.cursor, this.text.length);
    return true;
  }

  /** Removes the first occurrence of `token` outside rich-text atoms. */
  removeToken(token: string): boolean {
    if (!token) return false;
    let idx = -1;
    let search = 0;
    while (search <= this.text.length) {
      const i = this.text.indexOf(token, search);
      if (i === -1) break;
      const end = i + token.length;
      if (!this.atoms.some((a) => a.from < end && a.to > i)) {
        idx = i;
        break;
      }
      search = i + 1;
    }
    if (idx === -1) return false;
    this.pushUndo();
    this.redoStack = [];
    this.replaceRange(idx, idx + token.length, "");
    this.cursor = clamp(
      this.cursor > idx ? this.cursor - token.length : this.cursor,
      0,
      this.text.length,
    );
    return true;
  }

  yank(): boolean {
    if (!this.lastKilled) return false;
    this.insert(this.lastKilled);
    return true;
  }

  moveLeft(word = false): void {
    if (this.cursor <= 0) return;
    if (word) {
      const target = this.clampPoint(this.prevWordOffset(), "before");
      this.cursor = target;
      return;
    }
    const atom = this.atoms.find((a) => a.from < this.cursor && this.cursor <= a.to);
    if (atom) {
      this.cursor = atom.from;
      return;
    }
    this.cursor = prevGraphemeOffset(this.text, this.cursor);
  }

  moveRight(word = false): void {
    if (this.cursor >= this.text.length) return;
    if (word) {
      const target = this.clampPoint(this.nextWordOffset(), "after");
      this.cursor = target;
      return;
    }
    const atom = this.atoms.find((a) => a.from <= this.cursor && this.cursor < a.to);
    if (atom) {
      this.cursor = atom.to;
      return;
    }
    this.cursor = nextGraphemeOffset(this.text, this.cursor);
  }

  moveHome(doc = false): void {
    const raw = doc ? 0 : this.lineStartOffset();
    this.cursor = this.clampPoint(raw, "before");
  }

  moveEnd(doc = false): void {
    const raw = doc ? this.text.length : this.lineEndOffset();
    this.cursor = this.clampPoint(raw, "after");
  }

  /**
   * History navigation when Up/Down hits top/bottom of draft.
   */
  historyPrev(): boolean {
    if (this.history.length === 0) return false;
    if (this.historyIdx === -1) {
      this.historyDraft = this.toPromptText();
      this.historyIdx = this.history.length - 1;
    } else if (this.historyIdx > 0) {
      this.historyIdx -= 1;
    } else {
      return false;
    }
    this.restorePromptText(this.history[this.historyIdx]!);
    return true;
  }

  historyNext(): boolean {
    if (this.historyIdx === -1) return false;
    if (this.historyIdx < this.history.length - 1) {
      this.historyIdx += 1;
      this.restorePromptText(this.history[this.historyIdx]!);
    } else {
      this.historyIdx = -1;
      this.restorePromptText(this.historyDraft);
    }
    return true;
  }

  /**
   * Apply a TSP native `edit` event (`from`, `to`, `text`, `cursor`, `len`).
   */
  applyNativeEdit(from: number, to: number, insertText: string, cursor: number, len: number): boolean {
    if (len !== this.text.length) return false;
    let f = clamp(from, 0, this.text.length);
    let t = clamp(to, f, this.text.length);
    if (f === t) {
      f = t = this.clampPoint(f, this.cursor <= f ? "after" : "before");
    } else {
      const snapped = this.snapRange(f, t);
      f = snapped.from;
      t = snapped.to;
    }
    const changed = f !== t || insertText.length > 0;
    if (changed) {
      this.pushUndo();
      this.redoStack = [];
      this.replaceRange(f, t, insertText);
    }
    this.cursor = clamp(cursor, 0, this.text.length);
    this.materializeSkills();
    this.cursor = this.clampPoint(this.cursor, "before");
    return true;
  }

  undo(): boolean {
    const snap = this.undoStack.pop();
    if (!snap) return false;
    this.redoStack.push({ text: this.text, cursor: this.cursor, atoms: cloneAtoms(this.atoms) });
    if (this.redoStack.length > 100) this.redoStack.shift();
    this.text = snap.text;
    this.cursor = clamp(snap.cursor, 0, this.text.length);
    this.atoms = cloneAtoms(snap.atoms);
    return true;
  }

  redo(): boolean {
    const snap = this.redoStack.pop();
    if (!snap) return false;
    this.pushUndo();
    this.text = snap.text;
    this.cursor = clamp(snap.cursor, 0, this.text.length);
    this.atoms = cloneAtoms(snap.atoms);
    return true;
  }

  /**
   * Detect active `/` slash command (leading or inline), `--flag` option after a slash
   * command, or `@file` mention at the current caret.
   */
  getCompletionTrigger(): CompletionTrigger | null {
    const before = this.text.slice(0, this.cursor);

    // 1. Slash command at the very start of the composer (no spaces yet)
    if (before.startsWith("/") && !/\s/.test(before)) {
      return {
        kind: "slash",
        triggerStart: 0,
        queryStart: 1,
        queryEnd: this.cursor,
        query: before.slice(1),
      };
    }

    // 2. `--flag` / `-flag` completion after a leading slash command (e.g. `/ck:cook --t`)
    const leadingCmd = /^\/([A-Za-z0-9_:-]+)\s+/.exec(before);
    if (leadingCmd) {
      const flagMatch = /(^|\s)(--?[A-Za-z0-9-]*)$/.exec(before);
      if (flagMatch) {
        const leadingWs = flagMatch[1]!.length;
        const triggerStart = before.length - flagMatch[0].length + leadingWs;
        return {
          kind: "flag",
          triggerStart,
          queryStart: triggerStart,
          queryEnd: this.cursor,
          query: flagMatch[2]!,
          commandName: leadingCmd[1]!,
        };
      }
    }

    // 2b. `--flag` completion after a leading skill atom (e.g. `💡 ck:cook --t`)
    const leadingAtom = this.atoms.find((a) => a.from === 0);
    if (leadingAtom && this.cursor > leadingAtom.to) {
      const afterAtom = this.text.slice(leadingAtom.to, this.cursor);
      if (/^\s/.test(afterAtom)) {
        const flagMatch = /(^|\s)(--?[A-Za-z0-9-]*)$/.exec(before);
        if (flagMatch) {
          const leadingWs = flagMatch[1]!.length;
          const triggerStart = before.length - flagMatch[0].length + leadingWs;
          return {
            kind: "flag",
            triggerStart,
            queryStart: triggerStart,
            queryEnd: this.cursor,
            query: flagMatch[2]!,
            commandName: leadingAtom.data.name,
          };
        }
      }
    }

    // 3. Inline `/skill:...` or `/cmd` after whitespace
    const inlineSlash = /(\s)\/([A-Za-z0-9_:-]*)$/.exec(before);
    if (inlineSlash) {
      const leadingWs = inlineSlash[1]!.length;
      const triggerStart = before.length - inlineSlash[0].length + leadingWs;
      return {
        kind: "slash",
        triggerStart,
        queryStart: triggerStart + 1,
        queryEnd: this.cursor,
        query: inlineSlash[2]!,
        inline: true,
      };
    }

    // 4. `@file` mention preceded by start-of-string or whitespace
    const atMatch = /(^|\s)@([^\s@]*)$/.exec(before);
    if (atMatch) {
      const leadingWs = atMatch[1]!.length;
      const triggerStart = before.length - atMatch[0].length + leadingWs;
      return {
        kind: "file",
        triggerStart,
        queryStart: triggerStart + 1,
        queryEnd: this.cursor,
        query: atMatch[2]!,
      };
    }

    return null;
  }

  /**
   * Replace the active completion token (from triggerStart to queryEnd).
   */
  applyCompletion(trigger: CompletionTrigger, replacement: string): void {
    this.pushUndo();
    this.redoStack = [];
    let from = clamp(trigger.triggerStart, 0, this.text.length);
    let to = clamp(trigger.queryEnd, from, this.text.length);
    if (from === to) {
      from = to = this.clampPoint(from, "after");
    } else {
      const snapped = this.snapRange(from, to);
      from = snapped.from;
      to = snapped.to;
    }
    this.replaceRange(from, to, replacement);
    this.cursor = clamp(from + replacement.length, 0, this.text.length);
    this.materializeSkills();
  }

  /**
   * Highlight skill atoms as OMP-style chips, plus `/command`, command `--flags`,
   * `@path`, and `[Paste #N]` tokens in accent color inside Tern's `editor`.
   */
  getDecorations(): EditorDecor[] {
    const decors: EditorDecor[] = [];

    for (const atom of this.atoms) {
      decors.push({
        from: atom.from,
        to: atom.to,
        s: "customMessageLabel strong",
        atom: true,
        richAtom: { ...atom.data },
        plain: atom.plain,
      });
    }

    const overlapsAtom = (from: number, to: number) =>
      this.atoms.some((a) => a.from < to && a.to > from);
    const pushAccent = (from: number, to: number) => {
      if (from >= to || overlapsAtom(from, to)) return;
      decors.push({ from, to, s: "accent" });
    };

    // Leading & inline slash commands / skills
    const slashRegex = /(^|\s)(\/[A-Za-z0-9_:-]+)/g;
    let m: RegExpExecArray | null;
    while ((m = slashRegex.exec(this.text)) !== null) {
      const from = m.index + m[1]!.length;
      const to = from + m[2]!.length;
      pushAccent(from, to);
    }

    // Command flags when prompt begins with a slash command
    if (/^\/[A-Za-z0-9_:-]+\s/.test(this.text)) {
      const flagRegex = /(\s)(--[A-Za-z0-9-]+)/g;
      while ((m = flagRegex.exec(this.text)) !== null) {
        const from = m.index + m[1]!.length;
        const to = from + m[2]!.length;
        pushAccent(from, to);
      }
    }

    // @path tokens
    const atRegex = /(^|\s)(@[^\s@]+)/g;
    while ((m = atRegex.exec(this.text)) !== null) {
      const from = m.index + m[1]!.length;
      const to = from + m[2]!.length;
      pushAccent(from, to);
    }

    // Collapsed large paste placeholder tokens: `[Paste #1, +24 lines]`
    const pasteRegex = /\[Paste #\d+(?:,[^\]]*)?\]/g;
    while ((m = pasteRegex.exec(this.text)) !== null) {
      pushAccent(m.index, m.index + m[0].length);
    }

    decors.sort((a, b) => a.from - b.from);
    return decors;
  }

  // ---- Rich-text atom helpers ----

  /** Convert complete `/skill` tokens (followed by whitespace) into rich skill atoms. */
  private materializeSkills(): void {
    const resolve = this.skillResolver;
    if (!resolve) return;
    let pos = 0;
    while (pos < this.text.length) {
      const re = /(^|[\s])(\/[A-Za-z0-9_:-]+)(?=[\s])/g;
      re.lastIndex = pos;
      const match = re.exec(this.text);
      if (!match) break;
      const from = match.index + match[1]!.length;
      const to = from + match[2]!.length;
      if (this.atoms.some((a) => a.from < to && a.to > from)) {
        pos = to;
        continue;
      }
      const plain = match[2]!;
      const resolved = resolve(plain.slice(1));
      if (!resolved) {
        pos = to;
        continue;
      }
      const label = `${SKILL_ICON} ${resolved.name}`;
      const delta = label.length - plain.length;
      const atom: EditorAtom = {
        from,
        to: from + label.length,
        data: {
          type: "skill",
          name: resolved.name,
          ...(resolved.path ? { path: resolved.path } : {}),
        },
        label,
        plain,
      };
      const cur = this.cursor;
      if (cur >= to) this.cursor = cur + delta;
      else if (cur > from) this.cursor = from + label.length;
      const shifted: EditorAtom[] = [];
      for (const a of this.atoms) {
        if (a.to <= from) shifted.push(a);
        else if (a.from >= to) shifted.push({ ...a, from: a.from + delta, to: a.to + delta });
      }
      shifted.push(atom);
      shifted.sort((a, b) => a.from - b.from);
      this.atoms = shifted;
      this.text = this.text.slice(0, from) + label + this.text.slice(to);
      pos = atom.to;
    }
  }

  private restorePromptText(text: string): void {
    this.text = text;
    this.atoms = [];
    this.cursor = text.length;
    this.materializeSkills();
    this.cursor = this.text.length;
  }

  /** Replace display range `[from, to)` with `insert`, shifting/removing atoms. */
  private replaceRange(from: number, to: number, insert: string): void {
    const delta = insert.length - (to - from);
    const next: EditorAtom[] = [];
    for (const a of this.atoms) {
      if (a.to <= from) next.push(a);
      else if (a.from >= to) next.push({ ...a, from: a.from + delta, to: a.to + delta });
    }
    this.text = this.text.slice(0, from) + insert + this.text.slice(to);
    this.atoms = next;
  }

  private deleteRange(from: number, to: number): void {
    if (from >= to) return;
    this.replaceRange(from, to, "");
    this.cursor = clamp(this.cursor, 0, this.text.length);
  }

  /** Moves a collapsed offset out of any atom (to its start or end). */
  private clampPoint(pos: number, bias: "before" | "after"): number {
    const p = clamp(pos, 0, this.text.length);
    for (const a of this.atoms) {
      if (p <= a.from) break;
      if (p < a.to) return bias === "before" ? a.from : a.to;
    }
    return p;
  }

  /** Widens `[from, to)` to cover any atom it touches; a collapsed range snaps to an atom edge. */
  private snapRange(from: number, to: number): { from: number; to: number } {
    let f = clamp(from, 0, this.text.length);
    let t = clamp(to, f, this.text.length);
    if (f === t) {
      const p = this.clampPoint(f, "before");
      return { from: p, to: p };
    }
    for (const a of this.atoms) {
      if (a.from >= t) break;
      if (a.to > f) {
        if (f > a.from) f = a.from;
        if (t < a.to) t = a.to;
      }
    }
    return { from: f, to: t };
  }

  /** Canonical prompt text for display range `[from, to)` (assumed atom-snapped). */
  private expandRange(from: number, to: number): string {
    if (from >= to) return "";
    let out = "";
    let p = from;
    for (const a of this.atoms) {
      if (a.to <= from) continue;
      if (a.from >= to) break;
      if (a.from > p) out += this.text.slice(p, a.from);
      out += a.plain;
      p = a.to;
    }
    if (p < to) out += this.text.slice(p, to);
    return out;
  }

  private pushUndo(): void {
    this.undoStack.push({ text: this.text, cursor: this.cursor, atoms: cloneAtoms(this.atoms) });
    if (this.undoStack.length > 100) this.undoStack.shift();
  }

  private lineStartOffset(): number {
    const nl = this.text.lastIndexOf("\n", Math.max(0, this.cursor - 1));
    return nl === -1 ? 0 : nl + 1;
  }

  private lineEndOffset(): number {
    const nl = this.text.indexOf("\n", this.cursor);
    return nl === -1 ? this.text.length : nl;
  }

  private prevWordOffset(): number {
    let i = this.cursor;
    while (i > 0 && /\s/.test(this.text[i - 1]!)) i--;
    while (i > 0 && !/\s/.test(this.text[i - 1]!)) i--;
    return i;
  }

  private nextWordOffset(): number {
    let i = this.cursor;
    while (i < this.text.length && !/\s/.test(this.text[i]!)) i++;
    while (i < this.text.length && /\s/.test(this.text[i]!)) i++;
    return i;
  }
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function prevGraphemeOffset(str: string, cursor: number): number {
  if (cursor <= 0) return 0;
  // Handle UTF-16 surrogate pairs cleanly
  const prev = cursor - 1;
  if (prev > 0) {
    const lo = str.charCodeAt(prev);
    const hi = str.charCodeAt(prev - 1);
    if (lo >= 0xdc00 && lo <= 0xdfff && hi >= 0xd800 && hi <= 0xdbff) {
      return prev - 1;
    }
  }
  return prev;
}

function nextGraphemeOffset(str: string, cursor: number): number {
  if (cursor >= str.length) return str.length;
  const hi = str.charCodeAt(cursor);
  if (hi >= 0xd800 && hi <= 0xdbff && cursor + 1 < str.length) {
    const lo = str.charCodeAt(cursor + 1);
    if (lo >= 0xdc00 && lo <= 0xdfff) return cursor + 2;
  }
  return cursor + 1;
}
