<p align="center">
  <img src="docs/assets/icon.png" alt="agy-omp icon" width="96">
</p>

# agy-omp

<p align="center">
  <a href="https://github.com/LinhDangDev/agy-acp-tern/stargazers"><img src="https://img.shields.io/github/stars/LinhDangDev/agy-acp-tern?style=flat-square&logo=github&label=Stars" alt="GitHub stars"></a>
  <a href="https://github.com/LinhDangDev/agy-acp-tern/graphs/contributors"><img src="https://img.shields.io/github/contributors/LinhDangDev/agy-acp-tern?style=flat-square&logo=github&label=Contributors" alt="GitHub contributors"></a>
  <a href="https://github.com/LinhDangDev/agy-acp-tern/network/members"><img src="https://img.shields.io/github/forks/LinhDangDev/agy-acp-tern?style=flat-square&logo=github&label=Forks" alt="GitHub forks"></a>
  <a href="https://github.com/LinhDangDev/agy-acp-tern/issues"><img src="https://img.shields.io/github/issues/LinhDangDev/agy-acp-tern?style=flat-square&logo=github&label=Issues" alt="GitHub issues"></a>
  <a href="https://linhdangdev.github.io/agy-acp-tern/"><img src="https://img.shields.io/badge/Website-live-38bdf8?style=flat-square&logo=googlechrome&logoColor=white" alt="Website"></a>
  <img src="https://img.shields.io/github/license/LinhDangDev/agy-acp-tern?style=flat-square&label=License" alt="MIT License">
  <img src="https://img.shields.io/github/v/release/LinhDangDev/agy-acp-tern?style=flat-square&label=Release" alt="Latest release">
  <img src="https://img.shields.io/github/last-commit/LinhDangDev/agy-acp-tern?style=flat-square&logo=github&label=Last%20commit" alt="Last commit">
</p>

OMP-style **Tern Surface Protocol (TSP)** UI and transparent **ACP stdio proxy** for **Google Antigravity** (`agy acp --process-per-session`).

Uses Tern's native `omp.editor`, `omp.working`, `omp.welcome`, `omp.user`, `omp.assistant`, `omp.thinking`, `omp.run`, `omp.overlay.permission`, `omp.autocomplete`, and `omp.overlay.hotkeys` TSP roles (matching `tern acp` layout, Fold Work, Fold Thinking, `+A -R` diff review, composer-anchored pickers, OSC 7501/9;4 status, SVG logo blob upload, and native IME editing).

**New in v1.1.1:** OMP-style **skill chips** in the composer, a larger **`ask_question` panel** with question tabs and **Minimize / Resume** (keeping answers and letting you reopen any question), OMP-style **Web search source cards** (3-column grid parsed from `search_web`/`web_search` output, citations and Markdown sources), and **Settings › Display & Chat** controls for **Tool call display** (`OMP Cards` / `Compact` / `Minimal`), **Web search results** (`Cards` / `List` / `Summary`) plus a usage-based **Suggested preset** (Web research / Coding / OMP Cards).

**New in v1.1.0:** OMP-style **Agent Hub** (master–worker roster + unified Activity log), **Session Explorer** (fork tree, local full-text session search, folder/time filters), **Git UI** (Split/Unified diff, hunk/line staging, guarded discard, recent-commit diff viewer, commit box), interactive **`ask_question`** popups, and a fixed effort-slider ordering. All of these run locally against Antigravity's existing local store or local `git` commands — no auth, quota, telemetry, or network behavior is changed.

## Screenshots

<p align="center">
  <img src="docs/screenshots/welcome.png" alt="agy-omp welcome screen inside Tern" width="880">
</p>

| Markdown, tables & inline SVG | Mode picker with virtual YOLO |
| --- | --- |
| <img src="docs/screenshots/chat.png" alt="Markdown reply with a table, code block, and inline SVG" width="440"> | <img src="docs/screenshots/mode-picker.png" alt="Mode picker including the virtual YOLO mode" width="440"> |
| **Permission approval with diff preview** | **Searchable skills browser** |
| <img src="docs/screenshots/approval.png" alt="Inline permission approval card with a diff preview" width="440"> | <img src="docs/screenshots/skills.png" alt="Searchable skills browser with preview" width="440"> |

### Agent Hub, Session Explorer & Git UI (new in 1.1)

