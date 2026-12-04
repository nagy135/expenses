import { useEffect, useRef, useState } from 'react'
import type { FormEvent } from 'react'

import { addRecord, updateImportedRecurrence } from './functions'
import { dateInMonth, entryTypes, euros, isEntryType, labels, monthLabel, today } from './model'
import type { BudgetLine, EntryType, LedgerEntry } from './model'

export function RecordDialog({
  month, budgets, record, onClose, onSaved,
}: {
  month: string
  budgets: BudgetLine[]
  record?: LedgerEntry
  onClose: () => void
  onSaved: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [type, setType] = useState<EntryType>(isEntryType(record?.type) ? record.type : 'expenses')
  const [id] = useState(() => record?.id ?? crypto.randomUUID())
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const imported = record && record.id.startsWith('archive-') ? record : null
  const firstDay = dateInMonth(month)
  const defaultDate = record?.date ?? (today().startsWith(month + '-') ? today() : firstDay)
  const lastDay = dateInMonth(month, 31)
  const categories = Array.from(new Set(budgets.filter((line) => line.type === type).map((line) => line.label))).sort()

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal()
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const form = new FormData(event.currentTarget)
    const eachMonth = form.has('eachMonth')
    setSaving(true)
    setError('')
    try {
      const result = imported
        ? await updateImportedRecurrence({ data: { id, month, eachMonth } })
        : await addRecord({
          data: {
            id, month, type, eachMonth, edit: Boolean(record),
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
      <form method="post" onSubmit={submit}>
        <header><h2 id="record-title">{record ? 'Edit record' : 'Add record'}</h2><p>{monthLabel(month)}</p></header>
        {imported ? (
          <p className="imported-record">
            <strong>{imported.description}</strong><span>{euros(imported.amountCents ?? 0)}</span>
          </p>
        ) : (
          <>
            <label>Description<input name="description" required maxLength={140} defaultValue={record?.description} autoFocus /></label>
            <div className="form-grid">
              <label>Date<input name="date" type="date" min={firstDay} max={lastDay} defaultValue={defaultDate} required /></label>
              <label>Amount (€)<input name="amount" inputMode="decimal" placeholder="0.00" required maxLength={12}
                defaultValue={record?.amountCents != null ? (record.amountCents / 100).toFixed(2) : undefined} /></label>
              <label>Type<select name="type" value={type} onChange={(event) => {
                if (isEntryType(event.target.value)) setType(event.target.value)
              }}>{entryTypes.map((option) => <option key={option} value={option}>{labels[option]}</option>)}</select></label>
              <label>Category<input key={type} name="category" list="record-categories" maxLength={80}
                defaultValue={type === record?.type && record.category !== 'Uncategorized' ? record.category : undefined}
                placeholder="Optional" /></label>
              <datalist id="record-categories">{categories.map((category) => <option key={category} value={category} />)}</datalist>
            </div>
            <label>Notes<textarea name="notes" rows={2} maxLength={500} defaultValue={record?.notes} placeholder="Optional" /></label>
          </>
        )}
        <label className="repeat-control">
          <input name="eachMonth" type="checkbox" defaultChecked={record?.eachMonth} autoFocus={Boolean(imported)} />
          <span>Each month<small>Include when copying this month into the next one.</small></span>
        </label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <footer>
          <button type="button" className="action" disabled={saving} onClick={() => dialog.current?.close()}>Cancel</button>
          <button type="submit" className="action primary" disabled={saving}>
            {saving ? 'Saving…' : record ? 'Save changes' : 'Save record'}
          </button>
        </footer>
      </form>
    </dialog>
  )
}
