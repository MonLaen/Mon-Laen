import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../lib/store'
import { db, exportAll, newSpace, saveProfile, updateSettings, wipeAll } from '../lib/db'
import { hashPin, serverMode, signOut, getSupabase } from '../lib/auth'
import { markAllDirty, resetSyncState, syncNow, useSyncStatus } from '../lib/sync'
import { sendCode, verifyCode } from '../lib/auth'
import { PAYMENT_LABELS, todayISO } from '../lib/format'
import { BackHeader, Button, Card, cx, inputCls, Sheet, SpaceDot, Toggle } from '../components/ui'
import { SpaceEditor } from '../components/SpaceEditor'
import type { Space } from '../lib/types'
import { syncStatus as useSyncStatusSnapshot } from '../lib/sync'

const FREE_BUSINESSES = 2

function Row({ label, sub, to, onClick, right }: { label: string; sub?: string; to?: string; onClick?: () => void; right?: React.ReactNode }) {
  const inner = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block font-bold">{label}</span>
        {sub && <span className="block text-sm text-muted">{sub}</span>}
      </span>
      {right ?? <span className="text-muted">›</span>}
    </>
  )
  if (to)
    return (
      <Link to={to} className="flex items-center gap-3 px-4 py-3.5">
        {inner}
      </Link>
    )
  return (
    <div onClick={onClick} className={cx('flex items-center gap-3 px-4 py-3.5', onClick && 'cursor-pointer')}>
      {inner}
    </div>
  )
}

