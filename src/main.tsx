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
  // Flux « implicite » : la session arrive dans le fragment (#access_token=...)
  const frag = new URLSearchParams(window.location.hash.replace(/^#\/?/, ''))
  const hasTokens = frag.has('access_token')
  const err = params.get('error_description') ?? frag.get('error_description')
  if (!params.has('code') && !hasTokens && !err) return null
  const sb = await getSupabase()
  let ok = false
  if (sb && !err) {
    try {
      // le client lit l'adresse lui-même au démarrage (detectSessionInUrl)
      const { data } = await sb.auth.getSession()
      ok = !!data.session
      if (!ok && hasTokens) {
        const { data: d2 } = await sb.auth.setSession({ access_token: frag.get('access_token')!, refresh_token: frag.get('refresh_token') ?? '' })
        ok = !!d2.session
      }
      if (!ok && params.has('code')) {
        const { data: d3 } = await sb.auth.exchangeCodeForSession(params.get('code')!)
        ok = !!d3.session
      }
    } catch {
      ok = false
    }
  }
  window.history.replaceState(null, '', window.location.pathname + '#/')
  if (ok) return null
  return err ?? 'other_browser'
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
          : 'Ce lien ne peut pas être utilisé ici. Retournez dans Mon Laen et demandez un nouveau code, ou ouvrez Mon Laen dans ce navigateur.'}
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
  root.render(
    <StrictMode>
      <App />
    </StrictMode>,
  )
  // synchronisation après le premier affichage, pour ne pas ralentir l'ouverture
  setTimeout(() => void syncNow(), 1500)
})()
