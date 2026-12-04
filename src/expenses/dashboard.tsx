import { useState } from 'react'
import type { CSSProperties } from 'react'

import { BudgetDialog, MonthSettingsDialog } from './budget-dialog'
import { RecordDialog } from './record-dialog'
import { copyMonth } from './functions'
import { signOut } from './login-functions'
import { LanguageSelector, useLocale } from './locale'
import type { MessageKey } from './translations'
import { categoryKey, entryTypes, isMonth, shiftMonth, signedAmount, today } from './model'
import type { BudgetLine, EntryType, LedgerEntry, LedgerType, MonthData } from './model'

const outflows = ['bills', 'expenses', 'debt', 'savings'] as const
const allocation = [...outflows, 'remaining'] as const
const colors = {
  income: 'var(--save)', bills: 'var(--bills)', expenses: 'var(--spend)',
  debt: 'var(--debt)', savings: 'var(--save)', remaining: 'var(--left)',
  uncategorized: 'var(--ink-2)',
}

type Filter = { type: LedgerType | 'all'; category?: string }
type Editor =
  | { kind: 'record'; record?: LedgerEntry }
  | { kind: 'budget'; group: EntryType; line?: BudgetLine }
  | { kind: 'settings' }

const addLabel: Record<EntryType, MessageKey> = {
  income: 'addIncome', bills: 'addBill', expenses: 'addExpenseCategory',
  debt: 'addDebt', savings: 'addSavingsGoal',
}
type Status = MessageKey | { records: number; budgetLines: number }

