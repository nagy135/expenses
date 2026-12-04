import { createHash } from 'node:crypto'
import { closeSync, mkdirSync, openSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import schema from '../../scripts/schema.sql?raw'
import { canRepeat, categoryKey, dateInMonth, shiftMonth } from './model'
import type { BudgetLine, EntryType, LedgerEntry, MonthData } from './model'
import { readArchive, sheetMonth } from './workbook.server'

let connection: DatabaseSync | undefined

export function openExpensesDatabase() {
  if (connection) return connection
  const path = resolve(process.env.EXPENSES_DB_PATH || 'data/expenses.sqlite')
  mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
  closeSync(openSync(path, 'a', 0o600))
  const database = new DatabaseSync(path)
  try {
    database.exec(schema)
    connection = database
    return database
  } catch (error) {
    database.close()
    throw error
  }
}

type SheetRow = { gid: number; name: string }
type CellRow = { address: string; record: string }
type RecordRow = {
  id: string
  month: string
  date: string
  type: EntryType
  category: string
  description: string
  notes: string
  amount_cents: number
}
type SavedBudget = Pick<BudgetLine, 'label' | 'type' | 'planned'>
type RecordInput = RecordRow & { eachMonth: boolean }

function monthState(month: string): { setup: BudgetLine[]; data: MonthData } {
  const database = openExpensesDatabase()
  const sheets = (database.prepare('SELECT gid, name FROM sheets ORDER BY position').all() as SheetRow[])
    .map((sheet) => ({ ...sheet, month: sheetMonth(sheet.name) }))
  const sheet = sheets.find((item) => item.month === month)
  const cells = sheet
    ? database.prepare('SELECT address, record FROM cells WHERE sheet_gid = ?').all(sheet.gid) as CellRow[]
    : []
  const archive = readArchive(month, new Map(cells.map((cell) => [cell.address, JSON.parse(cell.record)])))
  const savedBudget = database.prepare('SELECT label, type, planned FROM month_budget_lines WHERE month = ? ORDER BY rowid')
    .all(month) as SavedBudget[]
  const setup = [...archive.budgets]
  for (const line of savedBudget) {
    if (!setup.some((existing) => budgetKey(existing) === budgetKey(line))) setup.push({ ...line, actual: null })
  }
  const budgets = setup.map((line) => ({ ...line }))
  const overrides = database.prepare('SELECT record_id, each_month FROM record_recurrence WHERE month = ?').all(month) as { record_id: string; each_month: number }[]
  const recurrence = new Map(overrides.map((row) => [row.record_id, Boolean(row.each_month)]))
  const newRows = database.prepare('SELECT * FROM records WHERE month = ? ORDER BY date DESC, rowid DESC')
    .all(month) as RecordRow[]

  const entries = newRows.map((row): LedgerEntry => {
    archive.totals[row.type] += row.amount_cents
    const label = row.type === 'income' && row.category === 'Uncategorized' ? row.description : row.category
    const budget = budgets.find((line) => line.type === row.type && categoryKey(line.label) === categoryKey(label))
    if (budget) budget.actual = (budget.actual ?? 0) + row.amount_cents
    else budgets.push({ label, type: row.type, planned: null, actual: row.amount_cents })
    return {
      id: row.id,
      date: row.date,
      type: row.type,
      category: row.category,
      description: row.description,
      notes: row.notes,
      amountCents: row.amount_cents,
      eachMonth: recurrence.get(row.id) ?? false,
    }
  })
  const recordedMonths = database.prepare('SELECT DISTINCT month FROM records').all() as { month: string }[]
  const budgetMonths = database.prepare('SELECT DISTINCT month FROM month_budget_lines').all() as { month: string }[]
  const importedMonths = Array.from(new Set([
    ...sheets.flatMap((item) => item.month ? [item.month] : []),
    ...recordedMonths.map((item) => item.month),
    ...budgetMonths.map((item) => item.month),
  ])).sort()

  return {
    setup,
    data: {
      totals: archive.totals,
      budgets,
      entries: [...entries, ...archive.entries.map((entry) => ({
        ...entry,
        eachMonth: canRepeat(entry) && (recurrence.get(entry.id) ?? entry.eachMonth),
      }))],
      month,
      importedMonths,
    },
  }
}

export function readMonth(month: string): MonthData {
  return monthState(month).data
}

function budgetKey(line: SavedBudget) {
  return JSON.stringify([line.type, categoryKey(line.label)])
}

function transaction<T>(work: (database: DatabaseSync) => T) {
  const database = openExpensesDatabase()
  database.exec('BEGIN IMMEDIATE')
  try {
    const result = work(database)
    database.exec('COMMIT')
    return result
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }
}

function saveRecurrence(database: DatabaseSync, month: string, id: string, eachMonth: boolean) {
  database.prepare(`
    INSERT INTO record_recurrence VALUES (?, ?, ?)
    ON CONFLICT(month, record_id) DO UPDATE SET each_month = excluded.each_month
  `).run(month, id, Number(eachMonth))
}

function insertRecord(database: DatabaseSync, record: RecordRow) {
  const result = database.prepare(`
    INSERT INTO records (id, month, date, type, category, description, notes, amount_cents)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `).run(record.id, record.month, record.date, record.type, record.category, record.description, record.notes, record.amount_cents)
  return Boolean(result.changes)
}

export function writeRecord({ eachMonth, ...record }: RecordInput, edit: boolean) {
  return transaction((database) => {
    if (edit) {
      const result = database.prepare(`
        UPDATE records SET date = ?, type = ?, category = ?, description = ?, notes = ?, amount_cents = ?
        WHERE month = ? AND id = ?
      `).run(record.date, record.type, record.category, record.description, record.notes, record.amount_cents, record.month, record.id)
      if (!result.changes) return false
    } else if (!insertRecord(database, record)) {
      const current = database.prepare('SELECT * FROM records WHERE id = ?').get(record.id)
      const existing = database.prepare('SELECT each_month FROM record_recurrence WHERE month = ? AND record_id = ?')
        .get(record.month, record.id)
      return Boolean(current && Object.entries(record).every(([field, value]) => current[field] === value)
        && Boolean(existing?.each_month) === eachMonth)
    }
    saveRecurrence(database, record.month, record.id, eachMonth)
    return true
  })
}

export function setImportedRecurrence(month: string, id: string, eachMonth: boolean) {
  return transaction((database) => {
    const entry = readMonth(month).entries.find((item) => item.id === id)
    if (!entry || !canRepeat(entry)) return false
    saveRecurrence(database, month, id, eachMonth)
    return true
  })
}

function copyId(month: string, entry: LedgerEntry) {
  return 'copy-' + createHash('sha256').update(JSON.stringify([month, entry.id])).digest('hex')
}

function recordKey(entry: LedgerEntry) {
  return JSON.stringify([entry.type, categoryKey(entry.category), categoryKey(entry.description)])
}

export function copyPreviousMonth(month: string) {
  return transaction((database) => {
    const previous = monthState(shiftMonth(month, -1))
    const target = monthState(month)
    const categories = new Set(target.setup.map(budgetKey))
    let budgetLines = 0
    const insertBudget = database.prepare('INSERT INTO month_budget_lines VALUES (?, ?, ?, ?, ?)')
    for (const line of previous.setup) {
      const key = budgetKey(line)
      if (categories.has(key)) continue
      insertBudget.run(month, line.type, line.label, categoryKey(line.label), line.planned)
      categories.add(key)
      budgetLines++
    }

    const inheritedIds = new Set(target.data.entries.map((entry) => entry.id))
    const repeat = previous.data.entries.filter(canRepeat).filter((entry) => entry.eachMonth)
    const currentCopyIds = new Set(previous.data.entries.map((entry) => copyId(month, entry)))
    const unmatched = new Map<string, number>()
    for (const entry of target.data.entries) {
      if (currentCopyIds.has(entry.id)) continue
      const key = recordKey(entry)
      unmatched.set(key, (unmatched.get(key) ?? 0) + 1)
    }

    let records = 0
    for (const entry of repeat) {
      const id = copyId(month, entry)
      if (inheritedIds.has(id)) continue
      const key = recordKey(entry)
      const matches = unmatched.get(key) ?? 0
      if (matches) {
        unmatched.set(key, matches - 1)
        continue
      }
      if (insertRecord(database, {
        id, month, date: dateInMonth(month, entry.date ? Number(entry.date.slice(-2)) : 1), type: entry.type,
        category: entry.category, description: entry.description, notes: entry.notes,
        amount_cents: entry.amountCents,
      })) {
        saveRecurrence(database, month, id, true)
        records++
      }
    }
    return { budgetLines, records }
  })
}
