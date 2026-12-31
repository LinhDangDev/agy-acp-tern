# Changelog

## 1.1.1 — 2026-12-31

### Changed

- **OMP-style skill chips in the composer**: skill slash commands (`/ck:*`, project/OMP/local skills, `/skill:<name>`) render as rich-text atoms — Nerd Font lightbulb glyph + bold theme label (`customMessageLabel strong`) — with Tern `richAtom` metadata (click opens `SKILL.md`), atom-aware cursor/backspace/undo/word-motion handling, and canonical `/command` expansion when sending. Flags and inline completions still work after a chip.
- **Question overlay legibility**: `ask_question` overlay now uses an opaque card surface and stronger dim backdrop instead of the see-through modal glass, so the question text and options are readable over the transcript.
- **Larger question panel with minimize / resume**: the `ask_question` popup now uses a wider (940px) card, readable option rows, question tabs (`Q1`, `Q2`, answered ✓), single/multi-select badges and Recommended markers. Press `m` (or click **Minimize**) to collapse it into a slim top bar that leaves the chat visible; press `m` / `Enter` / `Esc` or click **Resume** (or any question tab) to reopen the exact question with all answers kept, so questions can be revisited and re-answered before submitting.
- **OMP-style web search tool cards**: Antigravity `search_web` calls render as a rich Web search card with `Parallel · N sources` meta and a 3-column source grid (letter badge, domain · age, 2-line linked title) using Tern's built-in OMP source sheet; Supports `Cards` (grid), `List` (stacked rows), and `Summary` (answer text only) layouts, clickable links, and `No sources returned` fallback. Search calls are detected from `search_web`/`web_search` names, `Web search` titles, or `{domain, query}` search inputs, and sources are parsed from structured `rawOutput`, `resource_link` citations, and Markdown source lists.
- **Tool call display & suggested presets in Settings**: Preferences › Display › **Transcript & Tools** now has **Tool call display** (`OMP Cards` / `Compact` / `Minimal`) and **Web search results** (`Cards` / `List` / `Summary`) controls. A **Suggested preset** row summarises the tools used in the current session (e.g. `search_web ×3 · read_file ×12`) and applies a matching preset — **Web research** (rich source cards), **Coding** (rich file/diff cards with compact web list), or **OMP Cards** when no calls exist — with a toast confirmation.

### Fixed

- **Space toggling in `ask_question`**: pressing Space now toggles multi-select options when Tern delivers the raw space key event (previously only Kitty `space` events were recognized); preferences controls accept raw space the same way.

## 1.1.0 — 2026-12-31

OMP-style local workflow release: interactive questions, Agent Hub, Session Explorer, advanced Git UI, and fixed effort slider ordering.

### Added

