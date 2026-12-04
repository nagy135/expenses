import { createFileRoute, useNavigate, useRouter } from '@tanstack/react-router'

import { Dashboard } from '../expenses/dashboard'
import { loadMonth } from '../expenses/functions'
import { Login } from '../expenses/login'
import { isMonth } from '../expenses/model'

export const Route = createFileRoute('/')({
  validateSearch: (search) => ({ month: isMonth(search.month) ? search.month : undefined }),
  loaderDeps: ({ search }) => ({ month: search.month }),
  loader: ({ deps }) => loadMonth({ data: deps.month }),
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  component: Home,
})

function Home() {
  const data = Route.useLoaderData()
  const navigate = useNavigate({ from: '/' })
  const router = useRouter()
  if (!data) return <Login />
  return (
    <Dashboard
      key={data.month}
      data={data}
      onMonthChange={(month) => void navigate({ search: { month } })}
      onRecordsChange={() => router.invalidate()}
    />
  )
}
