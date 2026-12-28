# Changelog

## 1.0.0 — 2026-12-28

First stable release of agy-omp.

### Highlights

- **Standalone OMP-style TSP UI** (`agy-omp`): welcome screen, Markdown + tables + inline SVG transcript, tool cards with diff preview, inline permission approval, command palette, and composer-anchored pickers.
- **Transparent ACP stdio proxy** (`agy-acp-omp`): Orchestrator Planner/Worker/Preset dropdowns, default model & mode sync, virtual YOLO mode, clean `/` skill autocomplete, and zero-token local commands (`/orch`, `/skills`, `/usage`, `/yolo`).
- **Tern launcher plugin**: launch, continue, and auto-resume interrupted `agy-omp` sessions across Tern daemon or machine restarts.
- **Prebuilt single-file binaries** for Windows x64, macOS (arm64 + x64), and Linux (x64 + arm64), published with `SHA256SUMS` on GitHub Releases.
- **One-line installers**: `install.sh` (macOS/Linux) and `install.ps1` (Windows) download, verify, install both commands, and set up `PATH` where needed.
- **Unified binary dispatch**: the same executable runs the standalone UI as `agy-omp` and the ACP proxy as `agy-acp-omp` (or with `AGY_OMP_MODE=proxy`).
