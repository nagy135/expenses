import { useState } from 'react'
import type { FormEvent } from 'react'

import { addRecord, removeItem } from './functions'
import { EditorActions, EditorDialog } from './editor-dialog'
import { useLocale } from './locale'
import type { MessageKey } from './translations'
import { dateInMonth, entryTypes, isEntryType, today, uncategorizedName } from './model'
import type { BudgetLine, LedgerEntry, LedgerType } from './model'

export function RecordDialog({
  month, budgets, currency, record, onClose, onSaved,
}: {
  month: string
  budgets: BudgetLine[]
  currency: string
  record?: LedgerEntry
  onClose: () => void
  onSaved: (message: MessageKey) => void
}) {
  const { t, month: monthName, amount } = useLocale()
  const [type, setType] = useState<LedgerType>(record?.type ?? 'expenses')
  const [id] = useState(() => record?.id ?? crypto.randomUUID())
  const [error, setError] = useState<MessageKey | null>(null)
  const [saving, setSaving] = useState(false)
  const [removing, setRemoving] = useState(false)
  const title = t(record ? 'editRecord' : 'addRecord')
  const firstDay = dateInMonth(month)
  const defaultDate = record ? record.date ?? '' : (today().startsWith(month + '-') ? today() : firstDay)
  const lastDay = dateInMonth(month, 31)
  const categories = Array.from(new Set(budgets.filter((line) => line.type === type).map((line) => line.label))).sort()

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving || removing) return
    const form = new FormData(event.currentTarget)
    setSaving(true)
    setError(null)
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
      else onSaved(record ? 'recordUpdated' : 'recordAdded')
    } catch {
      setError('saveFailed')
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
      else onSaved('recordRemoved')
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
        <label>{t('description')}<input name="description" maxLength={140} defaultValue={record?.description} autoFocus /></label>
        <div className="form-grid">
          <label>{t('date')}<input name="date" type="date" min={record ? undefined : firstDay} max={record ? undefined : lastDay}
            defaultValue={defaultDate} /></label>
          <label>{t('amountIn', { currency })}<input name="amount" inputMode="decimal" placeholder={amount(0)}
            maxLength={record ? 80 : 12}
            defaultValue={record?.amountCents != null ? amount(record.amountCents) : record?.amountLabel} /></label>
          <label>{t('type')}<select name="type" value={type} onChange={(event) => {
            const value = event.target.value
            if (isEntryType(value) || value === 'uncategorized') setType(value)
          }}>{[...entryTypes, 'uncategorized' as const].map((option) => (
            <option key={option} value={option}>{t(option)}</option>
          ))}</select></label>
          <label>{t('category')}<input key={type} name="category" list="record-categories" maxLength={80}
            defaultValue={type === record?.type && record.category !== uncategorizedName ? record.category : undefined}
            placeholder={t('optional')} /></label>
          <datalist id="record-categories">{categories.map((category) => <option key={category} value={category} />)}</datalist>
        </div>
        {record?.dateLabel && <label>{t('originalDate')}<input name="dateLabel" maxLength={80} defaultValue={record.dateLabel} /></label>}
        <label>{t('notes')}<textarea name="notes" aria-label={t('notes')} rows={2} maxLength={500} defaultValue={record?.notes} placeholder={t('optional')} /></label>
        <label className="repeat-control">
          <input name="eachMonth" type="checkbox" defaultChecked={record?.eachMonth} disabled={type === 'uncategorized'} />
          <span>{t('eachMonth')}<small>{t('repeatRecordHint')}</small></span>
        </label>
        {removing && <p className="form-error">{t('removeRecordPrompt', { month: monthName(month) })}</p>}
        {error && <p className="form-error" role="alert">{t(error)}</p>}
        <EditorActions busy={saving} removing={removing} close={close} onRemove={record ? remove : undefined}
          saveLabel={t(record ? 'saveChanges' : 'saveRecord')} />
      </form>}
    </EditorDialog>
  )
}
