import { useState } from 'react'
import type { FormEvent } from 'react'

import { signIn } from './login-functions'
import { LanguageSelector, useLocale } from './locale'
import type { MessageKey } from './translations'

export function Login() {
  const { t } = useLocale()
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<MessageKey | null>(null)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const form = new FormData(event.currentTarget)
    setPending(true)
    setError(null)
    try {
      const result = await signIn({
        data: {
          username: String(form.get('username') ?? ''),
          password: String(form.get('password') ?? ''),
          remember: form.has('remember'),
        },
      })
      if (!result.error) {
        window.location.reload()
        return
      }
      setError(result.error)
    } catch {
      setError('signInFailed')
    }
    setPending(false)
  }

  return (
    <main className="login">
      <LanguageSelector className="login-language" />
      <section className="login-card" aria-labelledby="login-title">
        <span className="brand-mark" aria-hidden="true">
          <i /><i /><i /><i />
        </span>
        <h1 id="login-title">{t('signInTitle')}</h1>
        <form method="post" noValidate onSubmit={submit}>
          <label>{t('username')}<input name="username" autoComplete="username" autoCapitalize="off"
            defaultValue="viktor" maxLength={128} required /></label>
          <label>{t('password')}<input name="password" type="password" autoComplete="current-password"
            maxLength={1024} required /></label>
          <label className="remember"><input name="remember" type="checkbox" defaultChecked /> {t('remember')}</label>
          {error && <p className="form-error" role="alert">{t(error)}</p>}
          <button type="submit" className="action primary" disabled={pending}>
            {t(pending ? 'signingIn' : 'signIn')}
          </button>
        </form>
      </section>
    </main>
  )
}
