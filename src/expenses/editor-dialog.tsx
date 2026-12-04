import { useEffect, useRef } from 'react'
import type { ReactNode } from 'react'

import { useLocale } from './locale'

export function EditorDialog({ title, busy, onClose, children }: {
  title: string
  busy: boolean
  onClose: () => void
  children: (close: () => void) => ReactNode
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])

  return <dialog ref={dialog} className="record-dialog" aria-label={title} onClose={onClose}
    onCancel={(event) => { if (busy) event.preventDefault() }}>
    {children(() => dialog.current?.close())}
  </dialog>
}

export function EditorActions({ busy, removing, onRemove, close, saveLabel }: {
  busy: boolean
  removing: boolean
  onRemove?: () => void
  close: () => void
  saveLabel: string
}) {
  const { t } = useLocale()
  return (
    <footer>
      {onRemove && <button className="action remove-item" type="button" disabled={busy} onClick={onRemove}>
        {t(removing ? 'confirmRemove' : 'remove')}
      </button>}
      <button className="action" type="button" disabled={busy} onClick={close}>{t('cancel')}</button>
      {!removing && <button className="action primary" type="submit" disabled={busy}>
        {busy ? t('saving') : saveLabel}
      </button>}
    </footer>
  )
}
