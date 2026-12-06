import { StrictMode, useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import '../index.css'
import AdminApp, { setLiveData } from './AdminApp'
import * as server from './server'
import { getSupabase } from '../lib/auth'

const box = 'grid min-h-full place-items-center bg-[#111814] p-4'
const input = 'h-11 w-full rounded-xl border border-line bg-white px-3 outline-none focus:border-brand'
const btn = 'mt-4 h-11 w-full rounded-xl bg-brand font-bold text-white disabled:opacity-50'

/** Connexion réelle : e-mail de l'équipe + code reçu, puis chargement des vraies données */
function LiveGate() {
  const [state, setState] = useState<'checking' | 'email' | 'code' | 'loading' | 'ready'>('checking')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  const [busy, setBusy] = useState(false)

  const load = async () => {
    setState('loading')
    try {
      setLiveData(await server.loadData())
      setState('ready')
    } catch (e) {
      const forbidden = (e as Error).message === 'forbidden'
      if (forbidden) await server.signOutAdmin()
      setErr(forbidden ? 'Cette adresse n’a pas accès à l’administration.' : 'Chargement impossible : ' + (e as Error).message)
      setState('email')
    }
  }

  useEffect(() => {
    void server.hasSession().then((ok) => (ok ? load() : setState('email')))
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (state === 'ready') return <AdminApp onSignOut={() => { setCode(''); setState('email') }} />
  if (state === 'checking' || state === 'loading')
    return <div className={box}><p className="font-bold text-white">{state === 'loading' ? 'Chargement des données…' : '…'}</p></div>

  const send = async () => {
    setBusy(true)
    setErr('')
    const sb = await getSupabase()
    const { error } = (await sb?.auth.signInWithOtp({ email: email.trim().toLowerCase(), options: { shouldCreateUser: false } })) ?? { error: null }
    setBusy(false)
    if (error) setErr(/not found|signups/i.test(error.message) ? 'Adresse inconnue.' : error.message)
    else setState('code')
  }
  const verify = async () => {
    setBusy(true)
    setErr('')
    const sb = await getSupabase()
    const { error } = (await sb?.auth.verifyOtp({ email: email.trim().toLowerCase(), token: code, type: 'email' })) ?? { error: null }
    setBusy(false)
    if (error) setErr('Code incorrect ou expiré.')
    else void load()
  }

  return (
    <div className={box}>
      <div className="w-full max-w-sm rounded-3xl bg-white p-6">
        <p className="text-2xl font-extrabold">
          <span className="text-brand">mon</span> laen <span className="text-base font-bold text-muted">· administration</span>
        </p>
        {state === 'email' ? (
          <>
            <label className="mt-6 block text-sm font-bold">E-mail de l’équipe</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} type="email" autoComplete="email" className={input + ' mt-1'} placeholder="vous@exemple.com" />
            {err && <p className="mt-2 text-sm text-out">{err}</p>}
            <button className={btn} disabled={busy || !/@/.test(email)} onClick={send}>Recevoir un code</button>
          </>
        ) : (
          <>
            <p className="mt-6 text-sm">Code envoyé à <b>{email}</b>. Regardez aussi dans les spams.</p>
            <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" autoComplete="one-time-code" className={input + ' mt-3 text-center text-xl tracking-[0.4em]'} placeholder="••••••" />
            {err && <p className="mt-2 text-sm text-out">{err}</p>}
            <button className={btn} disabled={busy || code.length < 6} onClick={verify}>Se connecter</button>
            <button className="mt-3 w-full text-sm text-muted underline" onClick={() => { setState('email'); setCode('') }}>Changer d’adresse</button>
          </>
        )}
      </div>
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<StrictMode>{server.live ? <LiveGate /> : <AdminApp />}</StrictMode>)
