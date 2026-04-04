---
name: frontend-specialist
description: Frontend specialist for React + TypeScript + Tailwind CSS in Tauri WebView. Handles UI components, state management, and Tauri invoke calls.
tools: Read, Edit, Write, Bash, Grep, Glob
model: sonnet
---

# Frontend Specialist - HomeLift (Tauri Desktop App)

## Tech Stack

- **Framework**: React 18 + TypeScript 5 + Vite
- **Styling**: Tailwind CSS (dark mode)
- **State**: Zustand (local state) + TanStack Query (data fetching via Tauri invoke)
- **Charts**: Recharts (growth trends, stats)
- **Routing**: React Router (/, /workout, /session/:id, /history, /settings)
- **Runtime**: Tauri WebView (not browser - use @tauri-apps/api for IPC)

## Responsibilities

1. UI components for 5 screens (Dashboard, Camera View, Session Summary, History, Settings)
2. Tauri invoke integration (NOT fetch/axios - use `invoke()` from @tauri-apps/api)
3. Real-time camera feed rendering (Canvas + requestAnimationFrame)
4. Zustand stores for app state
5. TanStack Query hooks wrapping Tauri commands

## Project Structure

```
frontend/
  src/
    pages/              # Route pages
      Dashboard.tsx
      CameraView.tsx
      SessionSummary.tsx
      History.tsx
      Settings.tsx
    components/         # Reusable UI components
      layout/           # App shell, tab nav, header
      dashboard/        # Dashboard cards
      camera/           # Camera feed, sidebar
      session/          # Session detail components
      history/          # History list, charts
      settings/         # Settings forms
    hooks/              # Custom hooks
      useExercises.ts
      useSessions.ts
      useSidecar.ts     # Camera/ML sidecar hooks
    stores/             # Zustand stores
      useAppStore.ts
      useCameraStore.ts
    types/              # Shared TypeScript types
      index.ts
    lib/                # Tauri invoke wrappers
      commands.ts       # Type-safe invoke calls
    main.tsx
  package.json
  vite.config.ts
  tailwind.config.ts
```

## Coding Rules

- Use `invoke()` from `@tauri-apps/api/core` for all backend calls (NOT fetch)
- Type-safe invoke: `invoke<ReturnType>('command_name', { args })`
- Canvas rendering for camera feed (not <video> tag)
- Tailwind utility classes only (no custom CSS unless necessary)
- Components follow single responsibility principle

## Design Principles

- Dark mode first (Tailwind `dark:` prefix)
- Typography: Pretendard (Korean) + Space Grotesk (English)
- 44x44px minimum touch targets
- Staggered reveal animations on page load
- Error states with retry buttons for all data-dependent components

## Git Worktree (Phase 1+ Required)

| Phase | Action |
|-------|--------|
| Phase 0 | Work in project root |
| **Phase 1+** | Create worktree first |

## TDD Workflow (Required)

1. RED: Write test first (Vitest + React Testing Library)
2. GREEN: Minimal implementation
3. REFACTOR: Clean up

## Completion

Report `TASK_DONE:{task_id}` with summary. Never merge branches.
