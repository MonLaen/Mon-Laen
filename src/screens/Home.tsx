import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useApp } from '../lib/store'
import { balance, periodRange, totals, valid } from '../lib/ops'
import { longDate, monthName, todayISO, money } from '../lib/format'
import { speak } from '../lib/voice'
import { Card, cx, Money, OpRow, SpaceChips, SpaceDot } from '../components/ui'
import { IBell, IEye, IEyeOff, IGear, IVolume } from '../components/icons'
import { useNotifications } from './Notifications'
import { OpSheet } from './History'
import { BudgetCard, BudgetOverview } from '../components/Budget'

const FIRST_EXAMPLES = ['J’ai vendu 2 pagnes à 10 000', 'Transport traiteur 2 000', 'J’ai pris 5 000 dans la caisse pour moi']

export default function Home() {
  const { profile, ops, spaces, filter, hidden, toggleHidden, spaceById, openComposer } = useApp()
  const nav = useNavigate()
  const [period, setPeriod] = useState<'day' | 'week' | 'month'>('month')
  const [openOp, setOpenOp] = useState<string | null>(null)
  const today = todayISO()
  const spaceId = filter === 'all' ? null : filter
  const sp = spaceById(spaceId)
  const [from, to] = periodRange(period, today)
  const t = useMemo(() => totals(ops, spaceId, from, to), [ops, spaceId, from, to])
  const bal = useMemo(() => balance(ops, spaces, spaceId), [ops, spaces, spaceId])
  const todays = valid(ops)
    .filter((o) => o.date === today && (!spaceId || o.spaceId === spaceId || o.toSpaceId === spaceId))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const notifs = useNotifications()
  const hasAny = valid(ops).length > 0
  const periodLabel = period === 'day' ? 'd’aujourd’hui' : period === 'week' ? 'de la semaine' : `de ${monthName(Number(today.slice(5, 7)) - 1)}`
  const [mFrom, mTo] = periodRange('month', today)
  const shares = useMemo(() => {
    const list = spaces.map((s) => ({ s, t: totals(ops, s.id, mFrom, mTo) }))
    const totalIn = list.reduce((a, x) => a + x.t.in, 0)
    return { list, totalIn }
  }, [ops, spaces, mFrom, mTo])

  return (
    <div className="px-4 pt-4 pb-4">
      <div className="flex items-start justify-between">
        <div>
          <p className="text-sm text-muted">{longDate(today)}</p>
          <h1 className="text-2xl font-extrabold">
            {hasAny ? 'Bonjour' : 'Bienvenue'} {profile?.name}
          </h1>
        </div>
        <div className="flex gap-2">
          <Link to="/reglages" aria-label="Réglages" className="grid size-10 place-items-center rounded-xl border border-line bg-white">
            <IGear width={20} />
          </Link>
          <button aria-label={hidden ? 'Afficher les montants' : 'Masquer les montants'} onClick={toggleHidden} className="grid size-10 place-items-center rounded-xl border border-line bg-white">
            {hidden ? <IEyeOff width={20} /> : <IEye width={20} />}
          </button>
          <Link to="/notifications" aria-label="Notifications" className="relative grid size-10 place-items-center rounded-xl border border-line bg-white">
            <IBell width={20} />
            {notifs.length > 0 && <span className="absolute -top-1 -right-1 grid size-5 place-items-center rounded-full bg-out text-[11px] font-bold text-white">{notifs.length}</span>}
          </Link>
        </div>
      </div>

      <div className="mt-4">
        <SpaceChips />
      </div>

      {!hasAny ? (
        <>
          <Card className="mt-4 p-4">
            <p className="text-sm text-muted">Résultat de {monthName(Number(today.slice(5, 7)) - 1)} · Tous les espaces</p>
            <p className="mt-1 text-4xl font-extrabold">0 F</p>
            <p className="mt-1 text-sm text-muted">Vos chiffres apparaîtront dès la première opération.</p>
          </Card>
          <div className="mt-4 rounded-2xl border border-brand/30 bg-brand-soft p-4">
            <p className="text-lg font-extrabold text-brand">Notez votre première opération</p>
            <p className="mt-1 text-[15px] text-muted">Écrivez ou dites une phrase simple. Touchez un exemple pour essayer.</p>
            <div className="mt-3 space-y-2">
              {FIRST_EXAMPLES.map((e) => (
                <button key={e} onClick={() => openComposer(e)} className="flex w-full items-center justify-between rounded-xl border border-line bg-white px-4 py-3 text-left">
                  « {e} » <span className="text-brand">›</span>
                </button>
              ))}
            </div>
          </div>
          <p className="mt-6 text-center text-sm font-bold text-brand">Ou utilisez la barre en bas ↓</p>
        </>
      ) : (
        <>
          <div className="mt-4 rounded-3xl bg-brand p-5 text-white">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm opacity-90">
                Résultat {periodLabel} · {sp ? sp.name : 'Tous les espaces'}
              </p>
              <button
                onClick={() => setPeriod(period === 'month' ? 'day' : period === 'day' ? 'week' : 'month')}
                className="shrink-0 rounded-full bg-white/20 px-3 py-1 text-xs font-bold"
              >
                {period === 'day' ? 'Jour' : period === 'week' ? 'Semaine' : 'Mois'} ⇅
              </button>
            </div>
            <div className="mt-1 flex items-center gap-2">
              <p className="text-[38px] leading-tight font-extrabold">
                <Money value={t.result} sign />
              </p>
              <button aria-label="Lire à voix haute" onClick={() => speak(`Résultat ${periodLabel} : ${t.result < 0 ? 'moins ' : ''}${Math.abs(t.result)} francs. Solde : ${bal} francs.`)} className="opacity-80">
                <IVolume width={20} />
              </button>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <div className="rounded-2xl bg-white/12 p-3">
                <p className="text-xs opacity-80">Entrées</p>
                <p className="font-extrabold">
                  <Money value={t.in} sign />
                </p>
              </div>
              <div className="rounded-2xl bg-white/12 p-3">
                <p className="text-xs opacity-80">Sorties</p>
                <p className="font-extrabold">
                  <Money value={-t.out} sign />
                </p>
              </div>
            </div>
            {sp && (
              <div className="mt-3 flex flex-wrap justify-between gap-1 border-t border-white/20 pt-3 text-sm">
                <span>
                  Solde : <b><Money value={bal} /></b>
                </span>
                {(t.ownerOut > 0 || t.ownerIn > 0) && (
                  <span className="opacity-90">
                    {sp.type === 'perso' ? 'Reçu des entreprises' : 'Retraits du propriétaire'} : <Money value={sp.type === 'perso' ? t.ownerIn : t.ownerOut} />
                  </span>
                )}
              </div>
            )}
          </div>

          {sp ? <BudgetCard key={sp.id} space={sp} /> : <BudgetOverview />}

          {filter === 'all' && spaces.length > 1 && (
            <Card className="mt-4 p-4">
              <p className="mb-3 text-sm font-bold">Part de chaque espace dans les entrées du mois</p>
              <div className="flex h-3 overflow-hidden rounded-full bg-bg">
                {shares.list.map(({ s, t }) => (shares.totalIn > 0 && t.in > 0 ? <span key={s.id} style={{ width: `${(t.in / shares.totalIn) * 100}%`, background: s.color }} /> : null))}
              </div>
              <div className="mt-3 space-y-1.5">
                {shares.list.map(({ s, t }) => (
                  <div key={s.id} className="flex items-center gap-2 text-sm">
                    <SpaceDot space={s} />
                    <span className="flex-1">{s.name}</span>
                    <span className="text-muted">{shares.totalIn ? Math.round((t.in / shares.totalIn) * 100) : 0} %</span>
                    <span className={cx('w-24 text-right font-bold', t.result >= 0 ? 'text-in' : 'text-out')}>{hidden ? '•••' : money(t.result, { sign: true })}</span>
                  </div>
                ))}
              </div>
            </Card>
          )}

          <div className="mt-5 mb-2 flex items-center justify-between">
            <h2 className="font-extrabold">Aujourd’hui</h2>
            <button onClick={() => nav('/historique')} className="text-sm font-bold text-brand">
              Tout voir
            </button>
          </div>
          <Card className="divide-y divide-line overflow-hidden">
            {todays.length ? todays.map((o) => <OpRow key={o.id} op={o} onClick={() => setOpenOp(o.id)} />) : <p className="px-4 py-6 text-center text-muted">Rien de noté aujourd’hui.</p>}
          </Card>
        </>
      )}
      <OpSheet id={openOp} onClose={() => setOpenOp(null)} />
    </div>
  )
}
