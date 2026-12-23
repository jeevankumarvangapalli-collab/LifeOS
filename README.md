# Life OS – Student Life Management System

A cross-platform student life management system designed with a modern, premium dark theme across web and Android.

## Project Structure

```text
LifeOS/
├── apps/
│   ├── web/          # Web application (React + Vite + TypeScript)
│   └── android/      # Android application (React Native + Expo + TypeScript)
├── backend/          # REST API server (Python + FastAPI)
├── shared/
│   ├── types/        # Shared TypeScript type definitions
│   └── constants/    # Shared constants across apps
├── docs/             # Project documentation
├── .gitignore
└── README.md
```

## Technology Stack & Requirements

| Layer | Technology / Requirement | Status |
| --- | --- | --- |
| **Website** | React + Vite + TypeScript | Planned |
| **Android** | React Native + Expo + TypeScript (installable APK output) | Planned |
| **Backend** | Python + FastAPI | Planned |
| **Database** | Supabase PostgreSQL | Planned |
| **Authentication** | Email/password and Google login | Planned |
| **Design** | Modern premium dark theme | Planned |

## Current Status

This repository currently contains only the initial project foundation (directory structure, `README.md`, and `.gitignore`). Dependencies, application screens, authentication, and database configuration have not been added yet.

## Planned Setup Order

1. Initialize the `apps/web/` Vite + React + TypeScript project.
2. Initialize the `apps/android/` Expo + React Native + TypeScript project (configured for APK builds).
3. Initialize the `backend/` Python + FastAPI service.
4. Populate `shared/types/` and `shared/constants/` with shared contracts.
5. Configure Supabase PostgreSQL and implement email/password and Google authentication.
6. Build core UI screens with a consistent dark theme and document architecture decisions in `docs/`.
