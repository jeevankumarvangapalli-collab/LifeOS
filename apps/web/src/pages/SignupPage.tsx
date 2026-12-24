import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router-dom'
import {
  AlertTriangle,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Lock,
  Mail,
  User,
} from 'lucide-react'
import { useAuth } from '@/context/AuthContext'
import { AuthLayout } from '@/components/auth/AuthLayout'
import { GoogleIcon } from '@/components/auth/GoogleIcon'

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export function SignupPage() {
  const { isConfigured, isLoading, session, signUp, signInGoogle, resendVerification } =
    useAuth()
  const navigate = useNavigate()

  const [displayName, setDisplayName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isOAuthLoading, setIsOAuthLoading] = useState(false)
  const [isResending, setIsResending] = useState(false)
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [verificationSentTo, setVerificationSentTo] = useState<string | null>(null)
  const [resendMessage, setResendMessage] = useState<string | null>(null)

  if (!isLoading && session) {
    return <Navigate to="/" replace />
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setErrorMessage(null)
    setResendMessage(null)

    const cleanName = displayName.trim()
    const cleanEmail = email.trim()

    if (cleanName.length < 2) {
      setErrorMessage('Enter your name (at least 2 characters).')
      return
    }
    if (!EMAIL_PATTERN.test(cleanEmail)) {
      setErrorMessage('Enter a valid email address.')
      return
    }
    if (password.length < 8) {
      setErrorMessage('Password must be at least 8 characters long.')
      return
    }
    if (password !== confirmPassword) {
      setErrorMessage('Passwords do not match.')
      return
    }

    setIsSubmitting(true)
    try {
      const result = await signUp({
        displayName: cleanName,
        email: cleanEmail,
        password,
      })
      if (!result.ok) {
        setErrorMessage(result.error)
        return
      }
      if (result.data.requiresEmailVerification) {
        setVerificationSentTo(cleanEmail)
        return
      }
      navigate('/', { replace: true })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleGoogleSignIn = async () => {
    setErrorMessage(null)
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
    if (!verificationSentTo) return
    setIsResending(true)
    setResendMessage(null)
    setErrorMessage(null)
    try {
      const result = await resendVerification(verificationSentTo)
      if (!result.ok) {
        setErrorMessage(result.error)
        return
      }
      setResendMessage('Another verification email has been sent. Please check your inbox.')
    } finally {
      setIsResending(false)
    }
  }

  const controlsDisabled = !isConfigured || isSubmitting || isOAuthLoading

  if (verificationSentTo) {
    return (
      <AuthLayout
        title="Verify your email"
        subtitle="One quick step before entering your Life OS workspace."
      >
        <div className="auth-alert success" role="status">
          <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          <span>
            We sent a confirmation link to <strong>{verificationSentTo}</strong>. Open the link
            to verify your account and finish initializing your profile.
          </span>
        </div>

        {errorMessage ? (
          <div className="auth-alert error" role="alert">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
        ) : null}

        {resendMessage ? (
          <div className="auth-alert success" role="status">
            <CheckCircle2 size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>{resendMessage}</span>
          </div>
        ) : null}

        <button
          type="button"
          className="btn btn-secondary auth-submit-btn"
          onClick={handleResend}
          disabled={isResending}
        >
          {isResending ? (
            <>
              <Loader2 size={15} className="auth-spinner" aria-hidden="true" />
              Sending…
            </>
          ) : (
            'Resend verification email'
          )}
        </button>

        <p className="auth-switch-row">
          Already verified?{' '}
          <Link to="/login" className="auth-link">
            Return to sign in
          </Link>
        </p>
      </AuthLayout>
    )
  }

  return (
    <AuthLayout
      title="Create your account"
      subtitle="Start organizing classes, tasks, habits, and daily plans."
    >
      {errorMessage ? (
        <div className="auth-alert error" role="alert">
          <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      ) : null}

      <form className="auth-form" onSubmit={handleSubmit} noValidate>
        <label className="auth-field">
          <span className="auth-label">Display name</span>
          <div className="auth-input-wrap">
            <span className="auth-input-icon" aria-hidden="true">
              <User size={15} />
            </span>
            <input
              type="text"
              className="field-input auth-input"
              placeholder="Jeevan Kumar"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              autoComplete="name"
              disabled={controlsDisabled}
              required
            />
          </div>
        </label>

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
              placeholder="At least 8 characters"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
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
          <span className="auth-field-hint">Use at least 8 characters.</span>
        </label>

        <label className="auth-field">
          <span className="auth-label">Confirm password</span>
          <div className="auth-input-wrap">
            <span className="auth-input-icon" aria-hidden="true">
              <Lock size={15} />
            </span>
            <input
              type={showPassword ? 'text' : 'password'}
              className="field-input auth-input"
              placeholder="Re-enter your password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              autoComplete="new-password"
              disabled={controlsDisabled}
              required
            />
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
              Creating account…
            </>
          ) : (
            'Create account'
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
        Already have an account?{' '}
        <Link to="/login" className="auth-link">
          Sign in
        </Link>
      </p>
    </AuthLayout>
  )
}
