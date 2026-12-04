import { useState } from 'react'
import type { FormEvent } from 'react'

import { EditorActions, EditorDialog } from './editor-dialog'
import { removeItem, saveItem, saveSettings } from './functions'
import { entryTypes, isEntryType, isMonth, labels, monthLabel, parseAmount } from './model'
import type { BudgetLine, EntryType, MonthData } from './model'

const amountText = (cents?: number | null) => cents == null ? '' : (cents / 100).toFixed(2)

export function BudgetDialog({ month, currency, group, line, onClose, onSaved }: {
  month: string
  currency: string
  group: EntryType
  line?: BudgetLine
  onClose: () => void
  onSaved: (message: string) => void
}) {
  const [type, setType] = useState<EntryType>(line?.type ?? group)
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState('')
  const title = line ? 'Edit budget item' : 'Add budget item'

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || removing) return
    const form = new FormData(event.currentTarget)
    const actual = String(form.get('actual') ?? '')
    setSaving(true)
    setError('')
    try {
      const result = await saveItem({
        data: {
          month, id: line?.id, type,
          label: String(form.get('label') ?? ''),
          planned: String(form.get('planned') ?? ''),
          actual, actualChanged: parseAmount(actual) !== (line?.actual ?? null),
          due: String(form.get('due') ?? ''),
          paid: form.has('paid'),
          notes: String(form.get('notes') ?? ''),
          eachMonth: form.has('eachMonth'),
        },
      })
      if (result.error) setError(result.error)
      else onSaved(line ? 'Budget item updated.' : 'Budget item added.')
    } catch {
      setError('Could not confirm the save. Try again.')
    } finally {
      setSaving(false)
    }
  }

  async function remove() {
    if (!line?.id) return
    if (!removing) {
      setRemoving(true)
      return
    }
    setSaving(true)
    try {
      const result = await removeItem({ data: { month, id: line.id, kind: 'budget' } })
      if (result.error) setError(result.error)
      else onSaved('Budget item removed.')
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
        <label>Name<input name="label" required maxLength={80} defaultValue={line?.label} autoFocus /></label>
        <label>Group<select value={type} onChange={(event) => {
          if (isEntryType(event.target.value)) setType(event.target.value)
        }}>{entryTypes.map((option) => <option key={option} value={option}>{labels[option]}</option>)}</select></label>
        <div className="form-grid">
          <label>Budget ({currency})<input name="planned" inputMode="decimal" maxLength={12}
            defaultValue={amountText(line?.planned)} /></label>
          <label>Actual ({currency})<input name="actual" inputMode="decimal" maxLength={12}
            defaultValue={amountText(line?.actual)} aria-describedby="actual-hint" /></label>
        </div>
        <p id="actual-hint" className="quiet">Clear Actual to use the ledger total.</p>
        {(type === 'bills' || type === 'debt') && (
          <label>Due date<input name="due" type="date" defaultValue={line?.due ?? ''} /></label>
        )}
        {type === 'bills' && <label className="repeat-control">
          <input name="paid" type="checkbox" defaultChecked={line?.paid} /> Paid
        </label>}
        <label>Notes<textarea name="notes" aria-label="Notes" rows={2} maxLength={500} defaultValue={line?.notes} /></label>
        <label className="repeat-control">
          <input name="eachMonth" type="checkbox" defaultChecked={line?.directEachMonth ?? type === 'income'} />
          <span>Each month<small>Carry the direct actual amount when copying the month.</small></span>
        </label>
        {removing && <p className="form-error">Remove this budget item? Its transactions stay in the ledger.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <EditorActions busy={saving} removing={removing} close={close} onRemove={line?.id ? remove : undefined}
          saveLabel={line ? 'Save changes' : 'Add budget item'} />
      </form>}
    </EditorDialog>
  )
}

export function MonthSettingsDialog({ data, onClose, onSaved, onMonthChange }: {
  data: MonthData
  onClose: () => void
  onSaved: (message: string) => void
  onMonthChange: (month: string) => void
}) {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [openMonth, setOpenMonth] = useState(data.month)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const fields = new FormData(event.currentTarget)
    setSaving(true)
    try {
      const result = await saveSettings({
        data: { month: data.month, title: String(fields.get('title') ?? ''), currency: String(fields.get('currency') ?? '') },
      })
      if (result.error) setError(result.error)
      else onSaved('Month settings updated.')
    } catch {
      setError('Could not confirm the save. Try again.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <EditorDialog title="Month settings" busy={saving} onClose={onClose}>
      {(close) => <form method="post" onSubmit={submit}>
        <header><h2>Month settings</h2><p>{monthLabel(data.month)}</p></header>
        <label>Month name<input name="title" defaultValue={data.title} maxLength={50} /></label>
        <label>Currency<input name="currency" defaultValue={data.currency} maxLength={8} required /></label>
        <div className="month-jump">
          <label>Open month<input type="month" value={openMonth} onChange={(event) => setOpenMonth(event.target.value)} /></label>
          <button type="button" className="action" disabled={saving || !isMonth(openMonth) || openMonth === data.month}
            onClick={() => { onClose(); onMonthChange(openMonth) }}>Open</button>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        <EditorActions busy={saving} removing={false} close={close} saveLabel="Save settings" />
      </form>}
    </EditorDialog>
  )
}