| Agent Hub — Agents tab | Agent Hub — Activity log |
| --- | --- |
| <img src="docs/screenshots/features/agents-tab.png" alt="Agent Hub showing master and subagents with status, task, tools, time and transcript preview" width="440"> | <img src="docs/screenshots/features/agents-activity.png" alt="Agent Hub Activity tab with merged tool events and filter" width="440"> |
| **Session Explorer — current fork tree** | **Session Explorer — full-text search** |
| <img src="docs/screenshots/features/session-explorer-tree.png" alt="Session Explorer showing the fork and branch tree around the current session" width="440"> | <img src="docs/screenshots/features/session-explorer-search.png" alt="Session Explorer full-text search with match snippets" width="440"> |
| **Git UI — working tree & staging** | **Git UI — hunk / line selection** |
| <img src="docs/screenshots/features/git-main.png" alt="Git UI with staged/changes/recent commits sidebar and split diff" width="440"> | <img src="docs/screenshots/features/git-hunk-lines.png" alt="Git UI hunk and line selection with Stage lines / Discard lines actions" width="440"> |
| **Git UI — recent commit diff** | |
| <img src="docs/screenshots/features/git-commit-diff.png" alt="Git UI showing a historical commit patch read-only" width="440"> | |

### Slash command screens

Every slash command has a dedicated screen in [`docs/SLASH_COMMANDS.md`](docs/SLASH_COMMANDS.md). A few highlights:

| Slash palette (`/`) | Help (`/help`) |
| --- | --- |
| <img src="docs/screenshots/slash/slash-menu.png" alt="Slash command palette with Recent and Session groups" width="440"> | <img src="docs/screenshots/slash/help.png" alt="Help and keyboard shortcuts overlay" width="440"> |
| **Model (`/model`)** | **Mode (`/mode`)** |
| <img src="docs/screenshots/slash/model.png" alt="Model picker with scopes and effort slider" width="440"> | <img src="docs/screenshots/slash/mode.png" alt="Mode picker with YOLO full permission" width="440"> |
| **YOLO full permission (`/yolo`)** | **YOLO locked (cannot switch modes)** |
| <img src="docs/screenshots/slash/yolo-enabled.png" alt="YOLO enabled with full permission toast and composer chip" width="440"> | <img src="docs/screenshots/slash/yolo-locked.png" alt="Attempting to change mode while YOLO is locked" width="440"> |
| **Orchestrator (`/orchestrator`)** | **Usage (`/usage`)** |
| <img src="docs/screenshots/slash/orchestrator.png" alt="Orchestrator Planner and Worker menu" width="440"> | <img src="docs/screenshots/slash/usage.png" alt="5-hour and weekly Antigravity quota usage panel" width="440"> |
| **Context (`/context`)** | **Config (`/config`)** |
| <img src="docs/screenshots/slash/context.png" alt="Context and session info panel" width="440"> | <img src="docs/screenshots/slash/config.png" alt="Unified settings picker" width="440"> |
| **Sessions (`/sessions`)** | **Effort (`/effort`)** |
| <img src="docs/screenshots/slash/sessions.png" alt="Session browser for resuming earlier conversations" width="440"> | <img src="docs/screenshots/slash/effort.png" alt="Reasoning effort picker" width="440"> |

## Prerequisites