export function Dashboard({
  data, onMonthChange, onRecordsChange,
}: {
  data: MonthData
  onMonthChange: (month: string) => void
  onRecordsChange: () => Promise<void>
}) {
  const { t, month: monthName, day, money: formatMoney, count, category } = useLocale()
  const [filter, setFilter] = useState<Filter>({ type: 'all' })
  const [search, setSearch] = useState('')
  const [editor, setEditor] = useState<Editor | null>(null)
  const [budgetGroup, setBudgetGroup] = useState<(typeof outflows)[number]>('expenses')
  const [copying, setCopying] = useState(false)
  const [signingOut, setSigningOut] = useState(false)
  const [status, setStatus] = useState<Status | null>(null)
  const money = (cents: number) => formatMoney(cents, data.currency)
  const statusText = typeof status === 'string' ? t(status) : status ? t('copied', {
    records: count('recurring', status.records), budgets: count('budget', status.budgetLines),
  }) : ''
  const currentMonth = today().slice(0, 7)
  const previous = shiftMonth(data.month, -1)
  const next = shiftMonth(data.month, 1)
  const options = Array.from(new Set([previous, data.month, next, currentMonth, ...data.importedMonths]))
    .filter(isMonth).sort().reverse()
  const spent = outflows.reduce((sum, type) => sum + data.totals[type], 0)
  const remaining = data.totals.income - spent
  const amounts = { ...data.totals, remaining }
  const scaleTotal = allocation.reduce((sum, type) => sum + Math.max(0, amounts[type]), 0)
  const query = search.trim().toLowerCase()
  const entries = data.entries.filter((entry) => (
    (filter.type === 'all' || filter.type === entry.type)
    && (!filter.category || categoryKey(entry.category) === categoryKey(filter.category))
    && (!query || [entry.description, entry.category, category(entry.category), entry.notes].some((value) => value.toLowerCase().includes(query)))
  )).sort((a, b) => (b.date ?? '').localeCompare(a.date ?? ''))
  const ledgerGroups = new Map<string, LedgerEntry[]>()
  for (const entry of entries) {
    const date = entry.date ? day(entry.date) : entry.dateLabel || t('undated')
    const dayEntries = ledgerGroups.get(date) ?? []
    dayEntries.push(entry)
    ledgerGroups.set(date, dayEntries)
  }

  function selectBudget(type: EntryType, category?: string) {
    setFilter((previous) => previous.type === type && previous.category === category
      ? { type: 'all' } : { type, category })
  }

  function clearFilters() {
    setFilter({ type: 'all' })
    setSearch('')
  }

  async function onSignOut() {
    setSigningOut(true)
    try {
      await signOut()
      window.location.reload()
    } catch {
      setStatus('signOutFailed')
      setSigningOut(false)
    }
  }

  async function onSaved(message: MessageKey) {
    if (editor?.kind === 'budget' || (editor?.kind === 'record' && !editor.record)) clearFilters()
    setStatus(message)
    setEditor(null)
    try {
      await onRecordsChange()
    } catch {
      setStatus('savedReload')
    }
  }

  async function onCopyPreviousMonth() {
    setCopying(true)
    setStatus(null)
    try {
      const result = await copyMonth({ data: data.month })
      if (result.error !== null) {
        setStatus(result.error)
        return
      }
      const { records, budgetLines } = result
      setStatus(records || budgetLines ? { records, budgetLines } : 'nothingToCopy')
      await onRecordsChange()
    } catch {
      setStatus('copyFailed')
    } finally {
      setCopying(false)
    }
  }

  function editRecord(record?: LedgerEntry) {
    setStatus(null)
    setEditor({ kind: 'record', record })
  }

  return (
    <main className="wrap">
      <header className="top">
        <h1 className="brand">
          <span className="brand-mark" aria-hidden="true">
            {outflows.map((type) => <i key={type} style={{ background: colors[type] }} />)}
          </span>
          {t('app')}
        </h1>
        <div className="tools">
          <div className="month" aria-label={t('monthNavigation')} role="group">
            <button type="button" aria-label={t('previousMonth')} disabled={!isMonth(previous)}
              onClick={() => onMonthChange(previous)}>‹</button>
            <select aria-label={t('month')} value={data.month} onChange={(event) => onMonthChange(event.target.value)}>
              {options.map((month) => <option key={month} value={month}>{monthName(month)}</option>)}
            </select>
            <button type="button" aria-label={t('nextMonth')} disabled={!isMonth(next)}
              onClick={() => onMonthChange(next)}>›</button>
          </div>
          <button type="button" className="action" onClick={() => onMonthChange(today().slice(0, 7))}>{t('today')}</button>
          <button type="button" className="action" onClick={() => setEditor({ kind: 'settings' })}>{t('monthSettings')}</button>
          {data.importedMonths.includes(previous) && (
            <button type="button" className="action" disabled={copying} onClick={onCopyPreviousMonth}>
              {t(copying ? 'copying' : 'copyPrevious')}
            </button>
          )}
          <button type="button" className="action primary" onClick={() => editRecord()}>
            {t('addRecord')}
          </button>
          <button type="button" className="action sign-out" disabled={signingOut} onClick={onSignOut}>{t('signOut')}</button>
        </div>
        <LanguageSelector />
      </header>
      {status && <p role="status" className="status month-status">{statusText}</p>}

      <section className="allot" aria-labelledby="allocation-title">
        <div className="headline">
          <h2 id="allocation-title">{t('monthlyAllocation', { month: data.title || monthName(data.month) })}</h2>
          <div className="left"><strong className="cond">{money(remaining)}</strong> {t(remaining < 0 ? 'balance' : 'leftAmount')}</div>
        </div>
        <div className={'strip' + (filter.type !== 'all' ? ' focused' : '')} role="group" aria-label={t('incomeAllocation')}>
          {scaleTotal ? allocation.map((type) => {
            const amount = amounts[type]
            if (amount <= 0) return null
            const share = amount / scaleTotal
            const title = t(type === 'remaining' ? 'left' : type)
            const style = { flexGrow: amount } as CSSProperties
            const className = 'seg' + (share < .08 ? ' narrow' : share < .15 ? ' tight' : '')
            const content = <><span className="lab">{title}</span><strong className="amt cond">{money(amount)}</strong></>
            return type === 'remaining'
              ? <div key={type} className={className} style={style} data-k={type}
                  aria-label={title + ': ' + money(amount)}>{content}</div>
              : <button key={type} className={className} style={style} data-k={type}
                  aria-label={title + ': ' + money(amount)} aria-pressed={filter.type === type}
                  onClick={() => selectBudget(type)}>{content}</button>
          }) : <p className="quiet">{t('noActivity', { month: data.title || monthName(data.month) })}</p>}
        </div>
        <div className="scale"><span>{money(0)}</span><span>{money(scaleTotal)}</span></div>
        <ul className="legend">
          {allocation.map((type) => (
            <li key={type}><i style={{ background: colors[type] }} aria-hidden="true" />
              <span>{t(type === 'remaining' ? 'left' : type)}</span><strong>{money(amounts[type])}</strong>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid">
        <div className="budget-stack">
          <IncomeSection lines={data.budgets.filter((line) => line.type === 'income')} actualTotal={data.totals.income}
            money={money} edit={(line) => setEditor({ kind: 'budget', group: 'income', line })} />
          <section className="panel" aria-labelledby="budget-title">
            <h2 id="budget-title">{t('budgetVsActual')}</h2>
            <p className="sub">{t('outflow', { amount: money(spent) })}</p>
            <div className="filters" role="group" aria-label={t('budgetGroups')}>
              {outflows.map((type) => (
                <button type="button" key={type} className="chip" aria-pressed={budgetGroup === type}
                  onClick={() => setBudgetGroup(type)}>{t(type)}</button>
              ))}
            </div>
            <div className="budget-group-heading">
              <h3 className="gh">{t(budgetGroup)}</h3>
              <button type="button" className="action small-action"
                onClick={() => setEditor({ kind: 'budget', group: budgetGroup })}>{t(addLabel[budgetGroup])}</button>
            </div>
            {data.budgets.some((line) => line.type === budgetGroup) ? (
              <ul className="group">
                {data.budgets.filter((line) => line.type === budgetGroup).map((line) => (
                  <BudgetRow key={line.id} line={line} money={money}
                    pressed={filter.type === line.type && filter.category === line.label}
                    onSelect={() => selectBudget(line.type, line.label)}
                    onEdit={() => setEditor({ kind: 'budget', group: line.type, line })} />
                ))}
              </ul>
            ) : <p className="quiet">{t('noBudgetItems')}</p>}
            <CashFlow data={data} money={money} />
          </section>
        </div>

        <section className="panel" aria-labelledby="ledger-title">
          <div className="lhead"><h2 id="ledger-title">{t('ledger')}</h2></div>
          <div className="filters" role="group" aria-label={t('recordTypes')}>
            {(['all', ...entryTypes, ...(data.entries.some((entry) => entry.type === 'uncategorized')
              ? ['uncategorized'] as const : [])] as const).map((type) => (
              <button key={type} type="button" className="chip" aria-pressed={filter.type === type && !filter.category}
                onClick={() => setFilter({ type })}>
                {type !== 'all' && <i style={{ background: colors[type] }} aria-hidden="true" />}
                {t(type)}
              </button>
            ))}
          </div>
          <div className="search">
            <input type="search" aria-label={t('searchRecords')} placeholder={t('searchRecords')}
              value={search} onChange={(event) => setSearch(event.target.value)} />
          </div>
          {filter.category && <p className="active-cat">
            {t('showingCategory', { name: category(filter.category) })} <button type="button" onClick={() => setFilter({ type: 'all' })}>{t('clearCategory')}</button>
          </p>}
          {ledgerGroups.size ? Array.from(ledgerGroups, ([day, dayEntries]) => (
            <div key={day}>
              <h3 className="dh"><span>{day}</span><span>{money(dayEntries.reduce((sum, entry) => sum + signedAmount(entry), 0))}</span></h3>
              <ul className="day">
                {dayEntries.map((entry) => (
                  <li key={entry.id} className="tx" style={{ '--c': colors[entry.type] } as CSSProperties}>
                    <i className="dot" aria-hidden="true" />
                    <div className="detail">
                      <strong>{category(entry.description)}</strong>
                      <small>{entry.category === entry.description ? t(entry.type) : category(entry.category)}</small>
                      {entry.notes && <small className="entry-note">{entry.notes}</small>}
                      {entry.eachMonth && <small className="repeating">{t('eachMonth')}</small>}
                    </div>
                    <div className="record-actions">
                      <span className={'a' + (signedAmount(entry) > 0 ? ' in' : '')}>
                        {entry.amountCents === null ? entry.amountLabel || '—' : money(signedAmount(entry))}
                      </span>
                      <button type="button" className="edit-record" aria-label={t('editNamedRecord', { name: category(entry.description) })}
                        onClick={() => editRecord(entry)}>{t('edit')}</button>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )) : <div className="empty">
            <p>{t(data.entries.length ? 'noMatchingRecords' : 'noRecords')}</p>
            {data.entries.length > 0 && <button type="button" onClick={clearFilters}>{t('clearFilters')}</button>}
          </div>}
          <div className="lfoot" aria-live="polite">
            <span>{count('record', entries.length)}</span>
            <b>{money(entries.reduce((sum, entry) => sum + signedAmount(entry), 0))}</b>
          </div>
        </section>
      </div>
      {editor?.kind === 'record' && <RecordDialog month={data.month} budgets={data.budgets} currency={data.currency}
        record={editor.record} onClose={() => setEditor(null)} onSaved={onSaved} />}
      {editor?.kind === 'budget' && <BudgetDialog month={data.month} currency={data.currency} group={editor.group}
        line={editor.line} onClose={() => setEditor(null)} onSaved={onSaved} />}
      {editor?.kind === 'settings' && <MonthSettingsDialog data={data} onClose={() => setEditor(null)}
        onSaved={onSaved} onMonthChange={onMonthChange} />}
    </main>
  )
}

function IncomeSection({ lines, actualTotal, money, edit }: {
  lines: BudgetLine[]
  actualTotal: number
  money: (cents: number) => string
  edit: (line?: BudgetLine) => void
}) {
  const { t, category } = useLocale()
  const planned = lines.flatMap((line) => line.planned === null ? [] : [line.planned])
  const plannedTotal = planned.length ? planned.reduce((sum, amount) => sum + amount, 0) : null

  return (
    <section className="panel" aria-labelledby="income-title">
      <div className="budget-group-heading">
        <h2 id="income-title">{t('income')}</h2>
        <button type="button" className="action small-action" onClick={() => edit()}>{t(addLabel.income)}</button>
      </div>
      {lines.length ? (
        <table className="income-table" aria-labelledby="income-title">
          <thead>
            <tr><th scope="col">{t('incomeSource')}</th><th scope="col">{t('budget')}</th><th scope="col">{t('actual')}</th>
              <th scope="col" aria-label={t('actions')} /></tr>
          </thead>
          <tbody>
            {lines.map((line) => (
              <tr key={line.id}>
                <th scope="row">{category(line.label)}</th>
                <td>{line.planned === null ? '—' : money(line.planned)}</td>
                <td>{line.actual === null ? '—' : money(line.actual)}</td>
                <td><button className="edit-record" type="button" aria-label={t('editIncome', { name: category(line.label) })}
                  onClick={() => edit(line)}>{t('edit')}</button></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row">{t('total')}</th>
              <td>{plannedTotal === null ? '—' : money(plannedTotal)}</td>
              <td>{money(actualTotal)}</td><td />
            </tr>
          </tfoot>
        </table>
      ) : <p className="quiet">{t('noIncome')}</p>}
    </section>
  )
}

function BudgetRow({
  line, pressed, onSelect, onEdit, money,
}: { line: BudgetLine; pressed: boolean; onSelect: () => void; onEdit: () => void; money: (cents: number) => string }) {
  const { t, day, category } = useLocale()
  const { planned } = line
  const actual = line.actual ?? 0
  const base = Math.max(planned ?? 0, actual, 1)
  const budgetWidth = Math.max(0, planned ?? 0) / base * 100
  const actualWidth = Math.max(0, actual) / base * 100
  const over = planned !== null && actual > planned
  return (
    <li className="budget-edit-row">
      <button type="button" className="brow" aria-pressed={pressed} onClick={onSelect}>
        <span className="line"><span>{category(line.label)}</span>
          <span className="v"><b>{line.actual === null ? '—' : money(actual)}</b> / {planned === null ? '—' : money(planned)}</span>
        </span>
        <span className="bar" aria-hidden="true" style={{ '--c': colors[line.type] } as CSSProperties}>
          <span className="fill" style={{ width: (over ? budgetWidth : actualWidth) + '%' }} />
          {over && <span className="over" style={{ left: budgetWidth + '%', width: (actualWidth - budgetWidth) + '%' }} />}
          {planned !== null && <span className="tick" style={{ left: 'min(calc(100% - 2px), ' + budgetWidth + '%)' }} />}
        </span>
        {over && <span className="note">{t('overBudget', { amount: money(actual - planned) })}</span>}
        {(line.due || line.type === 'bills' || line.notes) && (
          <span className="budget-meta">
            {line.due && <span>{t('dueOn', { date: day(line.due) })}</span>}
            {line.type === 'bills' && <span>{t(line.paid ? 'paid' : 'unpaid')}</span>}
            {line.notes && <span className="budget-notes">{line.notes}</span>}
          </span>
        )}
      </button>
      <button className="edit-record" type="button" aria-label={t('editNamedBudget', { name: category(line.label) })} onClick={onEdit}>{t('edit')}</button>
    </li>
  )
}


function CashFlow({ data, money }: { data: MonthData; money: (cents: number) => string }) {
  const { t } = useLocale()
  const planned = (type: EntryType) => data.budgets.filter((line) => line.type === type)
    .reduce((sum, line) => sum + (line.planned ?? 0), 0)

  return (
    <details className="cash-flow">
      <summary>{t('cashFlow')}</summary>
      <table className="income-table" aria-label={t('cashFlow')}>
        <thead><tr><th scope="col">{t('group')}</th><th scope="col">{t('budget')}</th><th scope="col">{t('actual')}</th></tr></thead>
        <tbody>
          {entryTypes.map((type) => (
            <tr key={type}><th scope="row">{t(type)}</th><td>{money(planned(type))}</td><td>{money(data.totals[type])}</td></tr>
          ))}
        </tbody>
        <tfoot><tr>
          <th scope="row">{t('left')}</th>
          <td>{money(planned('income') - outflows.reduce((sum, type) => sum + planned(type), 0))}</td>
          <td>{money(data.totals.income - outflows.reduce((sum, type) => sum + data.totals[type], 0))}</td>
        </tr></tfoot>
      </table>
    </details>
  )
}
