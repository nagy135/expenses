import { useState } from 'react'
import type { FormEvent } from 'react'

import { addRecord, removeItem } from './functions'
import { EditorActions, EditorDialog } from './editor-dialog'
import { dateInMonth, entryTypes, isEntryType, labels, monthLabel, today } from './model'
import type { BudgetLine, LedgerEntry, LedgerType } from './model'

export function RecordDialog({
  month, budgets, currency, record, onClose, onSaved,
}: {
  month: string
  budgets: BudgetLine[]
  currency: string
  record?: LedgerEntry
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [type, setType] = useState<LedgerType>(record?.type ?? 'expenses')
  const [id] = useState(() => record?.id ?? crypto.randomUUID())
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const title = record ? 'Edit record' : 'Add record'
  const firstDay = dateInMonth(month)
  const defaultDate = record ? record.date ?? '' : (today().startsWith(month + '-') ? today() : firstDay)
  const lastDay = dateInMonth(month, 31)
  const categories = Array.from(new Set(budgets.filter((line) => line.type === type).map((line) => line.label))).sort()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || removing) return
    const form = new FormData(event.currentTarget)
    setSaving(true)
    setError('')
    try {
      const result = await addRecord({
        data: {
          id, month, type, eachMonth: form.has('eachMonth'), edit: Boolean(record),
          date: String(form.get('date') ?? ''),
          dateLabel: String(form.get('dateLabel') ?? ''),
          description: String(form.get('description') ?? ''),
          category: String(form.get('category') ?? ''),
          amount: String(form.get('amount') ?? ''),
          notes: String(form.get('notes') ?? ''),
        },
      })
      if (result.error) setError(result.error)
      else onSaved(record ? 'Record updated.' : 'Record added.')
    } catch {
      setError('Could not confirm the save. Try again.')
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!removing) {
      setRemoving(true)
      return
    }
    setSaving(true)
    try {
      const result = await removeItem({ data: { month, id, kind: 'record' } })
      if (result.error) setError(result.error)
      else onSaved('Record removed.')
    } catch {
      setError('Could not confirm the removal.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <EditorDialog title={title} busy={saving} onClose={onClose}>
      {(close) => <form method="post" onSubmit={submit}>
        <header><h2>{title}</h2><p>{monthLabel(month)}</p></header>
        <label>Description<input name="description" maxLength={140} defaultValue={record?.description} autoFocus /></label>
        <div className="form-grid">
          <label>Date<input name="date" type="date" min={record ? undefined : firstDay} max={record ? undefined : lastDay}
            defaultValue={defaultDate} /></label>
          <label>Amount ({currency})<input name="amount" inputMode="decimal" placeholder="0.00"
            maxLength={record ? 80 : 12}
            defaultValue={record?.amountCents != null ? (record.amountCents / 100).toFixed(2) : record?.amountLabel} /></label>
          <label>Type<select name="type" value={type} onChange={(event) => {
            const value = event.target.value
            if (isEntryType(value) || value === 'uncategorized') setType(value)
          }}>{[...entryTypes, 'uncategorized' as const].map((option) => (
            <option key={option} value={option}>{labels[option]}</option>
          ))}</select></label>
          <label>Category<input key={type} name="category" list="record-categories" maxLength={80}
            defaultValue={type === record?.type && record.category !== 'Uncategorized' ? record.category : undefined}
            placeholder="Optional" /></label>
          <datalist id="record-categories">{categories.map((category) => <option key={category} value={category} />)}</datalist>
        </div>
        {record?.dateLabel && <label>Original date label<input name="dateLabel" maxLength={80} defaultValue={record.dateLabel} /></label>}
        <label>Notes<textarea name="notes" aria-label="Notes" rows={2} maxLength={500} defaultValue={record?.notes} placeholder="Optional" /></label>
        <label className="repeat-control">
          <input name="eachMonth" type="checkbox" defaultChecked={record?.eachMonth} disabled={type === 'uncategorized'} />
          <span>Each month<small>Include when copying this month into the next one.</small></span>
        </label>
        {removing && <p className="form-error">Remove this record from {monthLabel(month)}?</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <EditorActions busy={saving} removing={removing} close={close} onRemove={record ? remove : undefined}
          saveLabel={record ? 'Save changes' : 'Save record'} />
      </form>}
    </EditorDialog>
  )
}
