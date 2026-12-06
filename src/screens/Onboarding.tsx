import { useEffect, useState } from 'react'
import { db, newSpace, saveProfile, updateSettings } from '../lib/db'
import { sendCode, verifyCode, serverMode, smsEnabled, getSupabase } from '../lib/auth'
import { hasRemoteProfile, syncNow } from '../lib/sync'
import { PAYMENT_LABELS } from '../lib/format'
import type { Space } from '../lib/types'
import { BackHeader, Button, Card, cx, inputCls, Logo } from '../components/ui'
import { IPlus, IShield } from '../components/icons'
import { SpaceEditor } from '../components/SpaceEditor'

const FREE_BUSINESSES = 2

export default function Onboarding() {
  const [step, setStep] = useState<'login' | 'code' | 'spaces' | 'data'>('login')
  const [type, setType] = useState<'phone' | 'email'>(smsEnabled ? 'phone' : 'email')
  const [restoring, setRestoring] = useState(false)
  const [contact, setContact] = useState('')
  const [name, setName] = useState('')
  const [code, setCode] = useState('')
  const [demo, setDemo] = useState<string | undefined>()
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [spaces, setSpaces] = useState<Space[]>(() => [newSpace({ type: 'perso', name: 'Perso', description: 'Mon argent personnel', icon: '👤', color: '#1f7a52' }, 0)])
  const [editing, setEditing] = useState<number | 'new' | null>(null)
  const [improve, setImprove] = useState(false)

  const fullContact = type === 'phone' ? '+225' + contact.replace(/\D/g, '') : contact.trim()
  const contactOk = type === 'phone' ? contact.replace(/\D/g, '').length >= 8 : /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(contact.trim())

  // Après connexion (code ou lien reçu par e-mail) : nouvel appareil -> on récupère les données
  const afterLogin = async (email?: string) => {
    if (email) {
      setType('email')
      setContact(email)
    }
    if (serverMode && (await hasRemoteProfile())) {
      setRestoring(true)
      await syncNow()
      return
    }
    setStep('spaces')
  }
  useEffect(() => {
    if (!serverMode) return
    let unsub: (() => void) | undefined
    getSupabase().then(async (sb) => {
      if (!sb) return
      const { data } = await sb.auth.getSession()
      if (data.session) afterLogin(data.session.user.email ?? undefined)
      const sub = sb.auth.onAuthStateChange((ev, session) => {
        if (ev === 'SIGNED_IN' && session) afterLogin(session.user.email ?? undefined)
      })
      unsub = () => sub.data.subscription.unsubscribe()
    })
    return () => unsub?.()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const askCode = async () => {
    setBusy(true)
    setError(null)
    const r = await sendCode(fullContact, type)
    setBusy(false)
    if (r.error) return setError(r.error)
    setDemo(r.demoCode)
    setStep('code')
  }
  const checkCode = async () => {
    setBusy(true)
    const r = await verifyCode(fullContact, type, code)
    setBusy(false)
    if (!r.ok) return setError(r.error ?? 'Code incorrect.')
    setError(null)
    await afterLogin()
  }
  const finish = async () => {
    const now = new Date().toISOString()
    await db.spaces.bulkPut(spaces.map((s, i) => ({ ...s, order: i })))
    await updateSettings({})
    await saveProfile({ name: name.trim() || 'vous', contact: fullContact, contactType: type, country: 'CI', plan: 'free', consentImprove: improve, consentImproveAt: now, createdAt: now })
  }

  if (restoring)
    return (
      <div className="grid min-h-full place-items-center p-6 text-center">
        <div>
          <Logo size="lg" />
          <p className="mt-6 font-bold">Récupération de vos données…</p>
          <p className="mt-1 text-sm text-muted">Votre compte existe déjà : vos espaces et opérations arrivent sur ce téléphone.</p>
        </div>
      </div>
    )

  if (step === 'login')
    return (
      <div className="mx-auto flex min-h-full max-w-md flex-col px-5 pt-6 pb-6">
        <div className="flex items-center gap-2">
          <Logo size="sm" />
          <span className="font-extrabold">Mon Laen</span>
        </div>
        <h1 className="mt-8 text-[30px] leading-tight font-extrabold">Votre argent perso et vos entreprises, au même endroit.</h1>
        <p className="mt-3 text-[16px] text-muted">Écrivez ou dites simplement ce qui s’est passé. L’app range chaque opération dans le bon compte.</p>
        <Card className="mt-5 p-4">
          <p>« J’ai reçu 5 000 FCFA aujourd’hui pour l’entreprise A »</p>
          <p className="mt-2 font-bold text-in">✓ +5 000 FCFA · Entreprise A · Vente</p>
        </Card>
        <div className="mt-auto pt-8">
          {smsEnabled && <div className="grid grid-cols-2 rounded-2xl bg-[#e9e9e5] p-1">
            {(['phone', 'email'] as const).map((t) => (
              <button key={t} onClick={() => { setType(t); setContact('') }} className={cx('h-10 rounded-xl font-bold', type === t ? 'bg-white shadow-sm' : 'text-muted')}>
                {t === 'phone' ? 'Téléphone' : 'E-mail'}
              </button>
            ))}
          </div>}
          <label className="mt-4 block text-sm font-bold">{type === 'phone' ? 'Numéro de téléphone' : 'Adresse e-mail'}</label>
          <div className="mt-1.5 flex gap-2">
            {type === 'phone' && <span className="grid h-12 place-items-center rounded-xl border border-line bg-white px-3 font-bold">+225</span>}
            <input
              value={contact}
              onChange={(e) => setContact(e.target.value)}
              inputMode={type === 'phone' ? 'tel' : 'email'}
              autoComplete={type === 'phone' ? 'tel-national' : 'email'}
              placeholder={type === 'phone' ? '07 00 00 00 00' : 'vous@exemple.com'}
              className={inputCls}
            />
          </div>
          <p className="mt-2 text-sm text-muted">{type === 'phone' ? 'Vous recevrez un code par SMS.' : serverMode ? 'Vous recevrez un e-mail avec un lien de connexion (et un code).' : 'Vous recevrez un code par e-mail.'}</p>
          {!smsEnabled && <p className="mt-1 text-xs text-muted">La connexion par SMS arrive bientôt.</p>}
          {error && <p className="mt-2 text-sm text-out">{error}</p>}
          <Button className="mt-4 w-full" disabled={!contactOk || busy} onClick={askCode}>
            Recevoir le code
          </Button>
          <p className="mt-3 text-center text-xs text-muted">
            En continuant, vous acceptez les <u>conditions d’utilisation</u> et la <u>politique de confidentialité</u>.
          </p>
        </div>
      </div>
    )

  if (step === 'code')
    return (
      <div className="mx-auto flex min-h-full max-w-md flex-col pb-6">
        <BackHeader onBack={() => setStep('login')} right={<span className="text-sm font-bold text-muted">Étape 1 sur 3</span>} />
        <div className="px-5">
          <h1 className="mt-4 text-[26px] font-extrabold">Entrez le code</h1>
          <p className="mt-1 text-muted">Envoyé à {fullContact}</p>
          {serverMode && type === 'email' && <p className="mt-3 rounded-xl bg-brand-soft px-3 py-2 text-sm text-brand">Ouvrez l’e-mail de Mon Laen sur ce téléphone et touchez le lien « Log In ». Vous pouvez aussi taper le code s’il y en a un. Pensez à regarder les spams.</p>}
          {!serverMode && demo && (
            <p className="mt-4 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">
              Mode local, sans serveur : aucun SMS n’est envoyé. Votre code est <b className="tabular">{demo}</b>.
            </p>
          )}
          <input value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 8))} inputMode="numeric" autoComplete="one-time-code" placeholder="••••••" className={cx(inputCls, 'mt-5 text-center text-2xl font-extrabold tracking-[0.5em]')} />
          {error && <p className="mt-2 text-sm text-out">{error}</p>}
          <button className="mt-4 text-sm font-bold text-brand" onClick={askCode}>
            Renvoyer le code
          </button>
        </div>
        <div className="mt-auto px-5">
          <Button className="w-full" disabled={code.length < 6 || busy} onClick={checkCode}>
            Continuer
          </Button>
        </div>
      </div>
    )

  if (step === 'spaces') {
    const businesses = spaces.filter((s) => s.type === 'business').length
    return (
      <div className="mx-auto flex min-h-full max-w-md flex-col pb-6">
        <BackHeader onBack={() => setStep(serverMode ? 'spaces' : 'code')} right={<span className="text-sm font-bold text-muted">Étape 2 sur 3</span>} />
        <div className="flex-1 px-5">
          <h1 className="mt-4 text-[26px] font-extrabold">Créez vos espaces</h1>
          <p className="mt-1 text-muted">Un espace par activité. Votre argent perso reste toujours séparé de celui des entreprises.</p>
          <label className="mt-4 block text-sm font-bold">Votre prénom</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Aïcha" autoComplete="given-name" className={cx(inputCls, 'mt-1.5')} />
          <div className="mt-5 space-y-3">
            {spaces.map((s, i) => (
              <Card key={s.id} className="flex items-start gap-3 p-4" onClick={() => setEditing(i)}>
                <span className="grid size-11 shrink-0 place-items-center rounded-xl text-xl" style={{ background: s.color + '22' }}>
                  {s.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-extrabold">
                    {s.type === 'perso' ? 'Perso' : `${s.name}${s.description ? ' · ' + s.description : ''}`}
                  </span>
                  {s.nicknames.length > 0 && <span className="block text-sm text-muted">Surnoms : {s.nicknames.map((n) => `« ${n} »`).join(', ')}</span>}
                  <span className="block text-sm text-muted">{s.paymentMethods.map((p) => PAYMENT_LABELS[p.type]).join(' · ')}</span>
                </span>
                {s.type === 'perso' && <span className="rounded-full bg-brand-soft px-2 py-0.5 text-xs font-bold text-brand">Créé</span>}
              </Card>
            ))}
            <Button variant="secondary" className="flex w-full items-center justify-center gap-2 border-dashed" disabled={businesses >= FREE_BUSINESSES} onClick={() => setEditing('new')}>
              <IPlus width={18} /> Ajouter une entreprise
            </Button>
            <p className="text-center text-sm text-muted">Offre gratuite : Perso + {FREE_BUSINESSES} entreprises</p>
          </div>
        </div>
        <div className="px-5 pt-4">
          <Button className="w-full" onClick={() => setStep('data')}>
            C’est parti
          </Button>
          {businesses === 0 && <p className="mt-2 text-center text-xs text-muted">Vous pourrez ajouter vos entreprises plus tard dans les réglages.</p>}
        </div>
        {editing !== null && (
          <SpaceEditor
            open
            title={editing === 'new' ? 'Nouvelle entreprise' : spaces[editing].type === 'perso' ? 'Espace perso' : 'Modifier l’entreprise'}
            initial={editing === 'new' ? { type: 'business' } : spaces[editing]}
            onClose={() => setEditing(null)}
            onSave={(p) => {
              if (editing === 'new') setSpaces((l) => [...l, newSpace({ type: 'business', name: p.name!, ...p }, l.length)])
              else setSpaces((l) => l.map((s, i) => (i === editing ? { ...s, ...p } : s)))
              setEditing(null)
            }}
          />
        )}
      </div>
    )
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col pb-6">
      <BackHeader onBack={() => setStep('spaces')} right={<span className="text-sm font-bold text-muted">Étape 3 sur 3</span>} />
      <div className="flex-1 px-5">
        <span className="mt-4 grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand">
          <IShield width={28} height={28} />
        </span>
        <h1 className="mt-4 text-[26px] leading-tight font-extrabold">Vos données vous appartiennent</h1>
        <p className="mt-2 text-muted">Voici comment Mon Laen peut les utiliser. Vous pouvez changer d’avis à tout moment.</p>
        <Card className="mt-5 flex gap-3 p-4">
          <span className="grid size-6 shrink-0 place-items-center rounded-md bg-brand text-sm text-white">✓</span>
          <span>
            <b>Aide en cas de problème</b> <span className="text-sm text-muted">· inclus dans le service</span>
            <span className="mt-1 block text-[15px] text-muted">
              Si vous contactez notre support, un membre de l’équipe pourra consulter l’historique de vos opérations pour vous aider. Il ne peut rien modifier, et chaque consultation est enregistrée.
            </span>
          </span>
        </Card>
        <Card className="mt-3 flex gap-3 p-4" onClick={() => setImprove(!improve)}>
          <span className={cx('grid size-6 shrink-0 place-items-center rounded-md border-2 text-sm', improve ? 'border-brand bg-brand text-white' : 'border-[#bbb]')}>{improve && '✓'}</span>
          <span>
            <b>Aider à améliorer Mon Laen</b> <span className="text-sm text-muted">· facultatif</span>
            <span className="mt-1 block text-[15px] text-muted">
              J’accepte que mes opérations soient utilisées, <b className="text-ink">sans mon nom ni mon numéro</b>, pour des études et pour mieux comprendre mes phrases.
            </span>
          </span>
        </Card>
        <p className="mt-4 text-sm text-muted">
          À changer quand vous voulez dans Réglages, Mes données. <u className="text-brand">Politique de confidentialité</u>
        </p>
      </div>
      <div className="px-5">
        <Button className="w-full" onClick={finish}>
          Continuer
        </Button>
      </div>
    </div>
  )
}
