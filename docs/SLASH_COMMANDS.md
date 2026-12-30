# Slash command screens (`agy-omp`)

Every command in `agy-omp` starts with `/` in the composer. Typing `/` opens the command palette below the composer: **Recent** commands appear first, followed by the built-ins grouped by session / Antigravity, then skills. Type to filter, use `Up` / `Down` to move, `Tab` to accept the completion, `Enter` to run an instant command, and `Esc` to close.

![Slash command palette](screenshots/slash/slash-menu.png)

## Quick reference

| Slash command | Aliases / keys | Screen | What it does |
| --- | --- | --- | --- |
| `/help` | `?` with an empty prompt | [Help & shortcuts](#help) | Shows keys, session commands, and Antigravity-native commands. |
| `/model` | `Alt+P`, `Ctrl+M` | [Model picker](#model) | Picks the model + effort slider, including Orchestrator profiles. |
| `/mode` | `Alt+M` | [Mode picker](#mode) | Picks execution mode: Default, Accept edits, Auto, Plan, or YOLO. |
| `/yolo` | `/yolo on`, `/yolo status` | [YOLO full permission](#yolo) | Enables full-permission YOLO mode, locked for the current session. |
| `/orchestrator` | `/orch`, `/worker`, `Alt+O` | [Orchestrator menu](#orchestrator) | Configures Planner → Worker models, presets, and worker reload. |
| `/skills` | `/skill`, `Alt+S`, `Ctrl+K` | [Skills browser](#skills) | Searches and invokes all skills, with `--flag` hints. |
| `/effort` | `Shift+Tab`, `Alt+T` | [Effort picker](#effort) | Changes the reasoning effort level for the current model. |
| `/usage` | `/quota`, `Alt+U` | [Usage panel](#usage) | Shows the 5-hour and weekly Antigravity quota. |
| `/context` | `/ctx`, `/status`, `Alt+I` | [Context panel](#context) | Inspects context window, model, mode, orchestrator, and session info. |
| `/agents` | `/hub`, `/subagents`, `Alt+A`, `Ctrl+A` (empty prompt) | [Agent Hub](#agents) | Master + subagent roster, unified Activity log, filters, copy & full transcripts. |
| `/tree` | `/explorer` | [Session Explorer](#session-explorer) | Fork/branch tree, full-text session search, folder & time filters. |
| `/git` | — | [Git UI](#git) | Changed files + recent commits, diff viewer, hunk/line staging, discard confirmation, commit box. |
| `/config` | `/settings` | [Settings](#config) | Opens the unified Antigravity + Orchestrator settings picker. |
| `/sessions` | `/resume` | [Sessions picker](#sessions) | Browses and resumes an earlier Antigravity session. |
| `/new` | — | Inline toast | Starts a fresh session (also resets the YOLO lock). |
| `/fork` | — | Inline toast | Forks the current conversation into a new session branch. |
| `/copy` | — | Inline toast | Copies the last assistant answer (OSC 52). |
| `/clear` | — | Inline action | Clears the visible transcript while keeping the active session. |
| `/skill:<name>` | `/<skill> ...` | Composer insertion | Invokes a skill at the start of a prompt or inline with arguments/flags. |
| `/quit` | `/exit` | — | Leaves `agy-omp` cleanly. |

## Slash palette (`/`)

![Slash command palette](screenshots/slash/slash-menu.png)

The palette opens as soon as `/` is typed, anchored under the composer. **Recent** commands come from the MRU list saved in `${XDG_CONFIG_HOME:-~/.config}/agy-omp/settings.json`, so frequent commands stay one `Enter` away. The status column on the right shows the active shortcut or value (for example `High` for `/effort`, `Default` for `/mode`, `Gemini Helium` for `/model`).

## Help

![Help and shortcuts overlay](screenshots/slash/help.png)

`/help` (or `?` on an empty prompt) opens the full reference: editing keys, control keys, session commands, and any Antigravity-native commands advertised by ACP.

## Model

![Model picker](screenshots/slash/model.png)

`/model` (also `Alt+P` / `Ctrl+M`) opens the model list with provider scopes (All, Orchestrator, Google Gemini, Anthropic Claude), per-model descriptions, and the reasoning-effort slider at the top. Selections are synced with `agy`'s `settings.json` when Sync is on.

## Mode

![Mode picker with YOLO full permission](screenshots/slash/mode.png)

`/mode` (also `Alt+M`) lists the modes advertised by Antigravity ACP plus the virtual **YOLO** mode, shown with a **Full permission** badge. The current mode is marked and remembered as the default for new sessions (except YOLO — see below).

## YOLO

![YOLO enabled — full permission locked for the session](screenshots/slash/yolo-enabled.png)

`/yolo` enables **YOLO**, which is **full permission**: the proxy switches the upstream backing mode to `auto` (or the most permissive advertised mode) and auto-approves every `session/request_permission` prompt without asking.

![YOLO locked — switching modes is refused](screenshots/slash/yolo-locked.png)

Like Antigravity CLI's full-permission session flag, once YOLO is entered it is **locked for that session**:

- `/mode <other>`, the mode picker's other entries, and `/config`'s execution mode row are disabled / refused.
- `/yolo off` while YOLO is ON returns a locked notice instead of disabling it.
- Upstream `current_mode_update` / `config_option_update` notifications cannot downgrade it.
- YOLO is **never persisted** as `defaultMode` (a legacy saved `"yolo"` is ignored on load), so a new session or app restart starts in your normal saved mode again.
- Run `/new` (or restart `agy-omp`) to leave YOLO and pick another mode.
- Launching with `--dangerously-skip-permissions` also locks the session in YOLO until the app restarts.

## Orchestrator

![Orchestrator menu](screenshots/slash/orchestrator.png)

`/orchestrator` (aliases `/orch`, `/worker`, shortcut `Alt+O`) configures the Orchestrator **Planner** and **Worker (Executor)** models, applies Neon/Carbon presets, switches Orchestrator model, and reloads the ACP worker. Changes are written to `~/.gemini/antigravity-cli/settings.json`.

## Skills

![Skills browser](screenshots/slash/skills.png)

`/skills` (also `/skill`, `Alt+S`, `Ctrl+K`) opens a searchable modal browser for ClaudeKit `ck:*`, Project, OMP, and Antigravity plugin skills, with scope tabs, preview, and a Flags column. Typing `/skill:<name>` in the composer inserts a skill invocation; flags such as `--tdd`, `--hard`, or `--fast` autocomplete after it.

## Effort

![Effort picker](screenshots/slash/effort.png)

`/effort` (also `Shift+Tab` to cycle, `Alt+T`) changes the thinking/reasoning level (Low / Medium / High / Extra) for the active model.

## Usage

![Usage panel](screenshots/slash/usage.png)

`/usage` (also `/quota`, `Alt+U`) fetches the live Antigravity quota (`agy usage --json`) and shows 5-hour and weekly windows per model group, remaining percentages, reset countdowns, and session token usage.

## Context

![Context panel](screenshots/slash/context.png)

`/context` (also `/ctx`, `/status`, `Alt+I`) opens the Context & Session panel with session ID, workspace, model, effort, mode, Orchestrator pair, context tokens, turns, skills, and tool count.

## Agents

![Agent Hub — Agents tab](screenshots/features/agents-tab.png)

![Agent Hub — Activity log](screenshots/features/agents-activity.png)

`/agents` (aliases `/hub`, `/subagents`; `Alt+A`, or `Ctrl+A` when the prompt is empty) opens the **Agent Hub**: a tree picker with the **Master** row followed by every subagent Antigravity spawned (`invoke_subagent`). Subagent progress is read read-only from Antigravity's local store (`~/.gemini/antigravity-cli/conversation_summaries.db` and brain `transcript_full.jsonl`), so live tool activity, step counts, model and latest output appear while the worker runs.

- **Agents tab** — rows show role/type badges, status, current tool activity, tool count and elapsed time in Tools/Time columns. The side preview shows task, current activity, latest output and recent transcript steps; `Enter` toggles the expanded **full transcript** (all steps, full task/output).
- **Activity tab** — press `Tab` (or click the tab) for the merged activity log across Master and every worker: tool calls, text, thoughts and terminal status events (newest first, with an `Ago` column). `Enter` expands an event's full detail.
- `Alt+F` cycles the active tab filter: agents by status (`all → running → done → failed`), or activity by kind (`all → tool → text → thought → status`).
- `Ctrl+Y` copies the selected item to the clipboard: the full transcript of a selected agent, the master summary on the Master row, or the full body of an activity event.
- Typing in the picker fuzzy-filters by label/detail; the status line shows the active tab, count and filter.
- While workers are live, the hub refreshes automatically (polling only runs while a turn or subagent is active).
- A pinned subagents HUD above the composer lists running/recent workers; click it (or press `Alt+A` / `Ctrl+A`) to open the hub.
- `Esc` closes the hub. `Ctrl+C` cancels an in-flight turn as usual.

## Session Explorer

![Session Explorer — fork tree](screenshots/features/session-explorer-tree.png)

![Session Explorer — full-text search](screenshots/features/session-explorer-search.png)

`/tree` (alias `/explorer`) opens the **Session Explorer**, a read-only view over Antigravity's local conversation store (`conversation_summaries.db`, its FTS5 index, and `conversation_parents`). It never writes to the database and makes no network calls.

- **Current tree** tab — the fork/branch tree around the active session: ancestors, the current session, descendant forks and sibling branches (from `conversation_parents`, falling back to `parent_conversation_id` for subagent children). Rows are indented by depth and badged `current` / `parent` / `fork` / `branch`.
- **This folder** tab — recent sessions in the current workspace.
- **All folders** tab — recent sessions across every workspace, with the workspace shown under each title.
- **Search** — typing in the picker searches the local full-text index (title, workspace, user and agent message bodies) for the folder/all tabs; matches show a snippet under the row and in the side preview. The tree tab fuzzy-filters its rows client-side.
- **Time filter** — `Alt+T` cycles `all time → last 7 days → last 30 days` for the folder/all tabs; the subtitle shows the active range.
- **Preview** — session ID, title, workspace, modified time/age, step count, status, agent, parent, tree relation, pinned/active flags, search match snippet and preview.
- `Tab` cycles the three tabs, `Enter` resumes the selected session, and `Esc` closes the explorer.

## Git

![Git UI — working tree, staging sidebar and split diff](screenshots/features/git-main.png)

![Git UI — hunk / line selection](screenshots/features/git-hunk-lines.png)

![Git UI — historical commit diff](screenshots/features/git-commit-diff.png)

`/git` opens a full-screen git view: **Staged Changes**, **Changes** and **Recent commits** in the sidebar, the selected file's or commit's diff on the right (Tern's diff renderer with Split / Unified modes), and a commit box below. Everything runs local `git` commands only.

| Key | Action |
| --- | --- |
| `Up` / `Down`, `j` / `k`, `[` / `]` | Move between changed files and recent commits (loads the diff) |
| `Home` / `End` | Jump to the first / last row |
| `Alt+Down` / `Alt+Up` | Select the next / previous hunk in the diff |
| `Shift+Down` / `Shift+Up` | Select changed lines within the active hunk (range) |
| `Space` / `Enter` | Stage or unstage the selected file; on a commit row, copy its full hash |
| `s` / `u` | Stage / unstage the selected hunk (or selected lines); falls back to whole-file staging when partial staging is not available |
| `a` / `Shift+A` | Stage all / unstage all |
| `x` (press twice within 5s) | Discard the active hunk or selected lines in the working tree (unstaged only; `Delete` twice discards the whole file) |
| `Delete` (twice) | Discard the selected file: restores modified/deleted files, removes untracked files; refuses staged files |
| `v` | Toggle Split / Unified diff view |
| `r` | Refresh files, commits and diff |
| `c` | Enter commit message mode: type, `Enter` commits, `Esc` cancels |
| `Esc` / `q` | Close the Git UI |

Details:

- The diff header shows the active `Hunk X/Y` and any selected-line summary (`Selected N lines (+a −b)`) with clickable `Stage hunk` / `Discard hunk` (or `Unstage hunk` for staged files) buttons. Clicking a changed line in the diff selects that hunk/line.
- **Partial hunk/line staging** applies to modified files; added, deleted, renamed, conflicted and untracked files fall back safely to whole-file stage/unstage (the hunk bar is hidden).
- **Recent commits** shows the latest commits (hash, subject, author, relative date); selecting one shows its read-only patch (`git show`) in the diff pane, with no hunk toolbar.
- **Discard is guarded**: the first `x` / `Delete` (or button click) only arms a 5-second confirmation banner; the same action again performs the discard. Staged files must be unstaged first.
- Commit rows copy the full SHA on `Space`/`Enter`; double-clicking a file row stages/unstages it.
- Footer buttons mirror the actions (`Stage all`, `Unstage all`, view toggle, `Refresh`, `Close`). Outside a repository the overlay says so and still closes cleanly.

## Config

![Settings picker](screenshots/slash/config.png)

`/config` (alias `/settings`) opens the unified settings picker: Models & Orchestrator, Session & ACP, Display & Chat, Composer & Input, and Shortcuts. The execution-mode row is disabled while YOLO is locked.

## Sessions

![Sessions picker](screenshots/slash/sessions.png)

`/sessions` (alias `/resume`) lists earlier Antigravity sessions with title, workspace, relative timestamp, and preview. `Tab` toggles folder scoping, `Ctrl+D` deletes with confirmation, and `Enter` resumes the selected session.

## Inline-only commands

These commands do not open a separate screen; they show a toast or act on the transcript immediately:

- **`/new`** — starts a fresh session and resets a locked YOLO mode; shows `New session started`.
- **`/fork`** — forks the current session into a new branch (YOLO stays locked if it was active).
- **`/copy`** — copies the last assistant answer via OSC 52 and toasts `Copied last answer to clipboard`.
- **`/clear`** — clears the visible transcript while keeping the active session.
- **`/quit`** (`/exit`) — exits `agy-omp` and prints the resume hint.
