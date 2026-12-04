import { createHash, randomUUID } from 'node:crypto'

import { openExpensesDatabase, readLegacyMonth, transaction } from './database.server'
import { canRepeat, categoryKey, dateInMonth, isEntryType, monthLabel, shiftMonth } from './model'
import type { BudgetLine, EntryType, LedgerEntry, MonthData } from './model'

type BudgetItem = {
  id: string
  type: EntryType
  label: string
  planned: number | null
  due: string | null
  paid: boolean
  notes: string
  adjustment: number | null
  configured: boolean
}

type EntryTotals = Record<EntryType, number>
type MonthSnapshot = {
  title: string
  currency: string
  currencySet?: boolean
  items: BudgetItem[]
  entries: LedgerEntry[]
  totalAdjustments: EntryTotals
  copiedBudgetIds?: string[]
  copiedRecordIds?: string[]
}

function findItem(items: BudgetItem[], type: string, label: string) {
  return items.find((item) => item.type === type && categoryKey(item.label) === categoryKey(label))
}

function actuals(entries: LedgerEntry[]) {
  const sums = new Map<string, number>()
  for (const entry of entries) {
    if (entry.itemId && entry.amountCents !== null) {
      sums.set(entry.itemId, (sums.get(entry.itemId) ?? 0) + entry.amountCents)
    }
  }
  return sums
}

function initialSnapshot(month: string, legacy = readLegacyMonth(month)): MonthSnapshot {
  const { data, setup } = legacy
  const items = data.budgets.map((line, index): BudgetItem => ({
    id: 'initial-' + index,
    type: line.type,
    label: line.label,
    planned: line.planned,
    due: line.due ?? null,
    paid: line.paid ?? false,
    notes: line.notes ?? '',
    adjustment: null,
    configured: setup.some((item) => item.type === line.type && categoryKey(item.label) === categoryKey(line.label)),
  }))
  const entries = data.entries.map((entry) => {
    const name = entry.type === 'income' && entry.category === 'Uncategorized' ? entry.description : entry.category
    return { ...entry, itemId: findItem(items, entry.type, name)?.id ?? null }
  })
  const sums = actuals(entries)
  // Preserve the saved workbook totals before applying changes made in Expenses.
  const totalAdjustments = { ...data.totals }
  for (const [index, item] of items.entries()) {
    const actual = data.budgets[index].actual
    const sum = sums.get(item.id)
    item.adjustment = actual === null && sum === undefined ? null : (actual ?? 0) - (sum ?? 0)
    totalAdjustments[item.type] -= actual ?? 0
  }
  for (const entry of entries) {
    if (!entry.itemId && isEntryType(entry.type)) totalAdjustments[entry.type] -= entry.amountCents ?? 0
  }
  return { title: '', currency: data.currency, items, entries, totalAdjustments }
}

function loadSnapshot(month: string) {
  const database = openExpensesDatabase()
  const row = database.prepare('SELECT snapshot FROM editable_months WHERE month = ?').get(month)
  return row ? JSON.parse(String(row.snapshot)) as MonthSnapshot : initialSnapshot(month)
}

function writeSnapshot(month: string, snapshot: MonthSnapshot) {
  openExpensesDatabase().prepare(`
    INSERT INTO editable_months (month, snapshot) VALUES (?, ?)
    ON CONFLICT(month) DO UPDATE SET snapshot = excluded.snapshot
  `).run(month, JSON.stringify(snapshot))
}

function derivedLines(snapshot: MonthSnapshot): BudgetLine[] {
  const sums = actuals(snapshot.entries)
  return snapshot.items.map(({ id, type, label, planned, due, paid, notes, adjustment }) => {
    const sum = sums.get(id)
    return {
      id, type, label, planned, due, paid, notes,
      actual: sum === undefined && adjustment === null ? null : (sum ?? 0) + (adjustment ?? 0),
      directEachMonth: snapshot.entries.some((entry) => entry.itemId === id && entry.direct && entry.eachMonth),
    }
  })
}

