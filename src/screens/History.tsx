import { useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../lib/store'
import { db } from '../lib/db'
import { parseQuestion } from '../lib/parser'
import { cancelOperation, updateOperation } from '../lib/ops'
import { ALL_PAYMENTS, PAYMENT_LABELS, dayLabel, friendlyDate, money, num, stripAccents, todayISO, timeOf } from '../lib/format'
import { categoriesFor } from '../lib/categories'
import type { HistoryEntry, Operation, PaymentType } from '../lib/types'
import { Button, Card, Chips, cx, Empty, Field, inputCls, OpRow, Sheet, SpaceChips } from '../components/ui'
import { ISearch } from '../components/icons'

type KindFilter = 'all' | 'in' | 'out' | 'transfer'

const FIELD_LABELS: Record<string, string> = { amount: 'Montant', kind: 'Sens', spaceId: 'Espace', toSpaceId: 'Vers', payment: 'Moyen de paiement', category: 'Catégorie', date: 'Date', description: 'Description', status: 'Statut' }

export default function History() {
  const { ops, filter, spaceById, hidden } = useApp()
  const [q, setQ] = useState('')
  const [kind, setKind] = useState<KindFilter>('all')
  const [openOp, setOpenOp] = useState<string | null>(null)
  const spaceId = filter === 'all' ? null : filter
  const question = useMemo(() => parseQuestion(q), [q])

  const list = useMemo(() => {
    const nq = stripAccents(q.toLowerCase()).trim()
    return ops
      .filter((o) => !spaceId || o.spaceId === spaceId || o.toSpaceId === spaceId)
      .filter((o) => kind === 'all' || o.kind === kind)
      .filter((o) => {
        if (!nq || question) return true
        const hay = stripAccents([o.description, o.category, o.originalText, spaceById(o.spaceId)?.name, PAYMENT_LABELS[o.payment], String(o.amount), o.party].join(' ').toLowerCase())
        return nq.split(/\s+/).every((w) => hay.includes(w))
      })
      .sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt))
  }, [ops, spaceId, kind, q, question, spaceById])

  const answer = useMemo(() => {
    if (!question) return null
    const match = ops.filter((o) => o.status === 'valid' && o.date >= question.from && o.date <= question.to && (!spaceId || o.spaceId === spaceId) && (!question.kind || o.kind === question.kind) && (!question.category || o.category === question.category) && o.kind !== 'transfer')
    const total = match.reduce((a, o) => a + o.amount, 0)
    const verb = question.kind === 'in' ? 'gagné' : 'dépensé'
    return { total, count: match.length, text: `Vous avez ${verb} ${hidden ? '•••' : money(total)}${question.category ? ` en ${question.category.toLowerCase()}` : ''} ${question.label}${spaceId ? ` (${spaceById(spaceId)?.name})` : ''}, en ${match.length} opération${match.length > 1 ? 's' : ''}.` }
  }, [question, ops, spaceId, hidden, spaceById])

  const groups = useMemo(() => {
    const m = new Map<string, Operation[]>()
    for (const o of list) m.set(o.date, [...(m.get(o.date) ?? []), o])
    return [...m.entries()]
  }, [list])

  return (
    <div className="px-4 pt-4 pb-4">
      <h1 className="text-2xl font-extrabold">Historique</h1>
      <div className="mt-3 flex h-12 items-center gap-2 rounded-xl border border-line bg-white px-3">
        <ISearch width={18} className="text-muted" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ex. : combien en carburant ce mois ?" className="w-full bg-transparent outline-none" />
        {q && <button onClick={() => setQ('')} aria-label="Effacer">✕</button>}
      </div>
      {answer && <div className="mt-3 rounded-xl bg-brand-soft px-4 py-3 font-bold text-brand">{answer.text}</div>}
      <div className="mt-3">
        <SpaceChips />
      </div>
      <div className="mt-2">
        <Chips<KindFilter> items={[{ id: 'all', label: 'Tout' }, { id: 'in', label: 'Entrées' }, { id: 'out', label: 'Sorties' }, { id: 'transfer', label: 'Transferts' }]} value={kind} onChange={setKind} />
      </div>
      {!groups.length && <Empty>Aucune opération.</Empty>}
      {groups.map(([date, items]) => (
        <div key={date}>
          <div className="mt-4 mb-2 flex justify-between text-sm">
            <span className="font-extrabold">{dayLabel(date)}</span>
            <span className="text-muted">
              {items.length} opération{items.length > 1 ? 's' : ''}
            </span>
          </div>
          <Card className="divide-y divide-line overflow-hidden">
            {items.map((o) => (
              <OpRow key={o.id} op={o} showSource onClick={() => setOpenOp(o.id)} />
            ))}
          </Card>
        </div>
      ))}
      <OpSheet id={openOp} onClose={() => setOpenOp(null)} />
    </div>
  )
}

