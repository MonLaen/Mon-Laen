import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../lib/store'
import { db } from '../lib/db'
import { advise } from '../lib/advisor'
import { totals, periodRange } from '../lib/ops'
import { monthName, todayISO } from '../lib/format'
import { useVoice } from '../lib/voice'
import { BackHeader, Button, Card, Chips, cx, Money } from '../components/ui'
import { IBulb, ICheck, IMic, ISend } from '../components/icons'

export const FREE_ANSWERS = 5
const SUGGESTED = ['Mon budget va-t-il tenir jusqu’à la fin du mois ?', 'Pourquoi cet espace perd de l’argent ce mois-ci ?', 'Puis-je agrandir mon activité ?', 'Combien épargner par mois ?']

export default function Advisor() {
  const { ops, spaces, profile } = useApp()
  const nav = useNavigate()
  const [spaceId, setSpaceId] = useState<string>(spaces[1]?.id ?? spaces[0]?.id ?? 'all')
  const [q, setQ] = useState('')
  const asked = useLiveQuery(() => db.advisor.orderBy('at').toArray(), [], [])
  const v = useVoice()
  const bottom = useRef<HTMLDivElement>(null)
  const pro = profile?.plan === 'pro'
  const left = Math.max(0, FREE_ANSWERS - asked.length)
  const sid = spaceId === 'all' ? null : spaceId
  const sp = spaces.find((s) => s.id === sid)
  const [from, to] = periodRange('month')
  const t = totals(ops, sid, from, to)
  const thread = asked.filter((a) => a.spaceId === spaceId)

  useEffect(() => {
    if (v.transcript) setQ(v.transcript)
  }, [v.transcript])
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' })
  }, [thread.length])

  const ask = async (question: string) => {
    if (!question.trim()) return
    if (!pro && left <= 0) return nav('/pro')
    const answer = advise(question, ops, spaces, sid)
    await db.advisor.add({ spaceId, question: question.trim(), answer, at: new Date().toISOString() })
    setQ('')
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between px-4 pt-4">
        <h1 className="text-2xl font-extrabold">Conseiller</h1>
        {!pro && <span className="rounded-full bg-warn-soft px-3 py-1 text-sm font-bold text-warn">{left} réponse{left > 1 ? 's' : ''} gratuite{left > 1 ? 's' : ''}</span>}
      </div>
      <div className="px-4 pt-3">
        <Chips items={[...spaces.map((s) => ({ id: s.id, label: s.name, color: s.color })), { id: 'all', label: 'Tout' }]} value={spaceId} onChange={setSpaceId} />
      </div>
      <div className="flex-1 overflow-y-auto px-4 pb-4">
        <div className="mt-3 flex justify-between rounded-xl bg-white px-4 py-2.5 text-sm">
          <span className="text-muted">
            {sp?.name ?? 'Tout'} · {monthName(Number(todayISO().slice(5, 7)) - 1)}
          </span>
          <Money value={t.result} sign className={cx('font-extrabold', t.result >= 0 ? 'text-in' : 'text-out')} />
        </div>
        {thread.length === 0 && (
          <div className="mt-6 text-center text-muted">
            <span className="mx-auto mb-2 grid size-12 place-items-center rounded-2xl bg-brand-soft text-brand">
              <IBulb />
            </span>
            Posez une question sur votre argent. La réponse s’appuie sur vos vrais chiffres.
          </div>
        )}
        {thread.map((a) => (
          <div key={a.id}>
            <div className="mt-4 ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-md bg-ink px-4 py-3 text-white">{a.question}</div>
            <Card className="mt-3 p-4 text-[15px] whitespace-pre-line">{a.answer}</Card>
          </div>
        ))}
        <div className="mt-4 flex flex-wrap gap-2">
          {SUGGESTED.map((s) => (
            <button key={s} onClick={() => ask(s)} className="rounded-full border border-line bg-white px-3 py-2 text-sm">
              {s}
            </button>
          ))}
        </div>
        <div ref={bottom} />
      </div>
      <div className="border-t border-line bg-bg px-4 pt-2 pb-2">
        <div className="flex items-end gap-2">
          <input value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ask(q)} placeholder="Posez votre question…" className="h-13 flex-1 rounded-2xl border border-line bg-white px-4 outline-none focus:border-brand" />
          {q.trim() ? (
            <button aria-label="Envoyer" onClick={() => ask(q)} className="grid size-13 place-items-center rounded-full bg-brand text-white">
              <ISend />
            </button>
          ) : (
            <button
              aria-label="Maintenir pour parler"
              onPointerDown={() => v.start()}
              onPointerUp={() => v.stop()}
              onPointerLeave={() => v.listening && v.stop()}
              className={cx('grid size-13 touch-none place-items-center rounded-full text-white', v.listening ? 'bg-out' : 'bg-brand')}
            >
              <IMic />
            </button>
          )}
        </div>
        {v.error && <p className="mt-1 text-xs text-out">{v.error}</p>}
        <p className="mt-1.5 text-center text-[11px] leading-tight text-muted">Conseils généraux calculés sur vos chiffres. Ils ne remplacent pas un comptable ou un conseiller agréé.</p>
      </div>
    </div>
  )
}

export function Pro() {
  const nav = useNavigate()
  const [pay, setPay] = useState('Wave')
  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col bg-bg pb-6">
      <BackHeader close />
      <div className="flex-1 px-5">
        <span className="grid size-14 place-items-center rounded-2xl bg-brand-soft text-brand">
          <IBulb width={28} height={28} />
        </span>
        <h1 className="mt-4 text-[26px] leading-tight font-extrabold">Vos {FREE_ANSWERS} conseils gratuits sont utilisés</h1>
        <p className="mt-2 text-muted">Passez à Pro pour continuer à poser vos questions sur votre argent perso et vos entreprises. Le reste de l’app reste gratuit.</p>
        <Card className="mt-5 border-2 border-brand p-4">
          <div className="flex items-baseline justify-between">
            <span className="text-lg font-extrabold">Pro</span>
            <span className="font-extrabold">1 500 à 2 500 F / mois</span>
          </div>
          <ul className="mt-3 space-y-2 text-[15px]">
            {['Conseils illimités, à l’écrit ou à la voix', 'Rappels et alertes illimités', 'Jusqu’à 5 entreprises', 'Ardoise, lecture des SMS, exports Excel'].map((x) => (
              <li key={x} className="flex gap-2">
                <ICheck width={18} className="mt-0.5 shrink-0 text-brand" />
                {x}
              </li>
            ))}
          </ul>
        </Card>
        <p className="mt-5 mb-2 text-sm font-bold">Payer avec</p>
        <div className="grid grid-cols-3 gap-2">
          {['Wave', 'Orange Money', 'MTN MoMo'].map((p) => (
            <Button key={p} variant={pay === p ? 'primary' : 'secondary'} className="px-1 text-sm" onClick={() => setPay(p)}>
              {p}
            </Button>
          ))}
        </div>
        <p className="mt-4 rounded-xl bg-warn-soft px-3 py-2 text-sm text-warn">L’offre Pro arrive avec la V2. Le paiement n’est pas encore actif : rien ne vous sera prélevé.</p>
      </div>
      <div className="space-y-2 px-5 pt-4">
        <Button className="w-full" disabled>
          Passer à Pro
        </Button>
        <Button variant="ghost" className="w-full" onClick={() => nav(-1)}>
          Plus tard
        </Button>
      </div>
    </div>
  )
}
