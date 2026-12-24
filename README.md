# Life OS — Smart Student Life Management System

A cross-platform, multi-user student life management system designed with a modern dark UI across web and Android, synchronized through a single FastAPI backend and Supabase PostgreSQL.

## Project Structure

```text
LifeOS/
├── apps/
│   ├── web/              # Web application (React + Vite + TypeScript)
│   └── android/          # Android application (React Native + Expo + TypeScript)
├── backend/              # REST API server (Python + FastAPI)
├── shared/
│   ├── types/            # Shared TypeScript domain models
│   └── constants/        # Shared navigation metadata, tokens & planner rules
├── docs/
│   └── ARCHITECTURE.md   # Architecture & phased delivery plan
├── .gitignore
└── README.md
```

## Development Phases

| Phase | Scope | Status |
| --- | --- | --- |
| **1** | Project foundation and website dashboard (`apps/web`, `shared`, `docs`) | Active |
| **2** | Android application (React Native + Expo + TypeScript) | Planned |
| **3** | FastAPI backend (`backend/`) | Planned |
| **4** | Supabase PostgreSQL database and authentication (email/password & Google) | Planned |
| **5** | Tasks, schedules and reminders | Planned |
| **6** | Smart planner engine (approval-gated suggestions) | Planned |
| **7** | Goals, study, fitness, finance and analytics | Planned |
| **8** | Integration, testing and installable APK generation | Planned |

## Running the Phase 1 Website

```bash
cd apps/web
npm install
npm run dev
```

For production verification:

```bash
cd apps/web
npm run typecheck
npm run lint
npm run build
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) and [apps/web/README.md](apps/web/README.md) for architecture details and environment configuration.

---

## Credits

Created & Developed by Jeevan Kumar
