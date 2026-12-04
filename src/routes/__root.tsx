import { useEffect } from 'react'
import type { ReactNode } from 'react'
import { HeadContent, Scripts, createRootRoute } from '@tanstack/react-router'

import { LanguageSelector, LocaleProvider, useLocale } from '../expenses/locale'
import { loadLanguage } from '../expenses/locale-functions'
import { translate } from '../expenses/translations'
import appCss from '../styles.css?url'

export const Route = createRootRoute({
  loader: () => loadLanguage(),
  headers: () => ({ 'Cache-Control': 'private, no-store' }),
  head: ({ loaderData }) => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: translate(loaderData ?? 'en', 'app') },
    ],
    links: [
      { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
      { rel: 'stylesheet', href: appCss },
    ],
  }),
  shellComponent: RootDocument,
  errorComponent: () => <Unavailable error />,
  notFoundComponent: () => <Unavailable error={false} />,
})

function RootDocument({ children }: { children: ReactNode }) {
  return <LocaleProvider initialLanguage={Route.useLoaderData() ?? 'en'}>
    <Document>{children}</Document>
  </LocaleProvider>
}

function Document({ children }: { children: ReactNode }) {
  const { language, t } = useLocale()
  const title = t('app')
  useEffect(() => { document.title = title }, [title])

  return (
    <html lang={language}>
      <head><HeadContent /></head>
      <body>
        {children}
        <Scripts />
      </body>
    </html>
  )
}

function Unavailable({ error }: { error: boolean }) {
  const { t } = useLocale()
  return <main className="login">
    <LanguageSelector className="login-language" />
    <section className="login-card">
      <h1>{t(error ? 'pageError' : 'pageMissing')}</h1>
      {error
        ? <button className="action" type="button" onClick={() => window.location.reload()}>{t('reload')}</button>
        : <a className="action" href="/">{t('goHome')}</a>}
    </section>
  </main>
}
