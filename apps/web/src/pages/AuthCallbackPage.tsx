import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, CheckCircle2, Loader2 } from 'lucide-react'
import { supabase } from '@/services/supabaseClient'
import { AuthLayout } from '@/components/auth/AuthLayout'

export function AuthCallbackPage() {
  const navigate = useNavigate()
  const [errorMessage, setErrorMessage] = useState<string | null>(null)
  const [statusText, setStatusText] = useState('Completing authentication…')

  useEffect(() => {
    let cancelled = false

    async function completeCallback() {
      if (!supabase) {
        if (!cancelled) {
          setErrorMessage(
            'Supabase Auth is not configured yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY to apps/web/.env.local.',
          )
        }
        return
      }

      const params = new URLSearchParams(window.location.search)
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ''))

      const urlError =
        params.get('error_description') ||
        hashParams.get('error_description') ||
        params.get('error') ||
        hashParams.get('error')

      if (urlError) {
        if (!cancelled) {
          setErrorMessage(urlError)
        }
        return
      }

      // If Supabase returned a PKCE authorization code and didn't already exchange it,
      // exchange it explicitly while tolerating auto-exchange races.
      const code = params.get('code')
      const { data: initialData } = await supabase.auth.getSession()

      if (!initialData.session && code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code)
        if (exchangeError) {
          if (!cancelled) {
            setErrorMessage(
              exchangeError.message || 'Could not complete sign-in from the callback link.',
            )
          }
          return
        }
      }

      const { data: finalData, error: sessionError } = await supabase.auth.getSession()
      if (sessionError) {
        if (!cancelled) {
          setErrorMessage(sessionError.message)
        }
        return
      }

      if (!finalData.session) {
        if (!cancelled) {
          setErrorMessage(
            'The verification or sign-in link has expired or is invalid. Please try signing in again.',
          )
        }
        return
      }

      if (!cancelled) {
        setStatusText('Verified! Redirecting to your Life OS dashboard…')
        window.setTimeout(() => {
          navigate('/', { replace: true })
        }, 450)
      }
    }

    void completeCallback()

    return () => {
      cancelled = true
    }
  }, [navigate])

  return (
    <AuthLayout
      title={errorMessage ? 'Authentication issue' : 'Signing you in'}
      subtitle={
        errorMessage
          ? 'We could not finish processing your link.'
          : 'Confirming your session securely with Supabase Auth.'
      }
    >
      {errorMessage ? (
        <>
          <div className="auth-alert error" role="alert">
            <AlertTriangle size={16} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>{errorMessage}</span>
          </div>
          <Link to="/login" className="btn btn-primary auth-submit-btn">
            Back to sign in
          </Link>
        </>
      ) : (
        <div className="auth-alert success" role="status" aria-live="polite">
          {statusText.startsWith('Verified') ? (
            <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          ) : (
            <Loader2 size={17} className="auth-spinner" style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
          )}
          <span>{statusText}</span>
        </div>
      )}
    </AuthLayout>
  )
}
