# Changelog

## Unreleased

### Added

- **Installer terminal UI** in `install.sh` and `install.ps1`: banner with release/target, four numbered steps, live download progress bar, SHA-256 verification result, installed paths, and summary with next steps. Disable with `NO_COLOR=1` or `AGY_OMP_PLAIN=1`; non-TTY output stays plain.
- **Slash command screens gallery**: captured screens for `/`, `/help`, `/model`, `/mode`, `/yolo`, `/orchestrator`, `/skills`, `/effort`, `/usage`, `/context`, `/config`, and `/sessions`, documented in `docs/SLASH_COMMANDS.md` and embedded in the README.

### Changed

- **YOLO is now full permission and session-locked** in both the standalone UI and ACP proxy, matching the Antigravity CLI full-permission session flag: once enabled for a session, mode changes, `/yolo off`, and downstream mode updates are refused (other mode picker entries are disabled). YOLO is never persisted as `defaultMode`; legacy saved `"yolo"` values are ignored; `/new` (or restarting) resets the lock.
- `/yolo` status and notices now describe YOLO as full permission locked for the session.

## 1.0.0 — 2026-12-28

First stable release of agy-omp.

### Highlights

- **Standalone OMP-style TSP UI** (`agy-omp`): welcome screen, Markdown + tables + inline SVG transcript, tool cards with diff preview, inline permission approval, command palette, and composer-anchored pickers.
- **Transparent ACP stdio proxy** (`agy-acp-omp`): Orchestrator Planner/Worker/Preset dropdowns, default model & mode sync, virtual YOLO mode, clean `/` skill autocomplete, and zero-token local commands (`/orch`, `/skills`, `/usage`, `/yolo`).
- **Tern launcher plugin**: launch, continue, and auto-resume interrupted `agy-omp` sessions across Tern daemon or machine restarts.
- **Prebuilt single-file binaries** for Windows x64 and Linux/Ubuntu (x64 + arm64), published with `SHA256SUMS` on GitHub Releases.
- **One-line installers**: `install.sh` (Linux/Ubuntu) and `install.ps1` (Windows) download, verify, install both commands, and set up `PATH` where needed.
- **Unified binary dispatch**: the same executable runs the standalone UI as `agy-omp` and the ACP proxy as `agy-acp-omp` (or with `AGY_OMP_MODE=proxy`).
