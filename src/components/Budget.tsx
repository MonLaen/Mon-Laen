import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../lib/store'
import { db } from '../lib/db'
import { budgetAdvice, budgetHeadline, budgetState, type BudgetState, type BudgetStatus } from '../lib/budget'
import { TIPS } from '../lib/advisor'
import { monthName, num, todayISO } from '../lib/format'
import type { Space } from '../lib/types'
import { Button, Card, cx, Field, inputCls, Money, Sheet, SpaceDot } from './ui'

export const STATUS_STYLE: Record<BudgetStatus, { bar: string; text: string; soft: string; icon: string }> = {
  ok: { bar: 'bg-in', text: 'text-in', soft: 'bg-brand-soft', icon: '✅' },
  watch: { bar: 'bg-warn', text: 'text-warn', soft: 'bg-warn-soft', icon: '👀' },
  danger: { bar: 'bg-out', text: 'text-out', soft: 'bg-out-soft', icon: '⚠️' },
  over: { bar: 'bg-out', text: 'text-out', soft: 'bg-out-soft', icon: '🔴' },
}

export async function saveBudget(space: Space, budget: number) {
  await db.spaces.update(space.id, { budget: budget > 0 ? budget : undefined, updatedAt: new Date().toISOString() })
}

/** Barre de progression : part du budget utilisée, avec un repère « où on en est dans le mois » */
export function BudgetBar({ b, className }: { b: BudgetState; className?: string }) {
  return (
    <div className={cx('relative h-3 overflow-hidden rounded-full bg-bg', className)}>
      <span className={cx('absolute inset-y-0 left-0 rounded-full', STATUS_STYLE[b.status].bar)} style={{ width: `${Math.min(100, b.pct)}%` }} />
      <span className="absolute inset-y-0 w-0.5 bg-ink/50" style={{ left: `${b.monthPct}%` }} title="Aujourd’hui" />
    </div>
  )
}

export function BudgetSheet({ space, onClose }: { space: Space | null; onClose: () => void }) {
  const { showToast } = useApp()
  const [value, setValue] = useState(space?.budget ? String(space.budget) : '')
  if (!space) return null
  const amount = Number(value.replace(/\D/g, '')) || 0
  const days = new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate()
  return (
    <Sheet open onClose={onClose} title={`Budget mensuel · ${space.name}`}>
      <div className="space-y-4">
        <p className="text-[15px] text-muted">Le montant que vous vous autorisez à dépenser chaque mois. Chaque dépense ou retrait le fait baisser, et l’app vous prévient si vous allez trop vite.</p>
        <Field label="Montant par mois" hint={amount > 0 ? `Environ ${num(Math.floor(amount / days / 50) * 50)} F par jour.` : 'Exemple : 150 000'}>
          <div className="flex items-center gap-2">
            <input autoFocus inputMode="numeric" value={amount ? num(amount) : ''} onChange={(e) => setValue(e.target.value)} className={inputCls} placeholder="150 000" />
            <span className="font-bold text-muted">F</span>
          </div>
        </Field>
        <Button
          className="w-full"
          disabled={amount <= 0}
          onClick={async () => {
            await saveBudget(space, amount)
            showToast('Budget enregistré')
            onClose()
          }}
        >
          Enregistrer
        </Button>
        {space.budget ? (
          <Button
            variant="ghost"
            className="w-full"
            onClick={async () => {
              await saveBudget(space, 0)
              showToast('Budget retiré')
              onClose()
            }}
          >
            Retirer le budget
          </Button>
        ) : null}
      </div>
    </Sheet>
  )
}

/** Carte budget de l'accueil pour un espace */
export function BudgetCard({ space }: { space: Space }) {
  const { ops, hidden } = useApp()
  const [editing, setEditing] = useState(false)
  const today = todayISO()
  const b = budgetState(ops, space, today)
  const month = monthName(Number(today.slice(5, 7)) - 1)

  if (!b)
    return (
      <>
        <button onClick={() => setEditing(true)} className="mt-4 flex w-full items-center gap-3 rounded-2xl border border-dashed border-brand/40 bg-white p-4 text-left">
          <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-xl">🎯</span>
          <span className="flex-1">
            <span className="block font-extrabold">Fixer un budget mensuel</span>
            <span className="block text-sm text-muted">Suivez ce qu’il vous reste à dépenser jusqu’à la fin du mois.</span>
          </span>
          <span className="text-brand">›</span>
        </button>
        {editing && <BudgetSheet space={space} onClose={() => setEditing(false)} />}
      </>
    )

  const st = STATUS_STYLE[b.status]
  const advice = budgetAdvice(b, TIPS)
  return (
    <Card className="mt-4 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm text-muted">
            Budget de {month} · {space.name}
          </p>
          <p className={cx('mt-0.5 text-2xl font-extrabold', b.left < 0 ? 'text-out' : '')}>
            {b.left < 0 ? 'Dépassé de ' : 'Reste '}
            <Money value={Math.abs(b.left)} />
          </p>
        </div>
        <button onClick={() => setEditing(true)} className="shrink-0 rounded-full border border-line px-3 py-1 text-xs font-bold">
          Modifier
        </button>
      </div>
      <BudgetBar b={b} className="mt-3" />
      <div className="mt-1.5 flex justify-between text-xs text-muted">
        <span>
          Dépensé <Money value={b.spent} /> sur <Money value={b.budget} />
        </span>
        <span>
          {b.daysLeft} jour{b.daysLeft > 1 ? 's' : ''} restant{b.daysLeft > 1 ? 's' : ''}
        </span>
      </div>
      {!hidden && (
        <div className={cx('mt-3 rounded-xl p-3', st.soft)}>
          <p className={cx('font-extrabold', st.text)}>
            {st.icon} {budgetHeadline(b, today)}
          </p>
          <ul className="mt-1.5 space-y-1 text-[15px]">
            {advice.slice(0, 3).map((a) => (
              <li key={a}>• {a}</li>
            ))}
          </ul>
          {b.status !== 'ok' && (
            <Link to="/conseils" className="mt-2 inline-block text-sm font-bold text-brand">
              Demander plus de conseils ›
            </Link>
          )}
        </div>
      )}
      {editing && <BudgetSheet space={space} onClose={() => setEditing(false)} />}
    </Card>
  )
}

/** Vue « Tout » : un résumé par espace qui a un budget */
export function BudgetOverview() {
  const { ops, spaces, setFilter } = useApp()
  const today = todayISO()
  const list = spaces.map((s) => ({ s, b: budgetState(ops, s, today) })).filter((x): x is { s: Space; b: BudgetState } => !!x.b)
  const first = spaces.find((s) => s.type === 'perso') ?? spaces[0]
  if (!list.length) return first ? <BudgetCard space={first} /> : null
  return (
    <Card className="mt-4 p-4">
      <p className="mb-3 text-sm font-bold">Budgets du mois</p>
      <div className="space-y-3">
        {list.map(({ s, b }) => (
          <button key={s.id} onClick={() => setFilter(s.id)} className="block w-full text-left">
            <div className="flex items-center gap-2 text-sm">
              <SpaceDot space={s} />
              <span className="flex-1">{s.name}</span>
              <span className={cx('font-bold', STATUS_STYLE[b.status].text)}>
                {b.left < 0 ? 'Dépassé de ' : 'Reste '}
                <Money value={Math.abs(b.left)} />
              </span>
            </div>
            <BudgetBar b={b} className="mt-1.5 h-2" />
          </button>
        ))}
      </div>
    </Card>
  )
}