export default function Settings() {
  const { profile, settings, showToast } = useApp()
  const [pinOpen, setPinOpen] = useState(false)
  const [pin, setPin] = useState('')
  const sync = useSyncStatus()
  const [hasSession, setHasSession] = useState<boolean | null>(null)
  const [linkOpen, setLinkOpen] = useState(false)
  useEffect(() => {
    if (!serverMode) return
    getSupabase().then(async (sb) => {
      const { data } = await sb!.auth.getSession()
      setHasSession(!!data.session)
      sb!.auth.onAuthStateChange(async (ev, session) => {
        if (ev === 'SIGNED_IN' && session) {
          setHasSession(true)
          setLinkOpen(false)
          await markAllDirty()
          await syncNow()
          showToast('Sauvegarde activée')
        }
      })
    })
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const askNotif = async () => {
    if (!('Notification' in window)) return showToast('Notifications non disponibles sur ce navigateur')
    const r = await Notification.requestPermission()
    showToast(r === 'granted' ? 'Notifications activées' : 'Notifications refusées')
  }
  return (
    <div className="mx-auto min-h-full max-w-md pb-10">
      <BackHeader title="Réglages" />
      <div className="space-y-4 px-4">
        <Card className="p-4">
          <p className="text-lg font-extrabold">{profile?.name}</p>
          <p className="text-sm text-muted">{profile?.contact} · Offre {profile?.plan === 'pro' ? 'Pro' : 'gratuite'}</p>
          {!serverMode && <p className="mt-2 rounded-lg bg-warn-soft px-2 py-1 text-xs text-warn">Mode local : vos données restent sur ce téléphone. Pensez à exporter régulièrement.</p>}
          {serverMode && hasSession === false && (
            <div className="mt-2 rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn">
              Vos données ne sont pas encore sauvegardées en ligne.
              <Button className="mt-2 h-10 w-full text-sm" onClick={() => setLinkOpen(true)}>Activer la sauvegarde</Button>
            </div>
          )}
          {serverMode && hasSession && (
            <div className="mt-2 flex items-center justify-between gap-2 rounded-lg bg-brand-soft px-3 py-2 text-xs text-brand">
              <span>
                {sync.syncing ? 'Sauvegarde en cours…' : sync.error ? `Sauvegarde en échec : ${sync.error}` : sync.pending ? `${sync.pending} modification(s) en attente d’envoi` : `Sauvegardé${sync.lastSync ? ' le ' + new Date(sync.lastSync).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : ''}`}
              </span>
              <button className="font-bold underline" onClick={() => syncNow()}>Synchroniser</button>
            </div>
          )}
        </Card>
        <Card className="divide-y divide-line">
          <Row label="Mes espaces" sub="Entreprises, surnoms, moyens de paiement" to="/reglages/espaces" />
          <Row label="Rappels de paiement" sub="Loyer, salaires, factures…" to="/rappels" />
          <Row label="Mes données" sub="Accords, consultations, export, suppression" to="/reglages/donnees" />
        </Card>
        <Card className="divide-y divide-line">
          <Row label="Bilan du soir" sub={`Chaque jour à ${settings.eveningHour}`} right={<Toggle on={settings.dailyReminder} onChange={(v) => updateSettings({ dailyReminder: v })} />} />
          <Row label="Heure du bilan" right={<input type="time" value={settings.eveningHour} onChange={(e) => updateSettings({ eveningHour: e.target.value })} className="rounded-lg border border-line px-2 py-1" />} />
          <Row label="Alertes" sub="Espace dans le rouge, dépense inhabituelle" right={<Toggle on={settings.alerts} onChange={(v) => updateSettings({ alerts: v })} />} />
          <Row label="Autoriser les notifications" sub="Pour recevoir le bilan même app fermée" onClick={askNotif} />
          <Row label="Espace par défaut" sub="Utilisé quand la phrase ne précise pas l’espace" right={<Toggle on={settings.useDefaultSpace} onChange={(v) => updateSettings({ useDefaultSpace: v })} />} />
        </Card>
        <Card className="divide-y divide-line">
          <Row label="Code PIN à l’ouverture" sub={settings.pinHash ? 'Activé' : 'Désactivé'} onClick={() => (settings.pinHash ? updateSettings({ pinHash: undefined }).then(() => showToast('Code PIN désactivé')) : setPinOpen(true))} right={<Toggle on={!!settings.pinHash} onChange={() => {}} />} />
          <Row label="Masquer les montants" right={<Toggle on={settings.hideAmounts} onChange={(v) => updateSettings({ hideAmounts: v })} />} />
        </Card>
        {serverMode && hasSession && (
          <Button
            variant="secondary"
            className="w-full"
            onClick={async () => {
              await syncNow()
              if (useSyncStatusSnapshot().pending > 0 && !window.confirm('Des modifications ne sont pas encore sauvegardées. Se déconnecter quand même ?')) return
              await signOut()
              await resetSyncState()
              await wipeAll()
              window.location.reload()
            }}
          >
            Se déconnecter
          </Button>
        )}
        <p className="text-center text-xs text-muted">Mon Laen · version 1.1 (pilote)</p>
      </div>
      <Sheet open={pinOpen} onClose={() => setPinOpen(false)} title="Choisir un code PIN">
        <input autoFocus inputMode="numeric" type="password" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))} className={cx(inputCls, 'text-center text-2xl tracking-[0.6em]')} placeholder="••••" />
        <Button
          className="mt-3 w-full"
          disabled={pin.length !== 4}
          onClick={async () => {
            await updateSettings({ pinHash: await hashPin(pin) })
            setPin('')
            setPinOpen(false)
            showToast('Code PIN activé')
          }}
        >
          Activer
        </Button>
      </Sheet>
      {linkOpen && <LinkAccount onClose={() => setLinkOpen(false)} defaultEmail={profile?.contactType === 'email' ? profile.contact : ''} />}
    </div>
  )
}

