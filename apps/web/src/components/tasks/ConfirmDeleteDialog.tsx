import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2, Trash2, X } from 'lucide-react'
import type { ActionResult } from '@/context/DashboardContext'

interface ConfirmDeleteDialogProps {
  title: string
  itemName: string
  description: string
  confirmLabel?: string
  onConfirm: () => Promise<ActionResult>
  onClose: () => void
}

export function ConfirmDeleteDialog({
  title,
  itemName,
  description,
  confirmLabel = 'Delete task',
  onConfirm,
  onClose,
}: ConfirmDeleteDialogProps) {
  const [isDeleting, setIsDeleting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isDeleting) {
        onClose()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isDeleting, onClose])

  const handleConfirm = async () => {
    setError(null)
    setIsDeleting(true)
    try {
      const result = await onConfirm()
      if (!result.ok) {
        setError(result.error)
        return
      }
      onClose()
    } finally {
      setIsDeleting(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isDeleting) onClose()
      }}
    >
      <div
        className="modal-dialog modal-dialog-sm"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-delete-title"
        aria-describedby="confirm-delete-desc"
      >
        <div className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span className="modal-danger-icon" aria-hidden="true">
              <Trash2 size={16} />
            </span>
            <h2 id="confirm-delete-title" className="modal-title">
              {title}
            </h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={onClose}
            disabled={isDeleting}
            aria-label="Cancel deletion"
          >
            <X size={17} aria-hidden="true" />
          </button>
        </div>

        <p id="confirm-delete-desc" className="modal-body-copy">
          Are you sure you want to delete <strong>“{itemName}”</strong>? {description}
        </p>

        {error ? (
          <div className="auth-alert error" role="alert">
            <AlertTriangle size={15} style={{ flexShrink: 0, marginTop: 1 }} aria-hidden="true" />
            <span>{error}</span>
          </div>
        ) : null}

        <div className="modal-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onClose}
            disabled={isDeleting}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger btn-sm"
            onClick={() => void handleConfirm()}
            disabled={isDeleting}
          >
            {isDeleting ? (
              <>
                <Loader2 size={14} className="auth-spinner" aria-hidden="true" />
                Deleting…
              </>
            ) : (
              <>
                <Trash2 size={14} aria-hidden="true" />
                {confirmLabel}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}
