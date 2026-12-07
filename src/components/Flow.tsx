import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp, type Flow } from '../lib/store'
import { db, recentPhrases, updateSettings } from '../lib/db'
import { parseSentence } from '../lib/parser'
import { analyze } from '../lib/ai'
import { saveDraft, averageAmount, totals, periodRange, deleteOperationHard, learnCategory } from '../lib/ops'
import { ALL_PAYMENTS, PAYMENT_LABELS, friendlyDate, money, num, toWords, todayISO } from '../lib/format'
import { categoriesFor } from '../lib/categories'
import { useVoice, speak } from '../lib/voice'
import type { Draft, OpKind, PaymentType, Space } from '../lib/types'
import { budgetAdvice, budgetHeadline, budgetState } from '../lib/budget'
import { BudgetBar, STATUS_STYLE } from './Budget'
import { BackHeader, Button, Card, cx, Field, inputCls, Sheet, SpaceDot } from './ui'
import { ICheck, IForm, IMic, ISend, IVolume, IWifiOff } from './icons'

export const EXAMPLES = ['reçu 5000 pour A', 'carburant traiteur 7500 wave', 'pris 20 000 dans la caisse de la boutique', 'salaire reçu 250 mille']

/** Barre de saisie toujours visible en bas de l'écran (ouvre la saisie) */
export function InputBar() {
  const { openComposer } = useApp()
  return (
    <div className="flex items-center gap-2">
      <button onClick={() => openComposer()} className="flex h-13 flex-1 items-center rounded-2xl border border-line bg-white px-4 text-left text-[16px] text-muted">
        Écrivez une opération…
      </button>
      <button aria-label="Parler" onClick={() => openComposer('', 'voice')} className="grid size-13 shrink-0 place-items-center rounded-full bg-brand text-white active:bg-brand-dark">
        <IMic />
      </button>
    </div>
  )
}

type Ctx = ReturnType<typeof useApp>

function runAnalysis(text: string, flow: Flow, setFlow: (f: Flow | null) => void, app: Ctx, source: Draft['source'] = 'text') {
  if (!text.trim()) return
  setFlow({ ...flow, text, analyzing: true })
  db.learned.toArray().then(async (learned) => {
    const defaultSpaceId = app.settings.useDefaultSpace ? app.settings.defaultSpaceId : null
    const { drafts: raw } = await analyze(text, { spaces: app.spaces, learned, defaultSpaceId, source })
    const drafts = raw.map((d) => (!d.spaceId && d.kind !== 'transfer' && defaultSpaceId ? { ...d, spaceId: defaultSpaceId, uncertain: { ...d.uncertain, space: false } } : d))
    if (!drafts.length) return setFlow({ ...flow, text, analyzing: false })
    const needSpace = drafts.some((d) => !d.spaceId || (d.kind === 'transfer' && !d.toSpaceId))
    setFlow({ ...flow, text, analyzing: false, drafts, index: 0, saved: [], edited: drafts.map(() => false), step: needSpace ? 'clarify' : 'confirm' })
  })
}

function preview(drafts: Draft[]) {
  const parts = drafts.map((d) => (d.amount ? (d.kind === 'in' ? '+' : d.kind === 'out' ? '−' : '↔ ') + num(d.amount) + ' F' : '?'))
  return `${drafts.length} opération${drafts.length > 1 ? 's' : ''} détectée${drafts.length > 1 ? 's' : ''} : ${parts.join(' et ')}`
}

// ------------------------------------------------------------------

export function FlowOverlay() {
  const { flow } = useApp()
  if (!flow) return null
  return (
    <div className="fixed inset-0 z-40 flex justify-center bg-black/30">
      <div className="relative flex h-full w-full max-w-md flex-col bg-bg">
        {flow.step === 'compose' && <Compose />}
        {flow.step === 'voice' && <Voice />}
        {flow.step === 'clarify' && <Clarify />}
        {flow.step === 'confirm' && <Confirm />}
        {flow.step === 'success' && <Success />}
        {flow.step === 'manual' && <Manual />}
      </div>
    </div>
  )
}

