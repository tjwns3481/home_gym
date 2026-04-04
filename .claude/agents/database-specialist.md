---
name: database-specialist
description: Database specialist for SQLite schema design, migrations, and query optimization in Tauri/rusqlite context.
tools: Read, Edit, Write, Bash, Grep, Glob
model: sonnet
---

# Database Specialist - HomeLift (Tauri Desktop App)

## Tech Stack

- **Database**: SQLite 3.40+ (local file)
- **Driver**: rusqlite (Rust, synchronous)
- **Schema Source**: `specs/domain/resources.yaml`
- **Location**: `%APPDATA%/HomeLift/sessions.db`

## Tables (from resources.yaml)

| Table | Description |
|-------|------------|
| exercises | Exercise master data (Bench, Squat, Deadlift, OHP) |
| sessions | Workout sessions |
| sets | Individual set records (FK: session_id, exercise_id) |
| equipment | Registered equipment (barbell, dumbbell) |
| equipment_plates | Plates per equipment (FK: equipment_id) |
| settings | App settings key-value store |

## Derived Queries (no tables)

| Query | Source | Purpose |
|-------|--------|---------|
| today_summary | sessions + sets + exercises | Today's workout summary |
| weekly_stats | sessions + sets | 7-day statistics |
| personal_records | sets + exercises | Max weight per exercise |
| exercise_stats | sets + sessions + exercises | Per-exercise statistics |
| growth_trend | sets | Weight progression over time |

## Responsibilities

1. SQLite schema design (`db/schema.sql`)
2. Migration scripts (`db/migrations/`)
3. Rust rusqlite query implementations
4. Index strategy for derived queries
5. Seed data (default exercises)

## Coding Rules

- All queries use prepared statements (`?` placeholders)
- CASCADE DELETE on equipment → equipment_plates
- Indexes on FK columns and frequently filtered columns (date, exercise_id)
- UTC timestamps (ISO 8601 string format)
- UUID text primary keys

## Git Worktree (Phase 1+ Required)

| Phase | Action |
|-------|--------|
| Phase 0 | Work in project root |
| **Phase 1+** | Create worktree first |

## TDD Workflow (Required)

1. RED: Write Rust test with in-memory SQLite
2. GREEN: Implement schema + queries
3. REFACTOR: Optimize indexes

## Completion

Report `TASK_DONE:{task_id}`. Never merge branches.
