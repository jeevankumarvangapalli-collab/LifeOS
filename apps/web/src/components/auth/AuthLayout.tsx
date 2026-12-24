import type { ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { APP_INFO } from '@shared/constants'
import { useAuth } from '@/context/AuthContext'

interface AuthLayoutProps {
  title: string
  subtitle: string
  children: ReactNode
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  const { isConfigured, configIssue } = useAuth()

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-brand">
          <div className="auth-brand-icon" aria-hidden="true">
            <svg width="24" height="24" viewBox="0 0 32 32" fill="none">
              <circle
                cx="16"
                cy="16"
                r="11"
                stroke="url(#auth-logo-grad)"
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
                <linearGradient
                  id="auth-logo-grad"
                  x1="4"
                  y1="4"
                  x2="28"
                  y2="28"
                  gradientUnits="userSpaceOnUse"
                >
                  <stop offset="0%" stopColor="#7c8cff" />
                  <stop offset="100%" stopColor="#34d399" />
                </linearGradient>
              </defs>
            </svg>
          </div>
          <div className="auth-brand-name">{APP_INFO.name}</div>
          <p className="auth-brand-tagline">{APP_INFO.tagline}</p>
        </div>

        <main className="auth-card">
          <header className="auth-card-header">
            <h1 className="auth-title">{title}</h1>
            <p className="auth-subtitle">{subtitle}</p>
          </header>

          {!isConfigured && configIssue ? (
            <div className="auth-alert warn" role="status">
              <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
              <span>{configIssue}</span>
            </div>
          ) : null}

          {children}
        </main>

        <footer className="auth-footer">
          {APP_INFO.name} · {APP_INFO.credit}
        </footer>
      </div>
    </div>
  )
}
