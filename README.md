# Expenses

A personal expense tracker built with TanStack Start and SQLite. Use Node.js 24 or later.

```bash
npm ci
npm run db:init
npm run dev
```

```bash
npm run build
npm run typecheck
npm start
```

SQLite defaults to `data/expenses.sqlite`. Set `EXPENSES_DB_PATH` to use a different local or service state path.

Import a workbook JSON export with `npm run db:import -- /path/to/workbook.json`. This replaces the current workbook snapshot in a single transaction. Sheet order, cell addresses, cached values, formulas, notes, formats, and merged ranges are preserved with the snapshot.
