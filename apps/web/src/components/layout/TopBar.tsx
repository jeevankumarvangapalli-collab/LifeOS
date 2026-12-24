import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Info, LogOut, Menu } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { useDashboard } from '@/context/DashboardContext'
import { formatClockTime, formatHeaderDate } from '@/utils/formatters'

interface TopBarProps {
  title: string
  subtitle: string
  isMenuOpen: boolean
  onOpenMenu: () => void
}

export function TopBar({ title, subtitle, isMenuOpen, onOpenMenu }: TopBarProps) {
  const { dataMode, switchDataMode } = useDashboard()
  const { user, signOut } = useAuth()
  const [isSigningOut, setIsSigningOut] = useState(false)
  const [now, setNow] = useState(() => new Date())

  const handleSignOut = async () => {
    setIsSigningOut(true)
    try {
      await signOut()
    } finally {
      setIsSigningOut(false)
    }
  }

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <header className="topbar">
      <div className="topbar-left">
        <button
          type="button"
          className="mobile-menu-btn"
          onClick={onOpenMenu}
          aria-label="Open navigation menu"
          aria-controls="primary-sidebar"
          aria-expanded={isMenuOpen}
        >
          <Menu size={18} aria-hidden="true" />
        </button>
        <div className="topbar-title-block">
          <div className="topbar-title">{title}</div>
          <div className="topbar-subtitle tabular">
            {subtitle} · {formatHeaderDate(now)} · {formatClockTime(now)}
          </div>
        </div>
      </div>

      <div className="topbar-right">
        <div
          className="mode-switch"
          role="group"
          aria-label="Dashboard data source mode"
        >
          <button
            type="button"
            className={`mode-switch-btn ${dataMode === 'live' ? 'active' : ''}`}
            onClick={() => switchDataMode('live')}
            aria-pressed={dataMode === 'live'}
          >
            Live DB
          </button>
          <button
            type="button"
            className={`mode-switch-btn ${dataMode === 'sample' ? 'active' : ''}`}
            onClick={() => switchDataMode('sample')}
            aria-pressed={dataMode === 'sample'}
          >
            Sample data
          </button>
          <button
            type="button"
            className={`mode-switch-btn ${dataMode === 'empty' ? 'active' : ''}`}
            onClick={() => switchDataMode('empty')}
            aria-pressed={dataMode === 'empty'}
          >
            Empty state
          </button>
        </div>

        <Link
          to="/settings"
          className="preview-pill"
          title="View environment, Supabase Auth, and integration status"
        >
          <Info size={13} aria-hidden="true" />
          <span className="preview-pill-text">
            {dataMode === 'live' ? 'Supabase DB · RLS' : 'Local Preview Mode'}
          </span>
        </Link>

        {user ? (
          <button
            type="button"
            className="topbar-signout-btn"
            onClick={() => void handleSignOut()}
            disabled={isSigningOut}
            aria-label="Sign out of Life OS"
            title="Sign out"
          >
            <LogOut size={13} aria-hidden="true" />
            <span className="topbar-signout-label">
              {isSigningOut ? 'Signing out…' : 'Sign out'}
            </span>
          </button>
        ) : null}
      </div>
    </header>
  )
}