- **Interactive `ask_question` popup**: the ACP client advertises form elicitation support (`elicitation/create`) and renders Antigravity's structured questions (single-select, multi-select, optional free-form `Other`) in a modal popup. Answering sends the selected option values back so the turn continues instead of leaving the question tool pending and the UI stuck; `Esc` cancels the question.
- **Agent Hub & pinned subagents HUD** (OMP master–worker style): `Alt+A` (or `Ctrl+A` on an empty prompt, or `/agents`) opens a tree picker with the Master row and every subagent (role/type, status, task, live tool activity, model, tools, elapsed time, expandable transcript preview). Subagent state is discovered read-only from Antigravity's local conversation store (`conversation_summaries.db` + brain transcripts). A pinned HUD above the composer lists running/recent workers and opens the hub on click.
- **Agent Hub advanced (local-only)**: `Tab` switches between Agents and merged Activity tabs; `Alt+F` cycles status/kind filters; `Ctrl+Y` copies selected agent transcript, master summary or activity event; `Enter` expands full transcript/task/output/activity detail; hub auto-refreshes while workers are live.
- **Session Explorer (`/tree`, alias `/explorer`)**: read-only browser over Antigravity's local `conversation_summaries.db` + FTS5 + `conversation_parents`: Current tree (fork/branch ancestors/descendants with depth badges), This folder, All folders, full-text session search with snippets, time filter (`Alt+T`: all/7d/30d), preview pane (workspace, steps, status, relation, snippet) and `Enter` to resume. Nothing writes to the database or network.
- **Git UI (`/git`)**: full-screen OMP-style git view with Staged Changes / Changes sidebar, per-file diff viewer (Split / Unified, syntax highlighting via Tern's `diff` node), per-file and bulk stage/unstage, and an inline commit message editor (`c` → type → `Enter` commits). Keys: `Up`/`Down` or `[`/`]` move, `Space`/`Enter` stage/unstage file, `a`/`Shift+A` stage/unstage all, `v` toggles Split/Unified, `r` refreshes, `Esc`/`q` closes.
- **Git UI advanced (local-only)**: hunk/line navigation and partial staging (`Alt+↑/↓` hunk, `Shift+↑/↓` select changed lines, `s`/`u` stage/unstage selected hunk/lines via `git apply --cached`), discard with two-step confirmation (`x` hunk/lines, `Delete` file; unstaged only), Recent commits list with read-only `git show` diff view and SHA copy, diff header with clickable `Stage hunk` / `Discard hunk` / `Unstage hunk` buttons. Non-modified/untracked files fall back to whole-file operations. No network, no agy auth/quota changes.
- **Installer terminal UI** in `install.sh` and `install.ps1`: banner with release/target, four numbered steps, live download progress bar, SHA-256 verification result, installed paths, and summary with next steps. Disable with `NO_COLOR=1` or `AGY_OMP_PLAIN=1`; non-TTY output stays plain.
- **Slash command screens gallery**: captured screens for `/`, `/help`, `/model`, `/mode`, `/yolo`, `/orchestrator`, `/skills`, `/effort`, `/usage`, `/context`, `/config`, and `/sessions`, documented in `docs/SLASH_COMMANDS.md` and embedded in the README.
- **Feature screenshots**: Agent Hub (Agents + Activity), Session Explorer (tree + search), and Git UI (working tree, hunk/line selection, commit diff) captured in `docs/screenshots/features/` and embedded in the README and `docs/SLASH_COMMANDS.md`.

### Changed

- **YOLO is now full permission and session-locked** in both the standalone UI and ACP proxy, matching the Antigravity CLI full-permission session flag: once enabled for a session, mode changes, `/yolo off`, and downstream mode updates are refused (other mode picker entries are disabled). YOLO is never persisted as `defaultMode`; legacy saved `"yolo"` values are ignored; `/new` (or restarting) resets the lock.
- `/yolo` status and notices now describe YOLO as full permission locked for the session.

### Fixed

- **Effort slider ordering**: the thinking-effort slider in the model picker now sorts steps lowest→highest (`low → medium → high → xhigh`/`extra`), so the fill no longer looks inverted when Antigravity returns option lists out of order (previously `high, xhigh, medium, low` filled `xhigh` at 33% and `medium` at 67%).
- **Pending question turn freeze**: `ask_question` no longer leaves the tool pending forever when the client did not advertise elicitation support.

## 1.0.0 — 2026-12-28

First stable release of agy-omp.

### Highlights

- **Standalone OMP-style TSP UI** (`agy-omp`): welcome screen, Markdown + tables + inline SVG transcript, tool cards with diff preview, inline permission approval, command palette, and composer-anchored pickers.
- **Transparent ACP stdio proxy** (`agy-acp-omp`): Orchestrator Planner/Worker/Preset dropdowns, default model & mode sync, virtual YOLO mode, clean `/` skill autocomplete, and zero-token local commands (`/orch`, `/skills`, `/usage`, `/yolo`).
- **Tern launcher plugin**: launch, continue, and auto-resume interrupted `agy-omp` sessions across Tern daemon or machine restarts.
- **Prebuilt single-file binaries** for Windows x64 and Linux/Ubuntu (x64 + arm64), published with `SHA256SUMS` on GitHub Releases.
- **One-line installers**: `install.sh` (Linux/Ubuntu) and `install.ps1` (Windows) download, verify, install both commands, and set up `PATH` where needed.
- **Unified binary dispatch**: the same executable runs the standalone UI as `agy-omp` and the ACP proxy as `agy-acp-omp` (or with `AGY_OMP_MODE=proxy`).
