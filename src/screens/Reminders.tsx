import { useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../lib/store'
import { db } from '../lib/db'
import { FIXED_EXPENSES } from '../lib/categories'
import { num, uid, addDays, monthName } from '../lib/format'
import type { Reminder } from '../lib/types'
import { BackHeader, Button, Card, Chips, cx, Field, inputCls, Sheet, Toggle } from '../components/ui'
import { IBell } from '../components/icons'
import { nextDue } from './Notifications'

const FREE_REMINDERS = 3
const shortDate = (iso: string) => `${Number(iso.slice(8))} ${monthName(Number(iso.slice(5, 7)) - 1).slice(0, 4).replace(/\.$/, '')}.`

export default function Reminders() {
  const { spaces, profile, showToast } = useApp()
  const [spaceId, setSpaceId] = useState(spaces.find((s) => s.type === 'business')?.id ?? spaces[0]?.id)
  const all = useLiveQuery(() => db.reminders.toArray(), [], [])
  const sp = spaces.find((s) => s.id === spaceId)
  const list = all.filter((r) => r.spaceId === spaceId)
  const [draft, setDraft] = useState<{ name: string; custom: boolean } | null>(null)
  const [edit, setEdit] = useState<Reminder | null>(null)
  const [amount, setAmount] = useState('')
  const [day, setDay] = useState('5')
  const [notify, setNotify] = useState<1 | 3 | 7>(3)
  const [name, setName] = useState('')
  const limitReached = profile?.plan !== 'pro' && all.length >= FREE_REMINDERS
  const suggestions = (sp?.type === 'perso' ? FIXED_EXPENSES.perso : FIXED_EXPENSES.business).filter((n) => !list.find((r) => r.name === n))

  const open = (n: string, custom: boolean) => {
    if (limitReached) return showToast(`Offre gratuite : ${FREE_REMINDERS} rappels de paiement`)
    setDraft({ name: n, custom })
    setName(n)
    setAmount('')
    setDay('5')
    setNotify(3)
  }
  const openEdit = (r: Reminder) => {
    setEdit(r)
    setName(r.name)
    setAmount(String(r.amount))
    setDay(String(r.dueDay))
    setNotify(r.notifyDays)
  }
  const save = async () => {
    if (edit) {
      await db.reminders.update(edit.id, { name: name.trim(), amount: Number(amount), dueDay: Number(day), notifyDays: notify })
      setEdit(null)
    } else if (draft && spaceId) {
      await db.reminders.add({ id: uid(), spaceId, name: name.trim(), amount: Number(amount), dueDay: Number(day), notifyDays: notify, active: true, custom: draft.custom, createdAt: new Date().toISOString() })
      setDraft(null)
    }
    showToast('Rappel enregistré')
  }

  return (
    <div className="mx-auto min-h-full max-w-md pb-8">
      <BackHeader title="Rappels de paiement" subtitle="On vous prévient avant chaque échéance" />
      <div className="px-4">
        <Chips items={spaces.map((s) => ({ id: s.id, label: s.name, color: s.color }))} value={spaceId ?? ''} onChange={setSpaceId} />
        <p className="mt-5 mb-2 text-xs font-extrabold tracking-wider text-muted">MES RAPPELS · {sp?.name.toUpperCase()}</p>
        {!list.length && <p className="rounded-2xl border border-dashed border-line px-4 py-6 text-center text-muted">Aucun rappel pour cet espace.</p>}
        <div className="space-y-2">
          {list.map((r) => {
            const due = nextDue(r)
            return (
              <Card key={r.id} className="flex items-center gap-3 p-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-brand-soft text-brand">
                  <IBell width={18} />
                </span>
                <button className="min-w-0 flex-1 text-left" onClick={() => openEdit(r)}>
                  <span className="block font-extrabold">{r.name}</span>
                  <span className="block text-sm text-muted">
                    À payer le {r.dueDay} de chaque mois · rappel {r.notifyDays === 1 ? 'la veille' : `${r.notifyDays} j avant`}
                  </span>
                  <span className="block text-sm font-bold text-brand">Prochain rappel : {shortDate(addDays(due, -r.notifyDays))}</span>
                </button>
                <div className="flex flex-col items-end gap-2">
                  <span className="font-extrabold">{num(r.amount)} F</span>
                  <Toggle on={r.active} onChange={(v) => db.reminders.update(r.id, { active: v })} label="Actif" />
                </div>
              </Card>
            )
          })}
        </div>

        <p className="mt-6 mb-2 text-xs font-extrabold tracking-wider text-muted">DÉPENSES FIXES COURANTES</p>
        <div className="flex flex-wrap gap-2">
          {suggestions.map((n) => (
            <button key={n} onClick={() => open(n, false)} className="rounded-full border border-line bg-white px-3 py-2 text-sm">
              + {n}
            </button>
          ))}
          <button onClick={() => open('', true)} className="rounded-full border border-brand bg-brand-soft px-3 py-2 text-sm font-bold text-brand">
            + Créer mon propre rappel
          </button>
        </div>
        {profile?.plan !== 'pro' && <p className="mt-3 text-sm text-muted">Offre gratuite : {all.length}/{FREE_REMINDERS} rappels utilisés.</p>}
        <p className="mt-4 text-sm text-muted">L’app ne note rien toute seule : elle vous rappelle de payer. Vous notez le paiement quand il est fait.</p>
      </div>

      <Sheet open={!!draft || !!edit} onClose={() => { setDraft(null); setEdit(null) }} title={edit ? 'Modifier le rappel' : 'Nouveau rappel'}>
        <p className="-mt-2 mb-3 text-sm text-muted">{sp?.name}</p>
        <div className="space-y-3">
          <Field label="Nom du rappel">
            <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Cotisation association" />
          </Field>
          <Field label="Montant">
            <div className="flex items-center gap-2">
              <input inputMode="numeric" value={amount ? num(Number(amount)) : ''} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} className={inputCls} placeholder="10 000" />
              <span className="font-bold">FCFA</span>
            </div>
          </Field>
          <Field label="Date limite de paiement">
            <select value={day} onChange={(e) => setDay(e.target.value)} className={inputCls}>
              {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                <option key={d} value={d}>
                  Le {d} de chaque mois
                </option>
              ))}
            </select>
          </Field>
          <div>
            <span className="mb-1.5 block text-sm font-bold">Me rappeler</span>
            <div className="grid grid-cols-3 gap-2">
              {([1, 3, 7] as const).map((n) => (
                <button key={n} onClick={() => setNotify(n)} className={cx('h-11 rounded-xl border text-sm font-bold', notify === n ? 'border-ink bg-white ring-1 ring-ink' : 'border-line')}>
                  {n === 1 ? 'La veille' : `${n} jours avant`}
                </button>
              ))}
            </div>
          </div>
          <Button className="w-full" disabled={!name.trim() || !Number(amount)} onClick={save}>
            {edit ? 'Enregistrer' : 'Ajouter le rappel'}
          </Button>
          {edit && (
            <Button variant="danger" className="w-full" onClick={async () => { await db.reminders.delete(edit.id); setEdit(null) }}>
              Supprimer le rappel
            </Button>
          )}
        </div>
      </Sheet>
    </div>
  )
}
