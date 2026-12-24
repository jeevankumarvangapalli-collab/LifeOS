import { Link } from 'react-router-dom'
import { ArrowLeft, Compass } from 'lucide-react'
import { EmptyState } from '@/components/ui/StateViews'

export function NotFoundPage() {
  return (
    <div style={{ maxWidth: 520, margin: '48px auto' }}>
      <h1 className="sr-only">Page not found</h1>
      <EmptyState
        title="Page not found"
        description="That route does not exist in the Life OS web workspace yet."
        icon={<Compass size={22} aria-hidden="true" />}
        action={
          <Link to="/" className="btn btn-primary btn-sm">
            <ArrowLeft size={14} aria-hidden="true" />
            Return to Dashboard
          </Link>
        }
      />
    </div>
  )
}