/** Détail d'une opération : modifier, annuler, voir l'historique des modifications */
export function OpSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const { ops, spaces, spaceById, showToast } = useApp()
  const op = ops.find((o) => o.id === id)
  const hist = useLiveQuery<HistoryEntry[], HistoryEntry[]>(() => (id ? db.history.where('opId').equals(id).sortBy('at') : Promise.resolve([] as HistoryEntry[])), [id], [])
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<Partial<Operation>>({})
  if (!op) return null
  const f = { ...op, ...form }
  const save = async () => {
    await updateOperation(op, { ...form, corrected: true })
    setEditing(false)
    setForm({})
    showToast('Modification enregistrée')
  }
  return (
    <Sheet open={!!id} onClose={() => { setEditing(false); setForm({}); onClose() }} title={editing ? 'Modifier l’opération' : 'Détail'}>
      {!editing ? (
        <>
          <p className={cx('text-3xl font-extrabold tabular', op.kind === 'in' ? 'text-in' : op.kind === 'out' ? 'text-out' : '', op.status === 'cancelled' && 'line-through opacity-50')}>
            {op.kind === 'in' ? '+' : op.kind === 'out' ? '−' : ''}
            {num(op.amount)} FCFA
          </p>
          {op.status === 'cancelled' && <p className="mt-1 font-bold text-out">Opération annulée</p>}
          <dl className="mt-3 divide-y divide-line rounded-xl border border-line text-[15px]">
            {[
              ['Description', op.description],
              ['Espace', op.kind === 'transfer' ? `${spaceById(op.spaceId)?.name} → ${spaceById(op.toSpaceId)?.name}` : spaceById(op.spaceId)?.name],
              [op.kind === 'transfer' ? 'Motif' : 'Catégorie', op.category],
              ['Moyen de paiement', PAYMENT_LABELS[op.payment]],
              ['Date', `${friendlyDate(op.date)} · noté à ${timeOf(op.createdAt)}`],
              ['Saisie', { text: 'écrite', voice: 'vocale', manual: 'formulaire', sms: 'SMS' }[op.source]],
              ...(op.originalText ? [['Phrase d’origine', `« ${op.originalText} »`]] : []),
            ].map(([k, v]) => (
              <div key={k} className="flex gap-3 px-3 py-2.5">
                <dt className="w-32 shrink-0 text-muted">{k}</dt>
                <dd className="font-bold">{v}</dd>
              </div>
            ))}
          </dl>
          {hist.length > 0 && (
            <div className="mt-4">
              <p className="mb-1 text-sm font-bold">Historique des modifications</p>
              <ul className="space-y-1 text-sm text-muted">
                {hist.map((h) => (
                  <li key={h.id}>
                    {new Date(h.at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · {FIELD_LABELS[h.field] ?? h.field} : {fmtVal(h.field, h.oldValue, spaceById)} → {fmtVal(h.field, h.newValue, spaceById)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {op.status === 'valid' && (
            <div className="mt-5 grid grid-cols-2 gap-3">
              <Button variant="danger" onClick={async () => { await cancelOperation(op); showToast('Opération annulée') }}>
                Annuler l’opération
              </Button>
              <Button onClick={() => setEditing(true)}>Modifier</Button>
            </div>
          )}
          {op.status === 'cancelled' && (
            <Button variant="secondary" className="mt-5 w-full" onClick={() => updateOperation(op, { status: 'valid' })}>
              Rétablir l’opération
            </Button>
          )}
        </>
      ) : (
        <div className="space-y-3">
          <Field label="Montant (FCFA)">
            <input inputMode="numeric" value={f.amount ? num(f.amount) : ''} onChange={(e) => setForm({ ...form, amount: Number(e.target.value.replace(/\D/g, '')) })} className={inputCls} />
          </Field>
          <Field label={op.kind === 'transfer' ? 'De l’espace' : 'Espace'}>
            <select value={f.spaceId} onChange={(e) => setForm({ ...form, spaceId: e.target.value })} className={inputCls}>
              {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          {op.kind === 'transfer' && (
            <Field label="Vers l’espace">
              <select value={f.toSpaceId} onChange={(e) => setForm({ ...form, toSpaceId: e.target.value })} className={inputCls}>
                {spaces.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
            </Field>
          )}
          <Field label={op.kind === 'transfer' ? 'Motif' : 'Catégorie'}>
            <select value={f.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className={inputCls}>
              {categoriesFor(op.kind).map((c) => <option key={c.name}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Moyen de paiement">
            <select value={f.payment} onChange={(e) => setForm({ ...form, payment: e.target.value as PaymentType })} className={inputCls}>
              {ALL_PAYMENTS.map((p) => <option key={p} value={p}>{PAYMENT_LABELS[p]}</option>)}
            </select>
          </Field>
          <Field label="Date">
            <input type="date" max={todayISO()} value={f.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className={inputCls} />
          </Field>
          <Field label="Description">
            <input value={f.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className={inputCls} />
          </Field>
          <div className="grid grid-cols-2 gap-3 pt-2">
            <Button variant="secondary" onClick={() => { setEditing(false); setForm({}) }}>Annuler</Button>
            <Button disabled={!f.amount || (op.kind === 'transfer' && f.spaceId === f.toSpaceId)} onClick={save}>Enregistrer</Button>
          </div>
        </div>
      )}
    </Sheet>
  )
}

function fmtVal(field: string, v: string, spaceById: (id?: string) => { name: string } | undefined) {
  if (field === 'amount') return num(Number(v)) + ' F'
  if (field === 'spaceId' || field === 'toSpaceId') return spaceById(v)?.name ?? v
  if (field === 'payment') return PAYMENT_LABELS[v as PaymentType] ?? v
  if (field === 'status') return v === 'valid' ? 'valide' : 'annulée'
  if (field === 'corrected') return v
  return v
}
