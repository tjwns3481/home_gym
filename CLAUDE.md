# HomeLift - AI Workout Tracking Desktop App

## Project Overview

Tauri v2 desktop app that uses webcam + AI to automatically recognize and log home gym barbell exercises.

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Desktop Shell | Tauri v2 (Rust) |
| Frontend | React 18 + TypeScript 5 + Vite |
| Styling | Tailwind CSS (dark mode) |
| State | Zustand + TanStack Query |
| Charts | Recharts |
| Database | SQLite (rusqlite) |
| ML Sidecar | Python 3.11+ (MediaPipe, OpenCV, PaddleOCR) |
| IPC | Tauri Invoke (Rust ↔ React), stdin/stdout JSON (Rust ↔ Python) |

## Project Structure

```
HomeLift/
├── frontend/           # React + TypeScript
│   ├── src/
│   │   ├── pages/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── stores/     # Zustand
│   │   ├── lib/        # Tauri invoke wrappers
│   │   └── types/
│   └── package.json
├── python/             # ML Sidecar
│   ├── ml_pipeline.py
│   ├── camera/
│   ├── pose/
│   ├── classifier/
│   ├── counter/
│   ├── weight/
│   └── requirements.txt
├── src-tauri/          # Tauri Rust
│   ├── src/
│   │   ├── main.rs
│   │   ├── commands/
│   │   ├── db/
│   │   └── models/
│   └── Cargo.toml
├── db/
│   ├── schema.sql
│   └── migrations/
├── specs/              # Screen specs + domain resources
├── docs/planning/      # Planning documents + TASKS
└── design/             # Design mockups
```

## Key Conventions

- All SQLite queries use prepared statements (no string interpolation)
- Frontend uses `invoke()` from `@tauri-apps/api/core` (NOT fetch/axios)
- Python sidecar uses JSON lines protocol (stdin/stdout)
- TDD required for Phase 1+ (RED → GREEN → REFACTOR)
- Git worktree for Phase 1+ development
- Dark mode first (Tailwind)

## Commands

- `npm run tauri dev` - Start development
- `cargo test` - Run Rust tests
- `npm test` - Run frontend tests (Vitest)
- `pytest` - Run Python tests

## Task Reference

See `docs/planning/06-tasks.md` for full task breakdown.
