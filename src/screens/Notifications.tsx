import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../lib/store'
import { db } from '../lib/db'
import { categoryAverage, periodRange, totals, valid } from '../lib/ops'
import { money, monthName, todayISO, num, addDays } from '../lib/format'
import { BackHeader, Button, Card } from '../components/ui'
import { IBell, IWifiOff } from '../components/icons'
import type { Reminder } from '../lib/types'
import { budgetAdvice, budgetState } from '../lib/budget'

export interface Notif {
  id: string
  type: 'evening' | 'negative' | 'unusual' | 'reminder' | 'pending' | 'budget'
  title: string
  body: string
  action?: { label: string; to?: string; composer?: boolean }
}

export function nextDue(r: Reminder, today = todayISO()): string {
  const [y, m, d] = today.split('-').map(Number)
  const clamp = (yy: number, mm: number) => Math.min(r.dueDay, new Date(yy, mm, 0).getDate())
  let due = `${y}-${String(m).padStart(2, '0')}-${String(clamp(y, m)).padStart(2, '0')}`
  if (Number(due.slice(8)) < d) {
    const ny = m === 12 ? y + 1 : y
    const nm = m === 12 ? 1 : m + 1
    due = `${ny}-${String(nm).padStart(2, '0')}-${String(clamp(ny, nm)).padStart(2, '0')}`
  }
  return due
}

/** Notifications calculées à partir des données (bilan du soir, alertes, rappels) */
export function useNotifications(): Notif[] {
  const { ops, spaces, settings, pendingCount } = useApp()
  const reminders = useLiveQuery(() => db.reminders.toArray(), [], [])
  return useMemo(() => {
    const out: Notif[] = []
    const today = todayISO()
    const now = new Date()
    const hhmm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    if (pendingCount > 0) out.push({ id: 'pending', type: 'pending', title: `${pendingCount} note${pendingCount > 1 ? 's' : ''} vocale${pendingCount > 1 ? 's' : ''} en attente`, body: 'Enregistrée(s) sans connexion. Écoutez et notez l’opération.' })
    if (settings.dailyReminder && hhmm >= settings.eveningHour) {
      const parts = spaces.map((s) => ({ s, t: totals(ops, s.id, today, today) })).filter((x) => x.t.in || x.t.out)
      out.push({
        id: 'evening-' + today,
        type: 'evening',
        title: parts.length ? `Aujourd’hui : ${parts.map((x) => `${x.s.name} ${money(x.t.result, { sign: true })}`).join(', ')}.` : 'As-tu noté tes opérations du jour ?',
        body: parts.length ? 'Vous avez oublié une vente ou une dépense ?' : 'Rien n’est encore noté aujourd’hui.',
        action: { label: 'Ajouter une opération', composer: true },
      })
    }
    if (settings.alerts) {
      const [from, to] = periodRange('month', today)
      for (const s of spaces) {
        if (s.type !== 'business') continue
        const t = totals(ops, s.id, from, to)
        if (t.result < 0) out.push({ id: 'neg-' + s.id, type: 'negative', title: `${s.name} est dans le rouge ce mois`, body: `${money(t.result, { sign: true })} en ${monthName(Number(today.slice(5, 7)) - 1)}.`, action: { label: 'Demander un conseil', to: '/conseils' } })
      }
      // Budget mensuel : prévenir quand on va trop vite, quand le budget ne tiendra pas, ou quand il est dépassé
      for (const s of spaces) {
        const b = budgetState(ops, s, today)
        if (!b || b.status === 'ok') continue
        const titles = {
          watch: `Budget ${s.name} : attention au rythme`,
          danger: `Budget ${s.name} : il ne tiendra pas jusqu’à la fin du mois`,
          over: `Budget ${s.name} dépassé`,
        }
        const first = b.status === 'danger' ? `Budget vide vers le ${b.runOutDay}, il restera ${b.daysInMonth - b.runOutDay!} jours.` : b.status === 'over' ? `Dépassé de ${money(-b.left)}, encore ${b.daysLeft} jours.` : `${b.pct} % déjà dépensé, il reste ${money(b.left)}.`
        out.push({
          // un identifiant par étape et par mois : une seule notification système par étape
          id: `budget-${s.id}-${today.slice(0, 7)}-${b.status}`,
          type: 'budget',
          title: titles[b.status],
          body: `${first} ${budgetAdvice(b).find((a) => /ne dépassez pas|pas plus de|indispensable/.test(a)) ?? ''}`.trim(),
          action: { label: 'Demander un conseil', to: '/conseils' },
        })
      }
      const recent = valid(ops).filter((o) => o.kind === 'out' && o.date >= addDays(today, -2))
      for (const o of recent) {
        const avg = categoryAverage(ops, o.spaceId, o.category, o.id)
        if (avg > 0 && o.amount >= 2 * avg) out.push({ id: 'unusual-' + o.id, type: 'unusual', title: 'Dépense inhabituelle', body: `${o.description} : ${money(o.amount)}, ${Math.round(o.amount / avg) >= 2 ? 'deux fois' : ''} plus que d’habitude.` })
      }
    }
    for (const r of reminders) {
      if (!r.active) continue
      const due = nextDue(r, today)
      const notifyFrom = addDays(due, -r.notifyDays)
      if (today >= notifyFrom && today <= due) {
        const days = Math.round((new Date(due + 'T12:00').getTime() - new Date(today + 'T12:00').getTime()) / 86400000)
        const sp = spaces.find((s) => s.id === r.spaceId)
        out.push({ id: 'rem-' + r.id + due, type: 'reminder', title: `${r.name}${sp ? ` (${sp.name})` : ''} ${days === 0 ? 'aujourd’hui' : days === 1 ? 'demain' : `dans ${days} jours`}`, body: `${num(r.amount)} F, le ${Number(due.slice(8))}.`, action: { label: 'Voir mes rappels de paiement', to: '/rappels' } })
      }
    }
    return out
  }, [ops, spaces, settings, pendingCount, reminders])
}