export function readMonth(month: string): MonthData {
  const database = openExpensesDatabase()
  const legacy = readLegacyMonth(month)
  const row = database.prepare('SELECT snapshot FROM editable_months WHERE month = ?').get(month)
  const snapshot = row ? JSON.parse(String(row.snapshot)) as MonthSnapshot : initialSnapshot(month, legacy)
  const budgets = derivedLines(snapshot)
  const totals = { ...snapshot.totalAdjustments }
  for (const line of budgets) totals[line.type] += line.actual ?? 0
  for (const entry of snapshot.entries) {
    if (!entry.itemId && isEntryType(entry.type)) totals[entry.type] += entry.amountCents ?? 0
  }
  const edited = database.prepare('SELECT month FROM editable_months').all() as { month: string }[]
  return {
    month, title: snapshot.title || monthLabel(month), currency: snapshot.currency,
    importedMonths: [...new Set([...legacy.data.importedMonths, ...edited.map((item) => item.month)])].sort(),
    totals, budgets, entries: snapshot.entries,
  }
}

function createItem(snapshot: MonthSnapshot, type: EntryType, label: string) {
  const item: BudgetItem = {
    id: randomUUID(), type, label, planned: null, due: null,
    paid: false, notes: '', adjustment: null, configured: false,
  }
  snapshot.items.push(item)
  return item
}

function assignItem(snapshot: MonthSnapshot, entry: LedgerEntry) {
  if (!isEntryType(entry.type)) return null
  const label = entry.type === 'income' && entry.category === 'Uncategorized' ? entry.description : entry.category
  return (findItem(snapshot.items, entry.type, label) ?? createItem(snapshot, entry.type, label)).id
}

export function saveEntry(month: string, incoming: LedgerEntry, edit: boolean, amountInput: string) {
  return transaction(() => {
    const snapshot = loadSnapshot(month)
    const index = snapshot.entries.findIndex((entry) => entry.id === incoming.id)
    const previous = snapshot.entries[index]
    if (edit && !previous) return false
    if (!edit && previous) {
      return (['date', 'type', 'category', 'description', 'notes', 'amountCents', 'eachMonth'] as const)
        .every((field) => previous[field] === incoming[field])
    }
    const preserveText = previous?.amountCents === null && previous.amountLabel === amountInput
    const sameCategory = previous && previous.type === incoming.type && categoryKey(previous.category) === categoryKey(incoming.category)
    const itemId = sameCategory ? previous.itemId ?? null : assignItem(snapshot, incoming)
    const updated = {
      ...incoming,
      itemId,
      direct: Boolean(sameCategory && previous.direct),
      ...(preserveText ? { amountCents: null, amountLabel: previous.amountLabel, eachMonth: false } : {}),
      dateLabel: incoming.date ? undefined : incoming.dateLabel || undefined,
    }
    if (previous) snapshot.entries[index] = updated
    else snapshot.entries.push(updated)
    writeSnapshot(month, snapshot)
    return true
  })
}

export function removeEntry(month: string, id: string) {
  return transaction(() => {
    const snapshot = loadSnapshot(month)
    const next = snapshot.entries.filter((entry) => entry.id !== id)
    if (next.length === snapshot.entries.length) return false
    snapshot.entries = next
    writeSnapshot(month, snapshot)
    return true
  })
}

type ItemInput = Pick<BudgetItem, 'type' | 'label' | 'planned' | 'due' | 'paid' | 'notes'> & {
  id?: string
  actual: number | null
  actualChanged: boolean
  eachMonth: boolean
}

export function saveBudgetItem(month: string, input: ItemInput) {
  return transaction(() => {
    const snapshot = loadSnapshot(month)
    let item = input.id ? snapshot.items.find((line) => line.id === input.id) : undefined
    if (input.id && !item) return 'This budget item has already been removed.'
    const duplicate = findItem(snapshot.items, input.type, input.label)
    if (duplicate && duplicate.id !== item?.id) return 'A budget item with that name already exists in this group.'
    item ??= createItem(snapshot, input.type, input.label)
    const formerLabel = item.label
    Object.assign(item, {
      type: input.type, label: input.label, planned: input.planned, due: input.due,
      paid: input.paid, notes: input.notes, configured: true,
    })
    for (const entry of snapshot.entries) {
      if (entry.itemId !== item.id) continue
      entry.type = item.type
      entry.category = item.label
      if (categoryKey(entry.description) === categoryKey(formerLabel)) entry.description = item.label
    }

    const direct = snapshot.entries.find((entry) => entry.itemId === item.id && entry.direct)
    if (input.actualChanged) {
      snapshot.entries = snapshot.entries.filter((entry) => entry.itemId !== item.id || !entry.direct)
      item.adjustment = null
      if (input.actual !== null) {
        const ledgerActual = actuals(snapshot.entries).get(item.id)
        const amountCents = input.actual - (ledgerActual ?? 0)
        if (amountCents || ledgerActual === undefined) {
          snapshot.entries.push({
            id: direct?.id ?? randomUUID(),
            date: direct?.date ?? null,
            type: item.type, category: item.label, description: item.label,
            notes: direct?.notes ?? '', amountCents, eachMonth: input.eachMonth,
            itemId: item.id, direct: true,
          })
        }
      }
    } else if (direct) {
      direct.eachMonth = input.eachMonth
    }
    writeSnapshot(month, snapshot)
    return null
  })
}

