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
