import { closeSync, mkdirSync, openSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

const [, , command, sourcePath] = process.argv
if (command !== undefined && (command !== '--import' || !sourcePath || process.argv.length !== 4)) {
  throw new Error('Usage: npm run db:init or npm run db:import -- /path/to/workbook.json')
}

const workbook = sourcePath && JSON.parse(readFileSync(sourcePath, 'utf8'))
if (sourcePath && (
  typeof workbook?.name !== 'string'
  || typeof workbook.source !== 'string'
  || !Array.isArray(workbook.sheets)
  || workbook.sheets.length === 0
)) {
  throw new Error('Expected a workbook export with a name, source, and at least one sheet')
}

const path = resolve(process.env.EXPENSES_DB_PATH || 'data/expenses.sqlite')
mkdirSync(dirname(path), { recursive: true, mode: 0o700 })
closeSync(openSync(path, 'a', 0o600))

const database = new DatabaseSync(path)
try {
  database.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    PRAGMA foreign_keys = ON;
    CREATE TABLE IF NOT EXISTS workbooks (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      name TEXT NOT NULL,
      source TEXT NOT NULL
    ) STRICT;
    CREATE TABLE IF NOT EXISTS sheets (
      gid INTEGER PRIMARY KEY,
      workbook_id INTEGER NOT NULL REFERENCES workbooks(id) ON DELETE CASCADE,
      position INTEGER NOT NULL UNIQUE,
      name TEXT NOT NULL UNIQUE,
      merged_ranges TEXT NOT NULL CHECK (json_valid(merged_ranges))
    ) STRICT;
    CREATE TABLE IF NOT EXISTS cells (
      sheet_gid INTEGER NOT NULL REFERENCES sheets(gid) ON DELETE CASCADE,
      address TEXT NOT NULL,
      record TEXT NOT NULL CHECK (json_valid(record)),
      PRIMARY KEY (sheet_gid, address)
    ) STRICT;
  `)

  if (workbook) importWorkbook(workbook)
  else console.log('SQLite database initialized.')
} finally {
  database.close()
}

function importWorkbook(workbook) {
  const insertWorkbook = database.prepare('INSERT INTO workbooks VALUES (1, ?, ?)')
  const insertSheet = database.prepare('INSERT INTO sheets VALUES (?, 1, ?, ?, ?)')
  const insertCell = database.prepare('INSERT INTO cells VALUES (?, ?, ?)')
  let cellCount = 0

  database.exec('BEGIN IMMEDIATE')
  try {
    database.exec('DELETE FROM workbooks WHERE id = 1')
    insertWorkbook.run(workbook.name, workbook.source)

    for (const [position, sheet] of workbook.sheets.entries()) {
      if (!Number.isSafeInteger(sheet?.gid) || typeof sheet.name !== 'string'
        || !Array.isArray(sheet.mergedRanges) || !sheet.cells
        || typeof sheet.cells !== 'object' || Array.isArray(sheet.cells)) {
        throw new Error(`Invalid sheet at position ${position + 1}`)
      }

      insertSheet.run(sheet.gid, position, sheet.name, JSON.stringify(sheet.mergedRanges))
      for (const [address, record] of Object.entries(sheet.cells)) {
        if (!/^[A-Z]+[1-9][0-9]*$/.test(address) || !record || !Object.hasOwn(record, 'value')) {
          throw new Error(`Invalid cell in sheet ${position + 1} at ${address}`)
        }
        insertCell.run(sheet.gid, address, JSON.stringify(record))
        cellCount++
      }
    }

    database.exec('COMMIT')
  } catch (error) {
    database.exec('ROLLBACK')
    throw error
  }

  console.log(`Imported ${workbook.sheets.length} sheets and ${cellCount} cells.`)
}
