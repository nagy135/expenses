# Expenses

A personal expense tracker built with TanStack Start and SQLite. Use Node.js 24 or later.

```bash
npm ci
npm run db:init
umask 077
read -rs password
printf '%s\n' "$password" | node scripts/hash-password.mjs > data/dev-password
unset password
EXPENSES_PASSWORD_FILE="$PWD/data/dev-password" npm run dev
```

Enter the password when `read` waits for input. Sign in as `viktor`.

```bash
npm run build
npm run typecheck
npm start
```

SQLite defaults to `data/expenses.sqlite`. Set `EXPENSES_DB_PATH` to use a different local or service state path.

Import a workbook JSON export with `npm run db:import -- /path/to/workbook.json`. This replaces the current workbook snapshot in a single transaction. Sheet order, cell addresses, cached values, formulas, notes, formats, and merged ranges are preserved with the snapshot.
