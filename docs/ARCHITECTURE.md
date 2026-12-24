# Life OS — Architecture & Phase Plan

## Overview

**Life OS** is a multi-user, cross-platform student life management system built around one synchronized backend API and a consistent dark-mode design system across web and Android.

```text
LifeOS/
├── apps/
│   ├── web/              # React + Vite + TypeScript (Phase 1 active)
│   └── android/          # React Native + Expo + TypeScript (Phase 2)
├── backend/              # Python + FastAPI REST API (Phase 3)
├── shared/
│   ├── types/            # Shared TypeScript domain contracts
│   └── constants/        # Navigation metadata, tokens, planner invariants
├── docs/                 # Architecture & setup documentation
├── .gitignore
└── README.md
```

## Synchronization & Security Model

- **Single backend boundary:** Both `apps/web` and `apps/android` communicate exclusively through the FastAPI backend (`VITE_API_BASE_URL` on web, Expo env config on Android) once Phase 3 ships.
- **Multi-user isolation:** Every user-owned table in Supabase PostgreSQL (Phase 4) will enforce Row-Level Security (RLS) scoped to the authenticated user ID, backed by email/password and Google OAuth authentication.
- **Secrets management:** No secrets, service-role keys, or credentials are committed or bundled in frontend code. Environment templates use `.env.example`.

## Smart Planner Invariant

The Smart Planner engine (Phase 6) analyzes priorities, deadlines, available time windows, and schedule conflicts to **propose** adjustments.

> **Strict rule:** The planner never modifies a user's schedule automatically. Every proposal requires explicit user approval.

## Development Phases

| Phase | Scope | Status |
| --- | --- | --- |
| 1 | Project foundation and website dashboard | In progress |
| 2 | Android application (React Native + Expo) | Planned |
| 3 | FastAPI backend | Planned |
| 4 | Supabase PostgreSQL database and authentication | Planned |
| 5 | Tasks, schedules and reminders | Planned |
| 6 | Smart planner engine | Planned |
| 7 | Goals, study, fitness, finance and analytics | Planned |
| 8 | Integration, testing and installable APK generation | Planned |

## Phase 1 Web Scope

- Responsive, accessible dark-theme shell with route-based module navigation.
- Reusable UI primitives (`Card`, `Badge`, `ProgressRing`, `WeeklyFocusChart`, `ExpenseDonutChart`, `ErrorBoundary`, loading/error/empty states).
- Interactive Dashboard backed by explicit **local preview mode** (`localStorage`) so users can toggle tasks, add/delete quick tasks, check off daily habits, switch between Sample Data and Empty State, and test Smart Planner approve/dismiss proposals with zero fake backend claims.
- Non-dashboard modules render honest roadmap pages indicating their target implementation phase.