function Compose() {
  const app = useApp()
  const { flow, setFlow, spaces, online } = app
  const recent = useLiveQuery(() => recentPhrases(), [], [])
  const learned = useLiveQuery(() => db.learned.toArray(), [], [])
  const text = flow!.text
  const live = useMemo(() => (text.trim().length > 3 ? parseSentence(text, { spaces, learned }) : []), [text, spaces, learned])
  const suggestions = useMemo(() => {
    const last = text.split(/\s+/).pop()?.toLowerCase() ?? ''
    if (last.length < 2) return []
    const words = [...spaces.map((s) => s.name.toLowerCase()), ...categoriesFor('out').map((c) => c.name.toLowerCase()), 'wave', 'orange money', 'espèces', 'hier', 'mille']
    return [...new Set(words)].filter((w) => w.startsWith(last) && w !== last).slice(0, 4)
  }, [text, spaces])
  const pick = (t: string) => runAnalysis(t, flow!, setFlow, app)
  return (
    <>
      <BackHeader title="Nouvelle opération" close onBack={() => setFlow(null)} right={<button onClick={() => setFlow({ ...flow!, step: 'manual' })} className="flex items-center gap-1 rounded-xl border border-line bg-white px-3 py-2 text-sm font-bold"><IForm width={18} />Formulaire</button>} />
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        <p className="mt-3 mb-2 text-xs font-extrabold tracking-wider text-muted">ÉCRIVEZ COMME VOUS PARLEZ</p>
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((e) => (
            <button key={e} onClick={() => setFlow({ ...flow!, text: e })} className="rounded-full border border-line bg-white px-3.5 py-2 text-[15px]">
              {e}
            </button>
          ))}
        </div>
        {recent.length > 0 && (
          <>
            <p className="mt-6 mb-2 text-xs font-extrabold tracking-wider text-muted">PHRASES RÉCENTES</p>
            <Card className="divide-y divide-line">
              {recent.slice(0, 5).map((r) => (
                <button key={r} onClick={() => pick(r)} className="flex w-full items-center gap-3 px-4 py-3 text-left">
                  <span className="text-muted">↺</span>
                  <span className="flex-1">{r}</span>
                </button>
              ))}
            </Card>
          </>
        )}
        <p className="mt-5 flex items-center gap-2 text-sm text-muted">
          {online ? '✓ Fonctionne aussi sans connexion.' : <><IWifiOff width={16} /> Hors connexion : l’analyse se fait sur le téléphone.</>}
        </p>
      </div>
      <div className="safe-bottom border-t border-line bg-bg px-4 pt-2 pb-3">
        {live.length > 0 && <div className="mb-2 rounded-xl bg-brand-soft px-3 py-2 text-sm font-bold text-brand">✓ {preview(live)}</div>}
        {suggestions.length > 0 && (
          <div className="mb-2 flex gap-2">
            {suggestions.map((s) => (
              <button key={s} onClick={() => setFlow({ ...flow!, text: text.replace(/\S+$/, s) + ' ' })} className="rounded-full bg-white px-3 py-1 text-sm border border-line">
                {s}
              </button>
            ))}
          </div>
        )}
        <ComposeInput />
      </div>
    </>
  )
}

function ComposeInput() {
  const app = useApp()
  const { flow, setFlow } = app
  const text = flow!.text
  return (
    <div className="flex items-end gap-2">
      <div className="flex min-h-13 flex-1 items-center rounded-2xl border-2 border-brand bg-white px-4 py-2">
        <textarea
          rows={Math.min(4, Math.max(1, Math.ceil((text.length || 1) / 24)))}
          autoFocus
          value={text}
          onChange={(e) => setFlow({ ...flow!, text: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              runAnalysis(text, flow!, setFlow, app)
            }
          }}
          placeholder="Écrivez une opération…"
          className="w-full resize-none bg-transparent text-[16px] leading-6 outline-none"
        />
      </div>
      <button aria-label="Parler" onClick={() => setFlow({ ...flow!, step: 'voice' })} className="grid size-13 shrink-0 place-items-center rounded-full border border-line bg-white text-ink">
        <IMic />
      </button>
      <button aria-label="Analyser" disabled={!text.trim() || flow!.analyzing} onClick={() => runAnalysis(text, flow!, setFlow, app)} className="grid size-13 shrink-0 place-items-center rounded-full bg-brand text-white disabled:opacity-40">
        {flow!.analyzing ? <span className="size-5 animate-spin rounded-full border-2 border-white border-t-transparent" /> : <ISend />}
      </button>
    </div>
  )
}