export function MyData() {
  const { profile, showToast } = useApp()
  const nav = useNavigate()
  const localLog = useLiveQuery(() => db.accessLog.orderBy('at').reverse().toArray(), [], [])
  const [remoteLog, setRemoteLog] = useState<{ id?: number; member: string; at: string; reason: string }[]>([])
  useEffect(() => {
    if (!serverMode) return
    getSupabase().then(async (sb) => {
      const { data } = (await sb?.from('access_log').select('id,member,reason,at').order('at', { ascending: false })) ?? { data: null }
      if (data) setRemoteLog(data.map((d) => ({ ...d, reason: d.reason ?? '' })))
    })
  }, [])
  const log = serverMode ? remoteLog : localLog
  const [confirm, setConfirm] = useState(false)
  const [typed, setTyped] = useState('')
  if (!profile) return null
  return (
    <div className="mx-auto min-h-full max-w-md pb-10">
      <BackHeader title="Mes données" />
      <div className="space-y-4 px-4">
        <Card className="flex items-start gap-3 p-4">
          <div className="flex-1">
            <p className="font-extrabold">Aider à améliorer Mon Laen</p>
            <p className="text-[15px] text-muted">Mes opérations, sans mon nom ni mon numéro, servent aux études et à l’IA.</p>
            <p className="mt-1 text-sm font-bold">{profile.consentImprove ? 'Activé' : 'Désactivé'}</p>
          </div>
          <Toggle on={profile.consentImprove} onChange={(v) => saveProfile({ ...profile, consentImprove: v, consentImproveAt: new Date().toISOString() })} />
        </Card>
        <Card className="p-4">
          <p className="font-extrabold">Qui a consulté mon historique</p>
          {log.length === 0 ? (
            <p className="mt-1 text-[15px] text-muted">Personne n’a consulté votre historique. Personne ne peut modifier vos opérations.</p>
          ) : (
            <ul className="mt-2 space-y-2">
              {log.map((l) => (
                <li key={l.id} className="flex gap-3">
                  <span className="grid size-9 place-items-center rounded-full bg-brand-soft font-bold text-brand">{l.member[0]}</span>
                  <span>
                    <b>{l.member}</b>
                    <span className="block text-sm text-muted">
                      {new Date(l.at).toLocaleString('fr-FR', { dateStyle: 'medium', timeStyle: 'short' })} · {l.reason}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="divide-y divide-line">
          <Row
            label="Exporter mes données"
            sub="Toutes vos opérations, au format JSON"
            onClick={async () => {
              const data = await exportAll()
              const { downloadBlob } = await import('../lib/export')
              downloadBlob(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }), `MonLaen_export_${todayISO()}.json`)
              showToast('Export téléchargé')
            }}
          />
          <Row label="Politique de confidentialité" sub="Texte à faire valider par un juriste avant le lancement" />
        </Card>
        <Button variant="danger" className="w-full" onClick={() => setConfirm(true)}>
          Supprimer mon compte et mes données
        </Button>
      </div>
      <Sheet open={confirm} onClose={() => setConfirm(false)} title="Supprimer le compte ?">
        <p className="text-[15px]">Toutes vos opérations seront effacées. Exportez-les d’abord si vous voulez les garder.</p>
        <p className="mt-3 text-sm font-bold">Tapez SUPPRIMER pour confirmer</p>
        <input value={typed} onChange={(e) => setTyped(e.target.value)} className={cx(inputCls, 'mt-1')} />
        <Button
          variant="danger"
          className="mt-3 w-full"
          disabled={typed.trim().toUpperCase() !== 'SUPPRIMER'}
          onClick={async () => {
            const sb = await getSupabase()
            if (sb) {
              await sb.from('data_requests').insert({ type: 'suppression' })
              await sb.from('records').delete().neq('kind', '__none__')
            }
            await signOut()
            await resetSyncState()
            await wipeAll()
            nav('/')
            window.location.reload()
          }}
        >
          Supprimer définitivement
        </Button>
      </Sheet>
    </div>
  )
}

export function SpacesSettings() {
  const { allSpaces, ops, showToast } = useApp()
  const [editing, setEditing] = useState<Space | 'new' | null>(null)
  const active = allSpaces.filter((s) => !s.archived)
  const businesses = active.filter((s) => s.type === 'business').length
  const save = async (p: Partial<Space>) => {
    if (editing === 'new') await db.spaces.add(newSpace({ type: 'business', name: p.name!, ...p }, allSpaces.length))
    else if (editing) await db.spaces.update(editing.id, { ...p, updatedAt: new Date().toISOString() })
    setEditing(null)
    showToast('Espace enregistré')
  }
  return (
    <div className="mx-auto min-h-full max-w-md pb-10">
      <BackHeader title="Mes espaces" />
      <div className="space-y-3 px-4">
        {allSpaces.map((s) => (
          <Card key={s.id} className={cx('p-4', s.archived && 'opacity-60')}>
            <div className="flex items-start gap-3" onClick={() => setEditing(s)}>
              <span className="grid size-11 shrink-0 place-items-center rounded-xl text-xl" style={{ background: s.color + '22' }}>
                {s.icon}
              </span>
              <span className="min-w-0 flex-1 cursor-pointer">
                <span className="flex items-center gap-2 font-extrabold">
                  <SpaceDot space={s} /> {s.name} {s.archived && <span className="text-xs font-bold text-muted">(archivé)</span>}
                </span>
                {s.description && <span className="block text-sm text-muted">{s.description}</span>}
                {s.nicknames.length > 0 && <span className="block text-sm text-muted">Surnoms : {s.nicknames.join(', ')}</span>}
                <span className="block text-sm text-muted">{s.paymentMethods.map((p) => PAYMENT_LABELS[p.type]).join(' · ')}</span>
              </span>
            </div>
            {s.type === 'business' && (
              <div className="mt-3 flex justify-end">
                <button
                  className="text-sm font-bold text-muted underline"
                  onClick={async () => {
                    if (!s.archived && ops.some((o) => o.spaceId === s.id) && !window.confirm('Pensez à exporter le relevé de cet espace (Rapports) avant de l’archiver. Archiver maintenant ?')) return
                    await db.spaces.update(s.id, { archived: !s.archived })
                  }}
                >
                  {s.archived ? 'Réactiver' : 'Archiver'}
                </button>
              </div>
            )}
          </Card>
        ))}
        <Button variant="secondary" className="w-full border-dashed" disabled={businesses >= FREE_BUSINESSES} onClick={() => setEditing('new')}>
          + Ajouter une entreprise
        </Button>
        <p className="text-center text-sm text-muted">Offre gratuite : Perso + {FREE_BUSINESSES} entreprises. Un espace s’archive, il ne se supprime pas.</p>
      </div>
      {editing && <SpaceEditor open title={editing === 'new' ? 'Nouvelle entreprise' : 'Modifier l’espace'} initial={editing === 'new' ? { type: 'business' } : editing} onClose={() => setEditing(null)} onSave={save} />}
    </div>
  )
}

export function Lock({ onUnlock }: { onUnlock: () => void }) {
  const { settings } = useApp()
  const [pin, setPin] = useState('')
  const [err, setErr] = useState(false)
  const press = async (d: string) => {
    const next = (pin + d).slice(0, 4)
    setPin(next)
    setErr(false)
    if (next.length === 4) {
      if ((await hashPin(next)) === settings.pinHash) onUnlock()
      else {
        setErr(true)
        setTimeout(() => setPin(''), 400)
      }
    }
  }
  return (
    <div className="mx-auto flex h-full max-w-md flex-col items-center justify-center bg-[#111814] px-8 text-white">
      <p className="text-3xl font-extrabold">
        <span className="text-[#2ecc71]">mon</span> laen
      </p>
      <p className="mt-6 opacity-80">Entrez votre code PIN</p>
      <div className="mt-4 flex gap-3">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={cx('size-4 rounded-full border-2', err ? 'border-out bg-out' : pin.length > i ? 'border-white bg-white' : 'border-white/50')} />
        ))}
      </div>
      <div className="mt-8 grid grid-cols-3 gap-4">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k) =>
          k === '' ? (
            <span key="x" />
          ) : (
            <button key={k} onClick={() => (k === '⌫' ? setPin(pin.slice(0, -1)) : press(k))} className="grid size-18 place-items-center rounded-full bg-white/10 text-2xl font-bold active:bg-white/25">
              {k}
            </button>
          ),
        )}
      </div>
    </div>
  )
}

