import { closeSync, mkdirSync, openSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import schema from '../../scripts/schema.sql?raw'
import { categoryKey } from './model'
import type { EntryType, LedgerEntry, MonthData } from './model'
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

export function readMonth(month: string): MonthData {
  const database = openExpensesDatabase()
  const sheets = (database.prepare('SELECT gid, name FROM sheets ORDER BY position').all() as SheetRow[])
    .map((sheet) => ({ ...sheet, month: sheetMonth(sheet.name) }))
  const sheet = sheets.find((item) => item.month === month)
  const cells = sheet
    ? database.prepare('SELECT address, record FROM cells WHERE sheet_gid = ?').all(sheet.gid) as CellRow[]
    : []
  const archive = readArchive(month, new Map(cells.map((cell) => [cell.address, JSON.parse(cell.record)])))
  const newRows = database.prepare('SELECT * FROM records WHERE month = ? ORDER BY date DESC, rowid DESC')
    .all(month) as RecordRow[]

  const entries = newRows.map((row): LedgerEntry => {
    archive.totals[row.type] += row.amount_cents
    const label = row.type === 'income' && row.category === 'Uncategorized' ? row.description : row.category
    const budget = archive.budgets.find((line) => line.type === row.type && categoryKey(line.label) === categoryKey(label))
    if (budget) budget.actual = (budget.actual ?? 0) + row.amount_cents
    else archive.budgets.push({ label, type: row.type, planned: null, actual: row.amount_cents })
    return {
      id: row.id,
      date: row.date,
      type: row.type,
      category: row.category,
      description: row.description,
      notes: row.notes,
      amountCents: row.amount_cents,
    }
  })
  const recordedMonths = database.prepare('SELECT DISTINCT month FROM records').all() as { month: string }[]
  const importedMonths = Array.from(new Set([
    ...sheets.flatMap((item) => item.month ? [item.month] : []),
    ...recordedMonths.map((item) => item.month),
  ])).sort()

  return { ...archive, entries: [...entries, ...archive.entries], month, importedMonths }
}

export function writeRecord(record: RecordRow) {
  const database = openExpensesDatabase()
  const result = database.prepare(`
    INSERT INTO records (id, month, date, type, category, description, notes, amount_cents)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO NOTHING
  `).run(record.id, record.month, record.date, record.type, record.category, record.description, record.notes, record.amount_cents)

  if (!result.changes) {
    const current = database.prepare('SELECT * FROM records WHERE id = ?').get(record.id)
    if (!current || Object.entries(record).some(([field, value]) => current[field] !== value)) {
      return false
    }
  }
  return true
}