- Google Antigravity CLI (`agy`) on `PATH`
- [Tern](https://stencil.so/tern) terminal
- [Bun](https://bun.sh/) on `PATH` only when installing from source or developing — prebuilt release binaries bundle their own runtime

## Installation

### Quick install (prebuilt release binaries)

Release binaries are single-file executables for **Windows x64** and **Linux / Ubuntu** (x64 & arm64). Download them from [Releases](https://github.com/LinhDangDev/agy-acp-tern/releases/latest) or use an installer:

**Linux / Ubuntu**

```sh
curl -fsSL https://raw.githubusercontent.com/LinhDangDev/agy-acp-tern/main/install.sh | sh
```

**Windows (PowerShell)**

```powershell
irm https://raw.githubusercontent.com/LinhDangDev/agy-acp-tern/main/install.ps1 | iex
```

Pin a specific release with `... | sh -s -- --version 1.1.0` (Linux) or `& ([scriptblock]::Create((irm https://raw.githubusercontent.com/LinhDangDev/agy-acp-tern/main/install.ps1))) -Version 1.1.0` (Windows).

The installers render a styled terminal UI when run interactively: a release/target banner, four numbered steps (`[1/4] Resolving release` → `[4/4] Installing binaries`), a live download progress bar, SHA-256 verification status, installed paths, and a summary with next steps. Set `NO_COLOR=1` or `AGY_OMP_PLAIN=1` for plain output (non-TTY/CI output is always plain).

```text
  +--------------------------------------------------------+
    agy-omp installer
    OMP-style Antigravity UI + transparent ACP proxy
  +--------------------------------------------------------+
  release v1.1.0   target agy-omp-linux-x64
  bin dir /home/you/.local/bin

  [1/4] Resolving release
  [2/4] Downloading agy-omp-linux-x64 (v1.1.0)
    agy-omp [########################----]  86%  81.4 / 94.2 MB
  [3/4] Verifying SHA-256 checksum
    OK  Checksum verified (e894f80fb267...)
  [4/4] Installing binaries
    OK  agy-omp      -> /home/you/.local/bin/agy-omp
    OK  agy-acp-omp  -> /home/you/.local/bin/agy-acp-omp
```

- `install.sh` installs `agy-omp` and the `agy-acp-omp` launcher wrapper into `~/.local/bin` (override with `--bin-dir <dir>`).
- `install.ps1` installs `agy-omp.exe` and `agy-acp-omp.exe` into `%LOCALAPPDATA%\Programs\agy-omp` (override with `-BinDir`) and adds that folder to your user `PATH`.
- Both installers verify the download against the release's `SHA256SUMS`.
- macOS users can install from source with `git clone https://github.com/LinhDangDev/agy-acp-tern.git agy-omp && cd agy-omp && bun link` (prebuilt macOS binaries are not published).

One binary serves both commands: run it as `agy-omp` for the standalone UI, or as `agy-acp-omp` (or with `AGY_OMP_MODE=proxy`) for the transparent ACP proxy.

### From source (Bun)

```sh
git clone https://github.com/LinhDangDev/agy-acp-tern.git agy-omp
cd agy-omp
bun link
```

This exposes both `agy-omp` (standalone TSP frontend) and `agy-acp-omp` (transparent ACP stdio proxy) on your `PATH`.

## Two Ways to Use

### 1. Transparent ACP Proxy (`agy-acp-omp`) for Tern's Built-in ACP Chat

Use `agy-acp-omp` as a Custom Agent in Tern (**Settings › Agents › Custom agents**, or `settings.json`):

```json
{
  "agents": {
    "custom": [
      {
        "id": "agy-omp",
        "name": "Antigravity (OMP)",
        "command": "agy-acp-omp",
        "args": []
      }
    ]
  }
}
```

Or invoke directly without linking:

```json
{
  "agents": {
    "custom": [
      {
        "id": "agy-omp",
        "name": "Antigravity (OMP)",
        "command": "bun",
        "args": ["run", "/path/to/agy-omp/src/acp-proxy.ts"]
      }
    ]
  }
}
```

What the proxy adds on top of `agy acp`:
- **Orchestrator config dropdowns** (`Planner`, `Worker / Executor`, and `Presets`) surfaced natively in Tern's ACP UI, synced atomically with `~/.gemini/antigravity-cli/settings.json` with transparent worker reload.
- **Default model & mode auto-sync**: syncs default model with `agy` `settings.json` on `session/new` and remembers your selected execution `defaultMode` in `${XDG_CONFIG_HOME:-~/.config}/agy-omp/settings.json` across new/resumed sessions.
- **Virtual YOLO mode (full permission, session-locked)**: surfaces `YOLO` in Tern's Mode dropdown and adds `/yolo` (`[on | status]`), switching the backing ACP mode to `auto` and auto-approving every `session/request_permission` prompt in the proxy. Like Antigravity CLI's full-permission session flag, once enabled YOLO is locked for that session: mode changes and `/yolo off` are refused, upstream mode updates cannot downgrade it, and YOLO is never saved as `defaultMode` (a legacy saved `"yolo"` is ignored). Start a new session to leave YOLO.
- **Clean `/` autocomplete**: deduplicates `ck:*` / `ck-*` skills, trims multi-line descriptions to single-line hints, adds `--flag` hints, and merges local skills (`~/.omp/agent/skills`, `.claude/skills`, `.agents/skills`).
- **Zero-token local commands**: `/orch`, `/skills`, `/usage` (live 5h & weekly Antigravity quota table), and `/yolo` execute locally in the proxy.

### 2. Standalone OMP-style TSP UI (`agy-omp`) + Tern Launcher Plugin

Run `agy-omp` directly in any Tern terminal, or install the Luau launcher & session-recovery plugin (`host.luau` + `window.luau`; requires `agy` and `agy-omp` on `PATH`):

```sh
tern plugin install github.com/LinhDangDev/agy-acp-tern/plugin
```

Features & Command Palette (`Ctrl+Shift+P` / `Cmd+K`) commands:
- **New Antigravity (OMP UI) tab**
- **Open Antigravity (OMP UI) beside**
- **Continue latest Antigravity (OMP UI) session**
- **Restore interrupted Antigravity (OMP UI) sessions** (pick one or restore all interrupted sessions after a restart)
- **Toggle Antigravity (OMP UI) auto-resume** (automatically resumes interrupted `agy-omp` panes across Tern daemon or machine restarts, including remote hosts when the plugin is installed on the host daemon)
- **Exit resume hint**: exiting an active `agy-omp` session prints an `agy-omp --resume <sessionId>` command in the terminal scrollback

You can bind any preferred shortcuts to these commands in **Settings › Keyboard**.

### Standalone UI additions (v1.1)

- **Agent Hub** (`/agents`, `/hub`, `/subagents`, `Alt+A`, or `Ctrl+A` on an empty prompt): a tree picker with a **Master** row and every Antigravity subagent (`invoke_subagent`) discovered read-only from the local store (`~/.gemini/antigravity-cli/conversation_summaries.db` + brain `transcript_full.jsonl`). Tabs **Agents** / **Activity** (`Tab`), status/kind filters (`Alt+F`), copy (`Ctrl+Y` — agent transcript, master summary, or activity event), `Enter` for full transcript/task/output/detail, and auto-refresh while workers are live. A pinned **Subagents HUD** above the composer shows running/recent workers and opens the hub on click.
- **Session Explorer** (`/tree`, alias `/explorer`): read-only browser over the local conversation store (`conversation_summaries.db`, FTS5 index, `conversation_parents`). Tabs **Current tree** (fork/branch ancestors, current session, descendant forks with depth badges), **This folder**, **All folders**; full-text session search with snippets, `Alt+T` time filter (`all → 7d → 30d`), preview pane, and `Enter` to resume. Never writes to the database or makes network calls.
- **Git UI** (`/git`): full-screen local git view with **Staged Changes**, **Changes**, and **Recent commits** sidebar plus Split/Unified diff (Tern's `diff` node). Navigate files/commits with arrows, `Alt+↑/↓` hunks, `Shift+↑/↓` changed lines; `s`/`u` stage/unstage hunk or lines (`git apply --cached`, whole-file fallback for non-modified/untracked files), `a`/`Shift+A` stage/unstage all, `x` twice discards hunk/lines, `Delete` twice discards a file (unstaged only, 5-second confirmation), `v` toggles Split/Unified, `r` refreshes, `c` commits with `Enter`, `Esc`/`q` closes. Recent commits open a read-only `git show` patch; `Space`/`Enter` copies the full hash. Only local `git` commands run.
- **Interactive `ask_question` popups**: the ACP client advertises form elicitation (`elicitation/create`) and renders Antigravity's structured questions (single-select, multi-select, optional free-form `Other`) in a modal popup; answering sends the selected values back so the turn continues instead of stalling, and `Esc` sends `cancel`. The panel is wide and readable with per-question tabs (`Q1`, `Q2`, answered ✓) and **Minimize** (`m`) into a slim top bar — the chat stays visible, answers are kept, and **Resume** / `m` / clicking a tab reopens the exact question to change selections before submitting.
- **OMP-style web search source cards**: `search_web` tool calls render like OMP — a Web search card with `Parallel · N sources` and a 3-column grid of linked source cards (letter badge, domain · age, 2-line title) via Tern's built-in source sheet, with answer text below; click a card to open the source. Sources are parsed from structured `rawOutput`, `resource_link` citations, and Markdown source lists.
- **Tool call display settings**: Preferences › Display › **Transcript & Tools** offers **Tool call display** (`OMP Cards`, `Compact`, `Minimal`) and **Web search results** (`Cards`, `List`, `Summary`), plus a **Suggested preset** row that lists the tools used in this session (e.g. `search_web ×3 · read_file ×12`) and applies **Web research** / **Coding** / **OMP Cards** in one action.
- **Effort slider ordering fix**: model-picker effort steps are sorted lowest→highest (`low → medium → high → xhigh`/`extra`), so the fill no longer appears inverted when Antigravity returns options out of order.

## Slash Commands & Shortcuts (`agy-omp`)

| Command / Key | Action |
| --- | --- |
| `/model` or `Alt+P` / `Ctrl+M` | Switch Antigravity model + effort slider (Orchestrator, Gemini 4, Claude) — auto-synced with `agy` `settings.json` |
| `/orchestrator` (`/orch`) or `Alt+O` | Configure Orchestrator **Planner** & **Worker (Executor)** models + presets + live ACP worker reload |
| `/skills` (`/skill`) or `Alt+S` / `Ctrl+K` | Full searchable modal browser for all skills (Recent, Project, ClaudeKit `ck:*`, OMP, Antigravity plugins) |
| `/skill:<name>` or `/<skill>` | Invoke skills at start or inline mid-prompt (auto-deduplicates `ck:*`/`ck-*`, resolves local/OMP `SKILL.md`) |
| `--<flag>` after slash command | OMP-style flag autocomplete for skills (e.g. `/ck:cook --tdd --fast`, `/ck:plan --hard --html`) |
| `/mode` or `Alt+M` | Switch/cycle execution mode (`Default`, `Accept edits`, `Auto`, `Plan`, `YOLO`) — non-YOLO modes are remembered in `${XDG_CONFIG_HOME:-~/.config}/agy-omp/settings.json`; other modes are disabled while YOLO is locked |
| `/yolo` | Enable virtual **YOLO** full permission (`on` / `status`) — auto-approves all tool permissions and is **locked for this session**; run `/new` (or restart) to reset |
| `/effort` or `Shift+Tab` / `Alt+T` | Cycle or pick thinking / reasoning effort level (`Low`, `Medium`, `High`, `Extra`) |
| `/usage` (`/quota`) or `Alt+U` | Fetch on demand and show 5-hour & weekly Google Antigravity account quota usage (also shown in composer bar once fetched) |
| `/agents` (`/hub`, `/subagents`) or `Alt+A` / `Ctrl+A` (empty prompt) | Agent Hub — master/subagent roster + unified Activity log, status/kind filters (`Alt+F`), copy (`Ctrl+Y`), full transcript preview, live auto-refresh |
| `/tree` (`/explorer`) | Session Explorer — current fork/branch tree, folder/all-folder sessions, local full-text search, time filter (`Alt+T`), read-only local DB |
| `/git` | Git UI — Staged/Changes/Recent commits sidebar, Split/Unified diffs, hunk/line stage & discard with confirmation, commit box |
| `/sessions` (`/resume`) / `/fork` | Browse & resume previous sessions (with folder scope toggle), or fork current conversation |
| `/new` / `/copy` / `/clear` | Start a new session / Copy last answer (OSC 52) / Clear visible transcript |
| `/config` (`/settings`) | Open unified settings & ACP config picker (`Ctrl+O` toggles all tool outputs, `Ctrl+T` toggles to-do) |
| `/help` or `?` (empty prompt) | Show commands, skills & shortcuts modal (`Esc` twice clears draft, `Alt+Up` edits queued prompt) |
| `/`, `--`, or `@` in composer | Caret-anchored inline autocomplete (`Tab` accepts ghost completion without sending, `/skill:` opens skills inline) |
| `Ctrl+V` / `Alt+V` (or drag-drop) | Paste clipboard images, copied/dropped image files (PNG/JPEG/GIF/WebP/BMP), or auto-collapse large pastes (`Ctrl+Shift+V` pastes raw text) |
| `Enter` / `Ctrl+Enter` / `Esc` | Send prompt / Queue prompt after turn (`Ctrl+Q`) / Close overlay, cancel turn, or deny permission |

## Development & Tests

```sh
cd agy-omp
bun test
bun run typecheck
bun run build          # build dist/agy-omp-<os>-<arch> for this platform
bun run smoke:release  # verify --version/--help and agy-acp-omp dispatch
```

## Contributors

Thanks to everyone who has contributed to agy-omp!

<a href="https://github.com/LinhDangDev/agy-acp-tern/graphs/contributors">
  <img src="https://contrib.rocks/image?repo=LinhDangDev/agy-acp-tern" alt="agy-omp contributors" />
</a>

Made with [contrib.rocks](https://contrib.rocks).

## Star History

<a href="https://star-history.com/#LinhDangDev/agy-acp-tern&Date">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/svg?repos=linhdangdev/agy-acp-tern&type=Date&theme=dark" />
    <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/svg?repos=linhdangdev/agy-acp-tern&type=Date" />
    <img alt="Star history chart for agy-omp" src="https://api.star-history.com/svg?repos=linhdangdev/agy-acp-tern&type=Date" />
  </picture>
</a>

## License

[MIT](LICENSE)