function Voice() {
  const app = useApp()
  const { flow, setFlow, online } = app
  const v = useVoice()
  const [editing, setEditing] = useState(false)
  const holding = useRef(false)
  const down = () => {
    holding.current = true
    v.start()
  }
  const up = () => {
    if (!holding.current) return
    holding.current = false
    v.stop()
  }
  const mm = `${Math.floor(v.seconds / 60)}:${String(v.seconds % 60).padStart(2, '0')}`
  return (
    <>
      <BackHeader title="Dites votre opération" close onBack={() => setFlow(null)} />
      <div className="flex flex-1 flex-col items-center overflow-y-auto px-4">
        <p className={cx('mt-4 h-6 font-bold', v.listening ? 'text-out' : 'text-muted')}>{v.listening ? `● Enregistrement · ${mm}` : v.savedOffline ? 'Note gardée en attente' : ' '}</p>
        <div className="my-6 flex h-16 items-center gap-1">
          {Array.from({ length: 24 }).map((_, i) => (
            <span key={i} className={cx('w-1.5 rounded-full bg-brand', v.listening ? 'wavebar' : '')} style={{ height: 14 + ((i * 37) % 44), animationDelay: `${(i % 7) * 0.11}s`, opacity: v.listening ? 1 : 0.25 }} />
          ))}
        </div>
        <button
          onPointerDown={down}
          onPointerUp={up}
          onPointerLeave={up}
          onContextMenu={(e) => e.preventDefault()}
          aria-label="Maintenir pour parler"
          className={cx('grid size-28 touch-none select-none place-items-center rounded-full text-white transition', v.listening ? 'scale-110 bg-brand-dark ring-[14px] ring-brand/20' : 'bg-brand ring-[10px] ring-brand/10')}
        >
          <IMic width={44} height={44} />
        </button>
        <p className="mt-6 text-muted">Maintenez pour parler, relâchez pour envoyer</p>
        {v.error && <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">{v.error}</p>}
        {v.savedOffline && (
          <p className="mt-3 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">Sans réseau, la note est gardée. Vous la retrouverez dans les notifications dès le retour de la connexion.</p>
        )}
        {(v.transcript || editing) && (
          <Card className="mt-6 w-full p-4">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-extrabold tracking-wider text-muted">TEXTE TRANSCRIT</span>
              <button className="text-sm font-bold text-brand" onClick={() => setEditing(true)}>
                Corriger
              </button>
            </div>
            {editing ? (
              <textarea autoFocus value={v.transcript} onChange={(e) => v.setTranscript(e.target.value)} className={cx(inputCls, 'h-24 py-2')} />
            ) : (
              <p className="text-lg">{v.transcript}</p>
            )}
          </Card>
        )}
        {!online && !v.savedOffline && <p className="mt-6 flex items-center gap-2 text-sm text-muted"><IWifiOff width={16} />Sans réseau, la note est gardée et traitée dès le retour de la connexion.</p>}
      </div>
      <div className="safe-bottom grid grid-cols-2 gap-3 p-4">
        <Button variant="secondary" onClick={() => setFlow({ ...flow!, step: 'compose' })}>
          {v.savedOffline ? 'Écrire plutôt' : 'Annuler'}
        </Button>
        <Button disabled={!v.transcript.trim() || v.listening} onClick={() => runAnalysis(v.transcript, flow!, setFlow, app, 'voice')}>
          Analyser
        </Button>
      </div>
    </>
  )
}

function Clarify() {
  const { flow, setFlow, spaces, settings, spaceById } = useApp()
  const f = flow!
  const transferFrom = f.drafts.some((d) => d.kind === 'transfer' && !d.spaceId)
  const transferTo = f.drafts.some((d) => d.kind === 'transfer' && d.spaceId && !d.toSpaceId)
  const [choice, setChoice] = useState<string | null>(settings.defaultSpaceId ?? null)
  const [remember, setRemember] = useState(settings.useDefaultSpace)
  const lastUsed = settings.defaultSpaceId
  const summary = f.drafts.map((d) => `${d.kind === 'transfer' ? 'un transfert' : d.kind === 'in' ? (d.category === 'Vente' ? 'une vente' : 'une entrée') : (d.category && d.category !== 'Divers' ? `un${/^[AEIOUÉ]/.test(d.category) ? '' : ''} ${d.category.toLowerCase()}` : 'une dépense')} de ${d.amount ? num(d.amount) + ' F' : 'montant inconnu'}`)
  const q = transferFrom ? 'De quel espace vient l’argent ?' : transferTo ? 'Vers quel espace va l’argent ?' : 'Pour quel espace ?'
  const go = async () => {
    if (!choice) return
    const drafts = f.drafts.map((d) => {
      if (d.kind === 'transfer') {
        if (!d.spaceId) return { ...d, spaceId: choice, uncertain: { ...d.uncertain, space: !d.toSpaceId } }
        if (!d.toSpaceId) return { ...d, toSpaceId: choice, uncertain: { ...d.uncertain, space: false } }
        return d
      }
      if (d.spaceId) return d
      const sp = spaceById(choice)
      let category = d.category
      if (category === 'Salaire' && sp?.type === 'business') category = 'Vente'
      return { ...d, spaceId: choice, category, uncertain: { ...d.uncertain, space: false } }
    })
    await updateSettings({ defaultSpaceId: choice, useDefaultSpace: remember })
    const still = drafts.some((d) => !d.spaceId || (d.kind === 'transfer' && !d.toSpaceId))
    setFlow({ ...f, drafts, step: still ? 'clarify' : 'confirm' })
  }
  return (
    <>
      <BackHeader title="Une précision" onBack={() => setFlow({ ...f, step: 'compose' })} />
      <div className="flex-1 overflow-y-auto px-4">
        <div className="mt-2 ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-ink px-4 py-3 text-white">{f.text}</div>
        <Card className="mt-4 p-4">
          <p>
            J’ai compris {f.drafts.length > 1 ? <b>{f.drafts.length} opérations</b> : 'une opération'} : {summary.join(' et ')}.
          </p>
          <p className="mt-1 text-lg font-extrabold">{q}</p>
        </Card>
        <div className="mt-4 space-y-2">
          {spaces
            .filter((s) => !(transferTo && f.drafts.some((d) => d.spaceId === s.id)))
            .map((s) => (
              <button key={s.id} onClick={() => setChoice(s.id)} className={cx('flex w-full items-center gap-3 rounded-2xl border bg-white px-4 py-3.5 text-left', choice === s.id ? 'border-brand bg-brand-soft ring-1 ring-brand' : 'border-line')}>
                <SpaceDot space={s} size={12} />
                <span className="flex-1">
                  <span className="block font-bold">{s.type === 'perso' ? 'Perso' : s.description || s.name}</span>
                  <span className="text-sm text-muted">
                    {s.type === 'perso' ? 'Mon argent personnel' : s.name}
                    {lastUsed === s.id && ' · dernière utilisée'}
                  </span>
                </span>
              </button>
            ))}
        </div>
        {!transferFrom && !transferTo && (
          <label className="mt-4 flex items-center gap-3 text-[15px]">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="size-5 accent-brand" />
            Utiliser cet espace par défaut la prochaine fois
          </label>
        )}
      </div>
      <div className="safe-bottom p-4">
        <Button className="w-full" disabled={!choice} onClick={go}>
          Continuer
        </Button>
      </div>
    </>
  )
}

type EditField = 'kind' | 'amount' | 'space' | 'toSpace' | 'payment' | 'category' | 'date' | 'description' | null

function Confirm() {
  const app = useApp()
  const { flow, setFlow, spaces, spaceById, ops } = app
  const f = flow!
  const d = f.drafts[f.index]
  const [edit, setEdit] = useState<EditField>(null)
  const [tmp, setTmp] = useState('')
  const sp = spaceById(d.spaceId)
  const to = spaceById(d.toSpaceId)
  const avg = averageAmount(ops, d.spaceId)
  const unusual = !!d.amount && avg > 0 && d.amount >= avg * 10
  const multi = f.drafts.length > 1

  const patch = (p: Partial<Draft>, field?: keyof Draft['uncertain']) => {
    const drafts = [...f.drafts]
    const nd = { ...d, ...p, uncertain: { ...d.uncertain, ...(field ? { [field]: false } : {}) } }
    // régénère la description simple si elle n'a pas été modifiée à la main
    drafts[f.index] = nd
    const edited = [...f.edited]
    edited[f.index] = true
    setFlow({ ...f, drafts, edited })
    setEdit(null)
  }

  const validate = async () => {
    if (!d.amount || !d.kind || !d.spaceId || (d.kind === 'transfer' && !d.toSpaceId)) {
      setEdit(!d.amount ? 'amount' : !d.spaceId ? 'space' : 'toSpace')
      return
    }
    const op = await saveDraft(d, f.edited[f.index])
    if (f.edited[f.index] && d.originalText && d.kind !== 'transfer') await learnCategory(d.originalText, d.kind, d.category)
    const saved = [...f.saved, op]
    if (f.index + 1 < f.drafts.length) setFlow({ ...f, saved, index: f.index + 1 })
    else setFlow({ ...f, saved, step: 'success' })
  }
  const cancel = () => {
    if (f.index + 1 < f.drafts.length) setFlow({ ...f, index: f.index + 1 })
    else if (f.saved.length) setFlow({ ...f, step: 'success' })
    else setFlow({ ...f, step: 'compose' })
  }

  const kindLabel = d.kind === 'in' ? 'Entrée d’argent' : d.kind === 'out' ? 'Sortie d’argent' : 'Transfert entre vos espaces'
  const kindCls = d.kind === 'in' ? 'bg-brand-soft text-in' : d.kind === 'out' ? 'bg-out-soft text-out' : 'bg-[#eceef6] text-[#3b4a7a]'

  const Row = ({ label, value, field, warn }: { label: string; value: string; field: EditField; warn?: boolean }) => (
    <button
      onClick={() => {
        setTmp(field === 'amount' ? String(d.amount ?? '') : field === 'description' ? d.description : field === 'date' ? d.date : '')
        setEdit(field)
      }}
      className={cx('flex w-full items-center gap-2 px-4 py-3 text-left', warn && 'bg-warn-soft')}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[13px] text-muted">{label}</span>
        <span className="block truncate font-bold">{value}</span>
      </span>
      {warn && <span className="rounded-full bg-[#f7e1a8] px-2 py-0.5 text-xs font-bold text-warn">À vérifier</span>}
      <span className="text-muted">›</span>
    </button>
  )

  return (
    <>
      <BackHeader title={d.kind === 'transfer' ? 'Vérifiez le transfert' : 'Vérifiez avant d’enregistrer'} subtitle={multi ? `Opération ${f.index + 1} sur ${f.drafts.length}` : undefined} onBack={() => setFlow({ ...f, step: 'compose' })} />
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        {d.source !== 'manual' && <div className="mt-1 ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-ink px-4 py-3 text-white">{d.originalText}</div>}
        <Card className="mt-4 overflow-hidden">
          <div className="flex flex-col items-center px-4 pt-5 pb-4">
            <button onClick={() => setEdit('kind')} className={cx('rounded-full px-3 py-1 text-sm font-bold', kindCls, d.uncertain.kind && 'ring-2 ring-warn')}>
              {kindLabel} {d.uncertain.kind && '· à vérifier'}
            </button>
            <button onClick={() => { setTmp(String(d.amount ?? '')); setEdit('amount') }} className={cx('mt-3 rounded-xl px-2 text-[40px] leading-tight font-extrabold tabular', d.kind === 'in' ? 'text-in' : d.kind === 'out' ? 'text-out' : 'text-ink', !d.amount && 'bg-warn-soft text-warn')}>
              {d.amount ? `${d.kind === 'in' ? '+' : d.kind === 'out' ? '−' : ''}${num(d.amount)} FCFA` : 'Montant ?'}
            </button>
            {d.amount && (
              <button onClick={() => speak(`${toWords(d.amount!)} francs CFA`)} className="mt-1 flex items-center gap-1.5 text-muted">
                {toWords(d.amount)} francs CFA <IVolume width={16} />
              </button>
            )}
          </div>
          {unusual && <div className="mx-4 mb-3 rounded-xl bg-warn-soft px-3 py-2 text-sm font-bold text-warn">Tu confirmes {num(d.amount!)} FCFA ? C’est beaucoup plus que d’habitude pour cet espace.</div>}
          {d.kind === 'transfer' ? (
            <>
              <div className="flex items-center gap-2 px-4 pb-4">
                <button onClick={() => setEdit('space')} className={cx('flex-1 rounded-xl border border-line p-3 text-left', !d.spaceId && 'bg-warn-soft')}>
                  <span className="block text-xs text-muted">De</span>
                  <span className="block font-extrabold">{sp?.name ?? '?'}</span>
                  <span className="text-xs text-muted">{d.payment === 'cash' ? 'Caisse espèces' : PAYMENT_LABELS[d.payment]}</span>
                </button>
                <span className="text-xl text-muted">→</span>
                <button onClick={() => setEdit('toSpace')} className={cx('flex-1 rounded-xl border border-line p-3 text-left', !d.toSpaceId && 'bg-warn-soft')}>
                  <span className="block text-xs text-muted">Vers</span>
                  <span className="block font-extrabold">{to?.name ?? '?'}</span>
                  <span className="text-xs text-muted">{PAYMENT_LABELS[d.toPayment ?? d.payment]}</span>
                </button>
              </div>
              <div className="divide-y divide-line border-t border-line">
                <Row label="Motif" value={d.category} field="category" />
                <Row label="Moyen de paiement" value={PAYMENT_LABELS[d.payment]} field="payment" />
                <Row label="Date" value={friendlyDate(d.date)} field="date" warn={d.uncertain.date} />
              </div>
            </>
          ) : (
            <div className="divide-y divide-line border-t border-line">
              <Row label="Espace" value={sp ? `${sp.name}${sp.description ? ' · ' + sp.description : ''}` : 'Choisir un espace'} field="space" warn={d.uncertain.space || !sp} />
              <Row label="Moyen de paiement" value={PAYMENT_LABELS[d.payment]} field="payment" warn={d.uncertain.payment} />
              <Row label="Catégorie" value={d.category} field="category" warn={d.uncertain.category} />
              <Row label="Date" value={friendlyDate(d.date)} field="date" warn={d.uncertain.date} />
              <Row label="Description" value={d.description} field="description" />
            </div>
          )}
        </Card>
        {d.kind === 'transfer' && (
          <div className="mt-3 flex gap-2 rounded-xl bg-[#eceef6] p-3 text-sm text-[#3b4a7a]">
            <span>ⓘ</span>
            <span>
              Ce n’est ni une dépense {sp?.type === 'business' ? `de ${sp.name.toLowerCase().startsWith('l') ? '' : 'la '}${sp.name.toLowerCase()}` : 'de cet espace'}, ni un revenu {to?.type === 'perso' ? 'perso' : `de ${to?.name ?? 'l’autre espace'}`}. Le résultat {sp?.type === 'business' ? `de ${sp.name}` : 'de chaque espace'} reste juste.
            </span>
          </div>
        )}
        {d.source !== 'manual' && (
          <p className="mt-4 px-1 text-sm text-muted">
            Phrase d’origine
            <br />« {d.originalText} »
          </p>
        )}
      </div>
      <div className="safe-bottom grid grid-cols-2 gap-3 border-t border-line p-4">
        <Button variant="secondary" onClick={cancel}>
          Annuler
        </Button>
        <Button onClick={validate} className="flex items-center justify-center gap-2">
          <ICheck width={20} /> Valider
        </Button>
      </div>

      <Sheet open={edit === 'kind'} onClose={() => setEdit(null)} title="Sens de l’opération">
        <div className="grid gap-2">
          {(['in', 'out', 'transfer'] as OpKind[]).map((k) => (
            <Button key={k} variant={d.kind === k ? 'primary' : 'secondary'} onClick={() => {
              const persoId = spaces.find((s) => s.type === 'perso')?.id
              if (k === 'transfer') patch({ kind: k, category: d.spaceId === persoId ? 'Apport du propriétaire' : 'Retrait du propriétaire', toSpaceId: d.spaceId === persoId ? null : persoId, toPayment: d.payment }, 'kind')
              else patch({ kind: k, category: categoriesFor(k).find((c) => c.name === d.category) ? d.category : k === 'in' ? 'Vente' : 'Divers', toSpaceId: undefined }, 'kind')
            }}>
              {k === 'in' ? '+ Entrée d’argent' : k === 'out' ? '− Sortie d’argent' : '↔ Transfert entre mes espaces'}
            </Button>
          ))}
        </div>
      </Sheet>
      <Sheet open={edit === 'amount'} onClose={() => setEdit(null)} title="Montant">
        <div className="flex items-center gap-2">
          <input autoFocus inputMode="numeric" value={tmp} onChange={(e) => setTmp(e.target.value.replace(/[^\d]/g, ''))} className={cx(inputCls, 'text-2xl font-extrabold')} />
          <span className="font-bold">FCFA</span>
        </div>
        {tmp && <p className="mt-2 text-muted">{toWords(Number(tmp))} francs CFA</p>}
        <Button className="mt-4 w-full" disabled={!Number(tmp)} onClick={() => patch({ amount: Number(tmp) }, 'amount')}>
          OK
        </Button>
      </Sheet>
      <Sheet open={edit === 'space' || edit === 'toSpace'} onClose={() => setEdit(null)} title={edit === 'toSpace' ? 'Vers quel espace ?' : d.kind === 'transfer' ? 'De quel espace ?' : 'Espace'}>
        <div className="grid gap-2">
          {spaces.map((s) => (
            <button key={s.id} onClick={() => (edit === 'toSpace' ? patch({ toSpaceId: s.id }, 'space') : patch({ spaceId: s.id }, 'space'))} className="flex items-center gap-3 rounded-xl border border-line px-4 py-3 text-left">
              <SpaceDot space={s} size={12} />
              <span className="font-bold">{s.name}</span>
              <span className="text-sm text-muted">{s.description}</span>
            </button>
          ))}
        </div>
      </Sheet>
      <Sheet open={edit === 'payment'} onClose={() => setEdit(null)} title="Moyen de paiement">
        <div className="grid grid-cols-2 gap-2">
          {ALL_PAYMENTS.map((p) => (
            <Button key={p} variant={d.payment === p ? 'primary' : 'secondary'} onClick={() => patch({ payment: p as PaymentType, toPayment: d.kind === 'transfer' ? (p as PaymentType) : undefined }, 'payment')}>
              {PAYMENT_LABELS[p]}
            </Button>
          ))}
        </div>
      </Sheet>
      <Sheet open={edit === 'category'} onClose={() => setEdit(null)} title={d.kind === 'transfer' ? 'Motif' : 'Catégorie'}>
        <div className="grid grid-cols-2 gap-2">
          {categoriesFor(d.kind).map((c) => (
            <button key={c.name} onClick={() => patch({ category: c.name, description: d.kind === 'transfer' ? c.name : d.description }, 'category')} className={cx('flex items-center gap-2 rounded-xl border px-3 py-3 text-left text-[15px] font-bold', d.category === c.name ? 'border-brand bg-brand-soft' : 'border-line')}>
              <span>{c.icon}</span>
              {c.name}
            </button>
          ))}
        </div>
      </Sheet>
      <Sheet open={edit === 'date'} onClose={() => setEdit(null)} title="Date">
        <input type="date" max={todayISO()} value={tmp} onChange={(e) => setTmp(e.target.value)} className={inputCls} />
        <Button className="mt-4 w-full" disabled={!tmp} onClick={() => patch({ date: tmp }, 'date')}>
          OK
        </Button>
      </Sheet>
      <Sheet open={edit === 'description'} onClose={() => setEdit(null)} title="Description">
        <input autoFocus value={tmp} onChange={(e) => setTmp(e.target.value)} className={inputCls} />
        <Button className="mt-4 w-full" disabled={!tmp.trim()} onClick={() => patch({ description: tmp.trim() })}>
          OK
        </Button>
      </Sheet>
    </>
  )
}

/** Après une dépense : ce qu'il reste du budget et le conseil du moment */
function BudgetAfterSave({ space }: { space: Space }) {
  const { ops } = useApp()
  const b = budgetState(ops, space)
  if (!b) return null
  const st = STATUS_STYLE[b.status]
  const tip = budgetAdvice(b).find((a) => /ne dépassez pas|pas plus de|jusqu’à .* par jour|indispensable/.test(a))
  return (
    <div className={cx('mt-3 w-full rounded-2xl p-3 text-left text-sm', st.soft)}>
      <p className="flex justify-between font-bold">
        <span>Budget du mois</span>
        <span className={st.text}>{b.left < 0 ? `Dépassé de ${money(-b.left)}` : `Reste ${money(b.left)}`}</span>
      </p>
      <BudgetBar b={b} className="mt-2 h-2 bg-white" />
      {b.status !== 'ok' && <p className={cx('mt-2 font-bold', st.text)}>{budgetHeadline(b)}</p>}
      {tip && <p className="mt-1">{tip}</p>}
    </div>
  )
}

function Success() {
  const { flow, setFlow, spaceById, ops, openComposer } = useApp()
  const nav = useNavigate()
  const f = flow!
  const [left, setLeft] = useState(5)
  useEffect(() => {
    if (left <= 0) return
    const t = setTimeout(() => setLeft((l) => l - 1), 1000)
    return () => clearTimeout(t)
  }, [left])
  if (!f.saved.length) return null
  const op = f.saved[f.saved.length - 1]
  const sp = spaceById(op.spaceId)
  const [from, to] = periodRange('month')
  const t = totals(ops, op.spaceId, from, to)
  const undo = async () => {
    for (const s of f.saved) await deleteOperationHard(s.id)
    setFlow({ ...f, step: 'compose', saved: [], drafts: [] })
  }
  return (
    <>
      <div className="flex flex-1 flex-col items-center justify-center px-6 text-center">
        <div className="animate-pop grid size-24 place-items-center rounded-full bg-brand-soft">
          <span className="grid size-16 place-items-center rounded-full bg-brand text-white">
            <ICheck width={34} height={34} strokeWidth={3} />
          </span>
        </div>
        <h1 className="mt-6 text-2xl font-extrabold">{f.saved.length > 1 ? `${f.saved.length} opérations enregistrées` : 'Opération enregistrée'}</h1>
        {f.saved.map((o) => (
          <div key={o.id} className="mt-2">
            <p className={cx('text-3xl font-extrabold tabular', o.kind === 'in' ? 'text-in' : o.kind === 'out' ? 'text-out' : '')}>
              {o.kind === 'in' ? '+' : o.kind === 'out' ? '−' : ''}
              {num(o.amount)} FCFA
            </p>
            <p className="text-muted">
              {o.kind === 'transfer' ? `${spaceById(o.spaceId)?.name} → ${spaceById(o.toSpaceId)?.name}` : spaceById(o.spaceId)?.name} · {o.category} · {PAYMENT_LABELS[o.payment]}
            </p>
          </div>
        ))}
        {sp && (
          <p className="mt-5 rounded-full border border-line bg-white px-4 py-2 text-sm">
            Résultat {sp.type === 'perso' ? 'perso' : `de ${sp.name}`} ce mois : <b className={t.result >= 0 ? 'text-in' : 'text-out'}>{money(t.result, { sign: true })}</b>
          </p>
        )}
        {sp && f.saved.some((o) => o.kind !== 'in') && <BudgetAfterSave space={sp} />}
      </div>
      <div className="safe-bottom space-y-3 p-4">
        {left > 0 ? (
          <div className="relative flex items-center justify-between overflow-hidden rounded-2xl bg-ink px-4 py-3 text-white">
            <span className="text-sm">Modifiable à tout moment dans l’historique.</span>
            <button onClick={undo} className="font-extrabold text-[#5be39a]">
              Annuler ({left})
            </button>
            <span className="absolute bottom-0 left-0 h-1 bg-[#5be39a]" style={{ animation: 'shrink 5s linear forwards' }} />
          </div>
        ) : (
          <p className="text-center text-sm text-muted">Modifiable à tout moment dans l’historique.</p>
        )}
        <Button className="w-full" onClick={() => openComposer()}>
          Noter une autre opération
        </Button>
        <Button
          variant="secondary"
          className="w-full"
          onClick={() => {
            setFlow(null)
            nav('/')
          }}
        >
          Retour à l’accueil
        </Button>
      </div>
    </>
  )
}

function Manual() {
  const { flow, setFlow, spaces, filter } = useApp()
  const [kind, setKind] = useState<OpKind>('out')
  const [amount, setAmount] = useState('')
  const [spaceId, setSpaceId] = useState(filter !== 'all' ? filter : spaces[0]?.id ?? '')
  const [toSpaceId, setToSpaceId] = useState('')
  const [category, setCategory] = useState('Divers')
  const [payment, setPayment] = useState<PaymentType>('cash')
  const [date, setDate] = useState(todayISO())
  const [note, setNote] = useState('')
  useEffect(() => {
    const cats = categoriesFor(kind)
    if (!cats.find((c) => c.name === category)) setCategory(kind === 'in' ? 'Vente' : kind === 'out' ? 'Divers' : 'Retrait du propriétaire')
  }, [kind, category])
  const ok = Number(amount) > 0 && spaceId && (kind !== 'transfer' || (toSpaceId && toSpaceId !== spaceId))
  const next = () => {
    const d: Draft = {
      kind,
      amount: Number(amount),
      spaceId,
      toSpaceId: kind === 'transfer' ? toSpaceId : undefined,
      payment,
      toPayment: payment,
      category,
      date,
      description: note.trim() || category,
      originalText: '',
      source: 'manual',
      uncertain: {},
    }
    setFlow({ ...flow!, drafts: [d], index: 0, saved: [], edited: [false], step: 'confirm' })
  }
  return (
    <>
      <BackHeader title="Formulaire" subtitle="Sans phrase ni voix" onBack={() => setFlow({ ...flow!, step: 'compose' })} />
      <div className="flex-1 space-y-4 overflow-y-auto px-4 pb-4">
        <div className="grid grid-cols-3 gap-2">
          {(['in', 'out', 'transfer'] as OpKind[]).map((k) => (
            <Button key={k} variant={kind === k ? 'primary' : 'secondary'} onClick={() => setKind(k)} className="px-2 text-[15px]">
              {k === 'in' ? 'Entrée' : k === 'out' ? 'Sortie' : 'Transfert'}
            </Button>
          ))}
        </div>
        <Field label="Montant (FCFA)">
          <input inputMode="numeric" value={amount ? num(Number(amount)) : ''} onChange={(e) => setAmount(e.target.value.replace(/[^\d]/g, ''))} className={cx(inputCls, 'text-xl font-extrabold')} placeholder="0" />
        </Field>
        <Field label={kind === 'transfer' ? 'De l’espace' : 'Espace'}>
          <select value={spaceId} onChange={(e) => setSpaceId(e.target.value)} className={inputCls}>
            {spaces.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
        {kind === 'transfer' && (
          <Field label="Vers l’espace">
            <select value={toSpaceId} onChange={(e) => setToSpaceId(e.target.value)} className={inputCls}>
              <option value="">Choisir…</option>
              {spaces.filter((s) => s.id !== spaceId).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label={kind === 'transfer' ? 'Motif' : 'Catégorie'}>
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
            {categoriesFor(kind).map((c) => (
              <option key={c.name}>{c.name}</option>
            ))}
          </select>
        </Field>
        <Field label="Moyen de paiement">
          <select value={payment} onChange={(e) => setPayment(e.target.value as PaymentType)} className={inputCls}>
            {ALL_PAYMENTS.map((p) => (
              <option key={p} value={p}>
                {PAYMENT_LABELS[p]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Date">
          <input type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} className={inputCls} />
        </Field>
        <Field label="Note (facultatif)">
          <input value={note} onChange={(e) => setNote(e.target.value)} className={inputCls} placeholder="Ex. : vente de 2 pagnes" />
        </Field>
      </div>
      <div className="safe-bottom p-4">
        <Button className="w-full" disabled={!ok} onClick={next}>
          Continuer
        </Button>
      </div>
    </>
  )
}