const ICON: Record<Notif['type'], string> = { evening: '🌙', negative: '⚠️', unusual: '📈', reminder: '📅', pending: '⏳', budget: '🎯' }

export default function Notifications() {
  const notifs = useNotifications()
  const { openComposer, online } = useApp()
  const pending = useLiveQuery(() => db.pending.toArray(), [], [])
  return (
    <div className="mx-auto min-h-full max-w-md pb-8">
      <BackHeader title="Notifications" />
      <div className="space-y-3 px-4">
        {!online && (
          <div className="flex items-center gap-2 rounded-xl bg-[#eceef6] px-3 py-2.5 text-sm text-[#3b4a7a]">
            <IWifiOff width={16} /> Hors connexion : vos opérations restent enregistrées sur le téléphone.
          </div>
        )}
        {pending.map((p) => (
          <Card key={p.id} className="p-4">
            <p className="font-bold">⏳ Note vocale du {new Date(p.createdAt).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}</p>
            {p.audio && <AudioNote blob={p.audio} />}
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button variant="secondary" onClick={() => db.pending.delete(p.id!)}>
                Supprimer
              </Button>
              <Button
                onClick={async () => {
                  await db.pending.delete(p.id!)
                  openComposer('')
                }}
              >
                Écrire la phrase
              </Button>
            </div>
          </Card>
        ))}
        {notifs.filter((n) => n.type !== 'pending').length === 0 && pending.length === 0 && (
          <div className="py-16 text-center text-muted">
            <IBell className="mx-auto mb-2" />
            Aucune notification pour l’instant.
          </div>
        )}
        {notifs
          .filter((n) => n.type !== 'pending')
          .map((n) =>
            n.type === 'evening' ? (
              <div key={n.id} className="rounded-2xl bg-brand p-4 text-white">
                <p className="flex justify-between text-xs font-extrabold tracking-wider opacity-90">
                  <span>BILAN DU SOIR</span>
                </p>
                <p className="mt-1 text-lg font-extrabold">{n.title}</p>
                <p className="opacity-90">{n.body}</p>
                <button onClick={() => openComposer()} className="mt-3 rounded-xl bg-white px-4 py-2 font-bold text-brand">
                  {n.action?.label}
                </button>
              </div>
            ) : (
              <Card key={n.id} className="flex gap-3 p-4">
                <span className="text-xl">{ICON[n.type]}</span>
                <div>
                  <p className="font-extrabold">{n.title}</p>
                  <p className="text-[15px] text-muted">{n.body}</p>
                  {n.action?.to && (
                    <Link to={n.action.to} className="mt-1 inline-block font-bold text-brand">
                      {n.action.label}
                    </Link>
                  )}
                </div>
              </Card>
            ),
          )}
      </div>
    </div>
  )
}

function AudioNote({ blob }: { blob: Blob }) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    const u = URL.createObjectURL(blob)
    setUrl(u)
    return () => URL.revokeObjectURL(u)
  }, [blob])
  return <audio controls className="mt-2 w-full" src={url} />
}
