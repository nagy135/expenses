import { useState } from 'react'
import type { FormEvent } from 'react'

import { EditorActions, EditorDialog } from './editor-dialog'
import { removeItem, saveItem, saveSettings } from './functions'
import { useLocale } from './locale'
import type { MessageKey } from './translations'
import { entryTypes, isEntryType, isMonth, parseAmount } from './model'
import type { BudgetLine, EntryType, MonthData } from './model'

export function BudgetDialog({ month, currency, group, line, onClose, onSaved }: {
  month: string
  currency: string
  group: EntryType
  line?: BudgetLine
  onClose: () => void
  onSaved: (message: MessageKey) => void
}) {
  const { t, month: monthName, amount } = useLocale()
  const [type, setType] = useState<EntryType>(line?.type ?? group)
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)
  const title = t(line ? 'editBudgetItem' : 'addBudgetItem')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || removing) return
    const form = new FormData(event.currentTarget)
    const actual = String(form.get('actual') ?? '')
    setSaving(true)
    setError(null)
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
      else onSaved(line ? 'budgetUpdated' : 'budgetAdded')
    } catch {
      setError('saveFailed')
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
      else onSaved('budgetRemoved')
    } catch {
      setError('removeFailed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <EditorDialog title={title} busy={saving} onClose={onClose}>
      {(close) => <form method="post" noValidate onSubmit={submit}>
        <header><h2>{title}</h2><p>{monthName(month)}</p></header>
        <label>{t('name')}<input name="label" required maxLength={80} defaultValue={line?.label} autoFocus /></label>
        <label>{t('group')}<select value={type} onChange={(event) => {
          if (isEntryType(event.target.value)) setType(event.target.value)
        }}>{entryTypes.map((option) => <option key={option} value={option}>{t(option)}</option>)}</select></label>
        <div className="form-grid">
          <label>{t('budgetIn', { currency })}<input name="planned" inputMode="decimal" maxLength={12}
            defaultValue={amount(line?.planned)} /></label>
          <label>{t('actualIn', { currency })}<input name="actual" inputMode="decimal" maxLength={12}
            defaultValue={amount(line?.actual)} aria-describedby="actual-hint" /></label>
        </div>
        <p id="actual-hint" className="quiet">{t('clearActualHint')}</p>
        {(type === 'bills' || type === 'debt') && (
          <label>{t('dueDate')}<input name="due" type="date" defaultValue={line?.due ?? ''} /></label>
        )}
        {type === 'bills' && <label className="repeat-control">
          <input name="paid" type="checkbox" defaultChecked={line?.paid} /> {t('paid')}
        </label>}
        <label>{t('notes')}<textarea name="notes" aria-label={t('notes')} rows={2} maxLength={500} defaultValue={line?.notes} /></label>
        <label className="repeat-control">
          <input name="eachMonth" type="checkbox" defaultChecked={line?.directEachMonth ?? type === 'income'} />
          <span>{t('eachMonth')}<small>{t('repeatActualHint')}</small></span>
        </label>
        {removing && <p className="form-error">{t('removeBudgetPrompt')}</p>}
        {error && <p className="form-error" role="alert">{t(error)}</p>}
        <EditorActions busy={saving} removing={removing} close={close} onRemove={line?.id ? remove : undefined}
          saveLabel={t(line ? 'saveChanges' : 'addBudgetItem')} />
      </form>}
    </EditorDialog>
  )
}

export function MonthSettingsDialog({ data, onClose, onSaved, onMonthChange }: {
  data: MonthData
  onClose: () => void
  onSaved: (message: MessageKey) => void
  onMonthChange: (month: string) => void
}) {
  const { t, month: monthName } = useLocale()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)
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
      else onSaved('settingsUpdated')
    } catch {
      setError('saveFailed')
    } finally {
      setSaving(false)
    }
  }

  return (
    <EditorDialog title={t('monthSettings')} busy={saving} onClose={onClose}>
      {(close) => <form method="post" noValidate onSubmit={submit}>
        <header><h2>{t('monthSettings')}</h2><p>{monthName(data.month)}</p></header>
        <label>{t('monthName')}<input name="title" defaultValue={data.title} placeholder={monthName(data.month)} maxLength={50} /></label>
        <label>{t('currency')}<input name="currency" defaultValue={data.currency} maxLength={8} required /></label>
        <div className="month-jump">
          <label>{t('openMonth')}<input type="month" value={openMonth} onChange={(event) => setOpenMonth(event.target.value)} /></label>
          <button type="button" className="action" disabled={saving || !isMonth(openMonth) || openMonth === data.month}
            onClick={() => { onClose(); onMonthChange(openMonth) }}>{t('open')}</button>
        </div>
        {error && <p className="form-error" role="alert">{t(error)}</p>}
        <EditorActions busy={saving} removing={false} close={close} saveLabel={t('saveSettings')} />
      </form>}
    </EditorDialog>
  )
}