export function removeBudgetItem(month: string, id: string) {
  return transaction(() => {
    const snapshot = loadSnapshot(month)
    const item = snapshot.items.find((line) => line.id === id)
    if (!item) return false
    snapshot.items = snapshot.items.filter((line) => line.id !== id)
    for (const entry of snapshot.entries) {
      if (entry.itemId !== id) continue
      entry.itemId = null
      entry.direct = false
    }
    writeSnapshot(month, snapshot)
    return true
  })
}

export function saveMonthSettings(month: string, title: string, currency: string) {
  transaction(() => {
    const snapshot = loadSnapshot(month)
    snapshot.title = title
    snapshot.currency = currency
    snapshot.currencySet = true
    writeSnapshot(month, snapshot)
  })
}

function copyId(month: string, entry: LedgerEntry) {
  return 'copy-' + createHash('sha256').update(JSON.stringify([month, entry.id])).digest('hex')
}

function recordKey(entry: LedgerEntry) {
  return JSON.stringify([entry.type, categoryKey(entry.category), categoryKey(entry.description)])
}

function transferDate(month: string, date?: string | null) {
  return dateInMonth(month, date ? Number(date.slice(-2)) : 1)
}

export function copyPreviousMonth(month: string) {
  return transaction(() => {
    const previous = loadSnapshot(shiftMonth(month, -1))
    const target = loadSnapshot(month)
    if (!target.currencySet && !target.items.length && !target.entries.length) target.currency = previous.currency
    const copiedBudgets = new Set(target.copiedBudgetIds)
    const copiedRecords = new Set(target.copiedRecordIds)
    const initialMarkers = copiedBudgets.size + copiedRecords.size
    let budgetLines = 0
    for (const item of previous.items) {
      if (!item.configured || copiedBudgets.has(item.id)) continue
      copiedBudgets.add(item.id)
      const existing = findItem(target.items, item.type, item.label)
      if (existing?.configured) continue
      const destination = existing ?? createItem(target, item.type, item.label)
      Object.assign(destination, {
        planned: item.planned, notes: item.notes, due: item.due ? transferDate(month, item.due) : null,
        configured: true,
      })
      budgetLines++
    }

    const present = new Set(target.entries.map((entry) => entry.id))
    const ownCopies = new Set(previous.entries.map((entry) => copyId(month, entry)))
    const unmatched = new Map<string, number>()
    for (const entry of target.entries) {
      if (ownCopies.has(entry.id)) continue
      const key = recordKey(entry)
      unmatched.set(key, (unmatched.get(key) ?? 0) + 1)
    }

    let records = 0
    for (const entry of previous.entries.filter(canRepeat)) {
      if (!entry.eachMonth) continue
      const id = copyId(month, entry)
      if (copiedRecords.has(id)) continue
      copiedRecords.add(id)
      if (present.has(id)) continue
      const key = recordKey(entry)
      const matches = unmatched.get(key) ?? 0
      if (matches) {
        unmatched.set(key, matches - 1)
        continue
      }
      const copied = { ...entry, id, date: transferDate(month, entry.date), dateLabel: undefined }
      target.entries.push({ ...copied, itemId: assignItem(target, copied) })
      records++
    }
    if (budgetLines || records || copiedBudgets.size + copiedRecords.size !== initialMarkers) {
      target.copiedBudgetIds = [...copiedBudgets]
      target.copiedRecordIds = [...copiedRecords]
      writeSnapshot(month, target)
    }
    return { budgetLines, records }
  })
}
