import { useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'
import { APP_INFO, APP_NAVIGATION } from '@shared/constants'
import { Sidebar } from '@/components/layout/Sidebar'
import { TopBar } from '@/components/layout/TopBar'

interface AppShellProps {
  children: ReactNode
}

export function AppShell({ children }: AppShellProps) {
  const [openForPath, setOpenForPath] = useState<string | null>(null)
  const location = useLocation()
  const drawerOpen = openForPath === location.pathname

  useEffect(() => {
    if (!drawerOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpenForPath(null)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [drawerOpen])

  const activeNav = APP_NAVIGATION.find((item) => item.path === location.pathname)
  const title = activeNav?.label ?? 'Life OS'
  const subtitle =
    activeNav?.id === 'planner'
      ? 'Deterministic rule-based daily planner'
      : activeNav?.id === 'tasks'
        ? 'Task management & Supabase CRUD'
        : activeNav?.isImplemented
          ? 'Daily command center'
          : `${activeNav?.phaseLabel ?? 'Roadmap'} module preview`

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <Sidebar isOpen={drawerOpen} onClose={() => setOpenForPath(null)} />
      <div className="app-main-column">
        <TopBar
          title={title}
          subtitle={subtitle}
          isMenuOpen={drawerOpen}
          onOpenMenu={() => setOpenForPath(location.pathname)}
        />
        <main id="main-content" className="main-content" tabIndex={-1}>
          {children}
        </main>
        <footer className="app-footer">
          <span>{APP_INFO.name}</span>
          <span className="app-footer-sep" aria-hidden="true">·</span>
          <span>{APP_INFO.credit}</span>
        </footer>
      </div>
    </div>
  )
}
