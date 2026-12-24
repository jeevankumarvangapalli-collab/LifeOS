# Life OS Web (`apps/web`)

React + Vite + TypeScript frontend for **Life OS — Smart Student Life Management System**.

## Phase 1 Status

- Modern dark-theme application shell with responsive navigation and mobile drawer.
- Interactive Dashboard running in **local preview mode** (`localStorage`) — no backend or database is connected yet.
- Shared domain types and navigation constants imported from `../../shared` via the `@shared/*` path alias.
- Non-dashboard routes display honest phase roadmap pages until Phases 4–7.

## Commands

```bash
npm install        # Install dependencies
npm run dev        # Start Vite dev server (http://localhost:5173)
npm run typecheck  # Type-check with TypeScript
npm run lint       # Run ESLint
npm run build      # Type-check and build production bundle into dist/
npm run preview    # Serve production build locally
```

## Environment Variables

Copy `.env.example` to `.env.local` when connecting the FastAPI backend in Phase 3+. Never place private secrets in `VITE_*` variables because they are embedded into the browser bundle.
