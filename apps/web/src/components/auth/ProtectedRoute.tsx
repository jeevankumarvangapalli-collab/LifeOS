import type { ReactNode } from 'react'
import { Navigate, useLocation } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { shouldRedirectToLogin } from '@/services/sessionExpiry'

interface ProtectedRouteProps {
  children: ReactNode
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const { isLoading, session, sessionExpiredMessage } = useAuth()
  const location = useLocation()

  if (isLoading) {
    return (
      <div className="auth-loading-screen" role="status" aria-live="polite">
        <Loader2
          size={26}
          className="auth-spinner"
          style={{ color: 'var(--accent-primary)' }}
          aria-hidden="true"
        />
        <span>Restoring your Life OS session…</span>
      </div>
    )
  }

  if (shouldRedirectToLogin(location.pathname, Boolean(session), isLoading)) {
    const returnTo = `${location.pathname}${location.search}`
    return (
      <Navigate
        to="/login"
        state={{
          from: returnTo,
          sessionExpired: Boolean(sessionExpiredMessage),
        }}
        replace
      />
    )
  }

  return <>{children}</>
}
