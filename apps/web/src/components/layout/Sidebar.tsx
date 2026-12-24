import { NavLink } from 'react-router-dom'
import { LogOut, X } from 'lucide-react'
import { APP_INFO, APP_NAVIGATION, NAVIGATION_SECTIONS } from '@shared/constants'
import { useAuth } from '@/context/AuthContext'
import { useDashboard } from '@/context/DashboardContext'
import { AppIcon } from '@/components/ui/Icon'

interface SidebarProps {
  isOpen: boolean
  onClose: () => void
}

export function Sidebar({ isOpen, onClose }: SidebarProps) {
  const { user, profile, signOut } = useAuth()
  const { isLiveDb, dataMode } = useDashboard()
  const displayName =
    profile?.display_name ||
    user?.email?.split('@')[0] ||
    'Authenticated User'
  return (
    <>
      {isOpen ? (
        <div
          className="drawer-backdrop"
          onClick={onClose}
          aria-hidden="true"
        />
      ) : null}

      <aside
        id="primary-sidebar"
        className={`sidebar ${isOpen ? 'open' : ''}`}
        aria-label="Primary navigation"
      >
        <div className="sidebar-brand">
          <div className="brand-mark-group">
            <div className="brand-icon" aria-hidden="true">
              <svg width="20" height="20" viewBox="0 0 32 32" fill="none">
                <circle
                  cx="16"
                  cy="16"
                  r="11"
                  stroke="url(#nav-logo-grad)"
                  strokeWidth="2.8"
                  strokeDasharray="52 18"
                  strokeLinecap="round"
                  transform="rotate(-90 16 16)"
                />
                <path
                  d="M12.5 11.5v9h7"
                  stroke="#f1f5f9"
                  strokeWidth="2.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <defs>
                  <linearGradient id="nav-logo-grad" x1="4" y1="4" x2="28" y2="28" gradientUnits="userSpaceOnUse">
                    <stop offset="0%" stopColor="#7c8cff" />
                    <stop offset="100%" stopColor="#34d399" />
                  </linearGradient>
                </defs>
              </svg>
            </div>
            <div>
              <div className="brand-name">{APP_INFO.name}</div>
              <div className="brand-sub">Student Life System</div>
            </div>
          </div>

          <button
            type="button"
            className="sidebar-close-btn"
            onClick={onClose}
            aria-label="Close navigation menu"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>

        <nav className="sidebar-nav">
          {NAVIGATION_SECTIONS.map((section) => {
            const items = APP_NAVIGATION.filter((item) => item.section === section.id)
            return (
              <div key={section.id}>
                <div className="nav-section-label">{section.label}</div>
                <ul className="nav-list">
                  {items.map((item) => (
                    <li key={item.id}>
                      <NavLink
                        to={item.path}
                        end={item.path === '/'}
                        onClick={onClose}
                        className={({ isActive }) =>
                          `nav-link ${isActive ? 'active' : ''}`
                        }
                      >
                        <span className="nav-link-main">
                          <span className="nav-link-icon">
                            <AppIcon name={item.iconName} size={17} />
                          </span>
                          <span className="nav-link-label">{item.label}</span>
                        </span>
                        {!item.isImplemented ? (
                          <span
                            className="nav-phase-tag"
                            title={`Planned for ${item.phaseLabel}`}
                          >
                            P{item.phaseNumber}
                          </span>
                        ) : null}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </div>
            )
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-status-row">
            <span className={`status-dot ${isLiveDb ? 'emerald' : ''}`} aria-hidden="true" />
            <span>
              {isLiveDb
                ? 'Supabase DB · Live'
                : dataMode === 'sample'
                  ? 'Sample Data Preview'
                  : 'Empty State Preview'}
            </span>
          </div>
          <p className="sidebar-footer-note">
            {isLiveDb
              ? 'Profiles, tasks, subjects, schedule, goals, reminders & habits persist via Supabase RLS.'
              : 'Preview mode active — changes do not modify your Supabase database rows.'}
          </p>
        </div>

        {user ? (
          <div className="sidebar-account">
            <div className="sidebar-account-info">
              <span className="sidebar-account-name">{displayName}</span>
              <span className="sidebar-account-email">{user.email ?? 'Signed in'}</span>
            </div>
            <button
              type="button"
              className="icon-btn danger"
              onClick={() => {
                onClose()
                void signOut()
              }}
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut size={15} aria-hidden="true" />
            </button>
          </div>
        ) : null}
      </aside>
    </>
  )
}
