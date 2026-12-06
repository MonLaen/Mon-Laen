import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { installSyncHooks, syncNow } from './lib/sync'
import { getSupabase } from './lib/auth'

const root = createRoot(document.getElementById('root')!)

/**
 * Retour depuis le lien reçu par e-mail (?code=...).
 * Le lien ne fonctionne que dans le navigateur où la connexion a été demandée.
 * S'il s'ouvre ailleurs (navigateur de Gmail, autre navigateur, app installée),
 * on explique quoi faire au lieu d'afficher une page vide.
 */
async function linkLandingFailed(): Promise<string | null> {
  const params = new URLSearchParams(window.location.search)
  if (!params.has('code') && !params.has('error') && !params.has('error_description')) return null
  const sb = await getSupabase()
  let ok = false
  if (sb && params.has('code')) {
    try {
      const { data } = await sb.auth.getSession()
      ok = !!data.session
      if (!ok) {
        const { data: d2 } = await sb.auth.exchangeCodeForSession(params.get('code')!)
        ok = !!d2.session
      }
    } catch {
      ok = false
    }
  }
  window.history.replaceState(null, '', window.location.pathname + window.location.hash)
  if (ok) return null
  return params.get('error_description') ?? 'other_browser'
}

function LinkHelp({ reason }: { reason: string }) {
  const expired = /expired|invalid/i.test(reason)
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-6 text-center">
      <div className="text-5xl">✉️</div>
      <h1 className="text-2xl font-extrabold">{expired ? 'Ce lien a expiré' : 'Votre e-mail est bien confirmé'}</h1>
      <p className="text-muted">
        {expired
          ? 'Demandez un nouveau code depuis l’application Mon Laen.'
          : 'Ce lien s’est ouvert dans un autre navigateur que celui de l’application. Retournez dans Mon Laen et tapez le code à 6 chiffres reçu dans le même e-mail.'}
      </p>
      <a href="/" className="mt-2 rounded-2xl bg-brand px-5 py-3 font-bold text-white">Ouvrir Mon Laen ici</a>
    </div>
  )
}

void (async () => {
  const failed = await linkLandingFailed()
  if (failed) {
    root.render(<LinkHelp reason={failed} />)
    return
  }
  installSyncHooks()
  void syncNow()
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
})()
