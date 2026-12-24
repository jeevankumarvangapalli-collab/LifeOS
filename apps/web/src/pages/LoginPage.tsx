import { useState, type FormEvent } from 'react'
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { sanitizeRedirectPath } from '@/services/authService'
import { SESSION_EXPIRED_MESSAGE } from '@/services/sessionExpiry'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { GoogleIcon } from '@/components/auth/GoogleIcon'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function LoginPage() {
  const {
    isConfigured,
    isLoading,
    session,
    sessionExpiredMessage,
    clearSessionExpiredMessage,
    signIn,
    signInGoogle,
    resendVerification,
  } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const navState = location.state as { from?: unknown; sessionExpired?: boolean } | null
  const redirectTo = sanitizeRedirectPath(navState?.from)
  const expiredBanner =
    sessionExpiredMessage ||
    (navState?.sessionExpired ? SESSION_EXPIRED_MESSAGE : null)

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isOAuthLoading, setIsOAuthLoading] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusMessage, setStatusMessage] = useState<string | null>(null)
  const [needsVerification, setNeedsVerification] = useState(false)

  if (!isLoading && session) {
    return <Navigate to={redirectTo} replace />
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)
    setStatusMessage(null)
    setNeedsVerification(false)
    clearSessionExpiredMessage()

    const cleanEmail = email.trim()
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setErrorMessage('Enter a valid email address.')
      return
    }
    if (!password) {
      setErrorMessage('Enter your password.')
      return
    }

    setIsSubmitting(true)
    try {
      const result = await signIn(cleanEmail, password)
      if (!result.ok) {
        setErrorMessage(result.error)
        setNeedsVerification(Boolean(result.needsEmailVerification))
        return
      }
      navigate(redirectTo, { replace: true })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setErrorMessage(null)
    setStatusMessage(null)
    setIsOAuthLoading(true)
    try {
      const result = await signInGoogle()
      if (!result.ok) {
        setErrorMessage(result.error)
        setIsOAuthLoading(false)
      }
    } catch {
      setIsOAuthLoading(false)
    }
  }

  const handleResend = async () => {
    const cleanEmail = email.trim()
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setErrorMessage('Enter your email address above before resending verification.')
      return
    }
    setIsResending(true)
    setStatusMessage(null)
    try {
      const result = await resendVerification(cleanEmail)
      if (!result.ok) {
        setErrorMessage(result.error)
        return
      }
      setStatusMessage(
        `Verification link sent to ${cleanEmail}. Check your inbox and spam folder.`,
      )
      setErrorMessage(null)
    } finally {
      setIsResending(false)
    }
  }

  const controlsDisabled = !isConfigured || isSubmitting || isOAuthLoading

  return (
    <AuthLayout
      title="Welcome back"
      subtitle="Sign in to access your Life OS dashboard and Smart Planner."
    >
      {expiredBanner && !errorMessage ? (
        <div className="auth-alert warn" role="alert">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          <span>{expiredBanner}</span>
        </div>
      ) : null}

      {errorMessage ? (
        <div className="auth-alert error" role="alert">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <span>{errorMessage}</span>
            {needsVerification ? (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{ alignSelf: 'flex-start' }}
                onClick={handleResend}
                disabled={isResending || !isConfigured}
              >
                {isResending ? (
                  <>
                    <Loader2 size={13} className="auth-spinner" aria-hidden="true" />
                    Sending…
                  </>
                ) : (
                  'Resend verification email'
                )}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {statusMessage ? (
        <div className="auth-alert success" role="status">
          <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      ) : null}

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <label className="auth-field">
          <span className="auth-label">Email address</span>
          <div className="auth-input-wrap">
            <span className="auth-input-icon" aria-hidden="true">
              <Mail size={15} />
            </span>
            <input
              type="email"
              className="field-input auth-input"
              placeholder="you@university.edu"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              disabled={controlsDisabled}
              required
            />
          </div>
        </label>

        <label className="auth-field">
          <span className="auth-label">Password</span>
          <div className="auth-input-wrap">
            <span className="auth-input-icon" aria-hidden="true">
              <Lock size={15} />
            </span>
            <input
              type={showPassword ? 'text' : 'password'}
              className="field-input auth-input has-toggle"
              placeholder="Enter your password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
              disabled={controlsDisabled}
              required
            />
            <button
              type="button"
              className="auth-password-toggle"
              onClick={() => setShowPassword((prev) => !prev)}
              aria-label={showPassword ? 'Hide password' : 'Show password'}
              disabled={controlsDisabled}
            >
              {showPassword ? <EyeOff size={15} /> : <Eye size={15} />}
            </button>
          </div>
        </label>

        <button
          type="submit"
          className="btn btn-primary auth-submit-btn"
          disabled={controlsDisabled}
        >
          {isSubmitting ? (
            <>
              <Loader2 size={15} className="auth-spinner" aria-hidden="true" />
              Signing in…
            </>
          ) : (
            'Sign in'
          )}
        </button>
      </form>

      <div className="auth-divider">or</div>

      <button
        type="button"
        className="btn auth-google-btn"
        onClick={handleGoogleSignIn}
        disabled={controlsDisabled}
      >
        {isOAuthLoading ? (
          <Loader2 size={15} className="auth-spinner" aria-hidden="true" />
        ) : (
          <GoogleIcon />
        )}
        Continue with Google
      </button>
      <p className="auth-oauth-note">
        Google sign-in requires configuring the Google provider in Supabase Auth.
      </p>

      <p className="auth-switch-row">
        New to Life OS?{' '}
        <Link to="/signup" className="auth-link">
          Create an account
        </Link>
      </p>
    </AuthLayout>
  )
}