function LinkAccount({ onClose, defaultEmail }: { onClose: () => void; defaultEmail: string }) {
  const [email, setEmail] = useState(defaultEmail)
  const [sent, setSent] = useState(false)
  const [code, setCode] = useState('')
  const [err, setErr] = useState('')
  return (
    <Sheet open onClose={onClose} title="Activer la sauvegarde">
      {!sent ? (
        <>
          <p className="text-[15px] text-muted">Vos opérations seront sauvegardées en ligne et retrouvées sur un nouveau téléphone.</p>
          <input value={email} onChange={(e) => setEmail(e.target.value)} inputMode="email" placeholder="vous@exemple.com" className={cx(inputCls, 'mt-3')} />
          {err && <p className="mt-2 text-sm text-out">{err}</p>}
          <Button className="mt-3 w-full" disabled={!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email.trim())} onClick={async () => {
            const r = await sendCode(email.trim(), 'email')
            if (r.error) return setErr(r.error)
            setErr('')
            setSent(true)
          }}>Recevoir le lien</Button>
        </>
      ) : (
        <>
          <p className="text-[15px]">Ouvrez l’e-mail envoyé à {email} et touchez le lien, ou tapez le code s’il y en a un.</p>
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" placeholder="Code" className={cx(inputCls, 'mt-3 text-center tracking-[0.4em]')} />
          {err && <p className="mt-2 text-sm text-out">{err}</p>}
          <Button className="mt-3 w-full" disabled={code.length < 6} onClick={async () => {
            const r = await verifyCode(email.trim(), 'email', code)
            if (!r.ok) setErr(r.error ?? 'Code incorrect.')
          }}>Valider le code</Button>
        </>
      )}
    </Sheet>
  )
}
