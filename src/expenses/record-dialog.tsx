import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { addRecord } from './functions'
import { entryTypes, isEntryType, labels, monthLabel, shiftMonth, today } from './model'
import type { BudgetLine, EntryType } from './model'

export function RecordDialog({
  month, budgets, onClose, onSaved,
}: {
  month: string
  budgets: BudgetLine[]
  onClose: () => void
  onSaved: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [type, setType] = useState<EntryType>('expenses')
  const [id] = useState(() => crypto.randomUUID())
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const firstDay = month + '-01'
  const defaultDate = today().startsWith(month + '-') ? today() : firstDay
  const lastDay = new Date(Date.parse(shiftMonth(month, 1) + '-01T00:00:00Z') - 86400000).toISOString().slice(0, 10)
  const categories = Array.from(new Set(budgets.filter((line) => line.type === type).map((line) => line.label))).sort()

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const form = new FormData(event.currentTarget)
    setSaving(true)
    setError('')
    try {
      const result = await addRecord({
        data: {
          id, month, type,
          date: String(form.get('date') ?? ''),
          description: String(form.get('description') ?? ''),
          category: String(form.get('category') ?? ''),
          amount: String(form.get('amount') ?? ''),
          notes: String(form.get('notes') ?? ''),
        },
      })
      if (result.error) {
        setError(result.error)
        setSaving(false)
        return
      }
      onSaved()
    } catch {
      setError('Could not confirm the save. Try again.')
      setSaving(false)
    }
  }

  return (
    <dialog ref={dialog} className="record-dialog" aria-labelledby="record-title" onClose={onClose}
      onCancel={(event) => { if (saving) event.preventDefault() }}>
      <form onSubmit={submit}>
        <header><h2 id="record-title">Add record</h2><p>{monthLabel(month)}</p></header>
        <label>Description<input name="description" required maxLength={140} autoFocus /></label>
        <div className="form-grid">
          <label>Date<input name="date" type="date" min={firstDay} max={lastDay} defaultValue={defaultDate} required /></label>
          <label>Amount (€)<input name="amount" inputMode="decimal" placeholder="0.00" required maxLength={12} /></label>
          <label>Type<select name="type" value={type} onChange={(event) => {
            if (isEntryType(event.target.value)) setType(event.target.value)
          }}>{entryTypes.map((option) => <option key={option} value={option}>{labels[option]}</option>)}</select></label>
          <label>Category<input key={type} name="category" list="record-categories" maxLength={80}
            placeholder="Optional" /></label>
          <datalist id="record-categories">{categories.map((category) => <option key={category} value={category} />)}</datalist>
        </div>
        <label>Notes<textarea name="notes" rows={2} maxLength={500} placeholder="Optional" /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <footer>
          <button type="button" className="action" disabled={saving} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="submit" className="action primary" disabled={saving}>{saving ? 'Saving…' : 'Save record'}</button>
        </footer>
      </form>
    </dialog>
  )
}
