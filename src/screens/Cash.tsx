import { useEffect, useMemo, useState } from 'react'
import { useLiveQuery } from 'dexie-react-hooks'
import { useApp } from '../lib/store'
import { db } from '../lib/db'
import { cashMovements, openingFor } from '../lib/ops'
import { longDate, money, num, todayISO, dayLabel } from '../lib/format'
import { Button, Card, Chips, cx, inputCls, Money, Sheet } from '../components/ui'

export default function Cash() {
  const { spaces, ops, filter, showToast } = useApp()
  const candidates = spaces.filter((s) => s.type === 'business')
  const list = candidates.length ? candidates : spaces
  const [spaceId, setSpaceId] = useState<string>(() => (list.find((s) => s.id === filter) ?? list[0])?.id ?? '')
  const today = todayISO()
  const sp = spaces.find((s) => s.id === spaceId)
  const day = useLiveQuery(() => db.cash.get(`${spaceId}_${today}`), [spaceId, today])
  const past = useLiveQuery(() => db.cash.where('spaceId').equals(spaceId).filter((c) => !!c.closedAt && c.date < today).reverse().sortBy('date'), [spaceId, today], [])
  const [opening, setOpening] = useState<{ amount: number; confirmed: boolean; suggested: number | null } | null>(null)
  const [openInput, setOpenInput] = useState('')
  const [counted, setCounted] = useState('')
  const [explain, setExplain] = useState('')
  const [explaining, setExplaining] = useState(false)

  useEffect(() => {
    if (!spaceId) return
    openingFor(spaceId, today).then((o) => {
      setOpening(o)
      setOpenInput(o.suggested !== null ? String(o.suggested) : '')
    })
  }, [spaceId, today, day])

  useEffect(() => {
    setCounted(day?.counted !== undefined ? String(day.counted) : '')
    setExplain(day?.explanation ?? '')
  }, [day])

  const mv = useMemo(() => cashMovements(ops, spaceId, today), [ops, spaceId, today])
  if (!sp) return <p className="p-6 text-muted">Ajoutez un espace pour utiliser la caisse.</p>

  const confirmOpening = async () => {
    await db.cash.put({ id: `${spaceId}_${today}`, spaceId, date: today, opening: Number(openInput) || 0 })
    showToast('Fond de caisse confirmé')
  }

  const expected = (day?.opening ?? 0) + mv.ins - mv.outs
  const c = counted === '' ? null : Number(counted)
  const diff = c === null ? null : c - expected
  const closed = !!day?.closedAt

  const close = async () => {
    if (!day || c === null) return
    await db.cash.put({ ...day, counted: c, diff: diff!, explanation: explain || undefined, closedAt: new Date().toISOString() })
    showToast('Journée clôturée')
  }

  return (
    <div className="px-4 pt-4 pb-6">
      <h1 className="text-2xl font-extrabold">Clôture de caisse</h1>
      <p className="text-muted">
        {sp.name} · {longDate(today).toLowerCase()}
      </p>
      {list.length > 1 && (
        <div className="mt-3">
          <Chips items={list.map((s) => ({ id: s.id, label: s.name, color: s.color }))} value={spaceId} onChange={setSpaceId} />
        </div>
      )}

      {opening && !opening.confirmed ? (
        <Card className="mt-4 p-4">
          <p className="text-lg font-extrabold">Fond de caisse ce matin</p>
          <p className="mt-1 text-[15px] text-muted">
            {opening.suggested !== null ? `Combien y a-t-il dans la caisse en ouvrant ? Par défaut, le montant compté à la dernière clôture (${num(opening.suggested)} F).` : 'C’est la première fois : comptez l’argent présent dans la caisse.'}
          </p>
          <div className="mt-3 flex items-center gap-2">
            <input inputMode="numeric" value={openInput ? num(Number(openInput)) : ''} onChange={(e) => setOpenInput(e.target.value.replace(/\D/g, ''))} className={cx(inputCls, 'text-xl font-extrabold')} placeholder="0" />
            <span className="font-bold">F</span>
          </div>
          <Button className="mt-3 w-full" onClick={confirmOpening}>
            Confirmer le fond de caisse
          </Button>
        </Card>
      ) : (
        day && (
          <>
            <Card className="mt-4 divide-y divide-line">
              {[
                ['Ouverture', day.opening, false],
                ['Entrées en espèces', mv.ins, true],
                ['Sorties et retraits', -mv.outs, true],
              ].map(([k, v, s]) => (
                <div key={k as string} className="flex justify-between px-4 py-3">
                  <span className="text-muted">{k}</span>
                  <Money value={v as number} sign={s as boolean} className={cx('font-bold', !!s && (v as number) > 0 && 'text-in', !!s && (v as number) < 0 && 'text-out')} />
                </div>
              ))}
              <div className="flex justify-between px-4 py-3">
                <span className="font-extrabold">Attendu en caisse</span>
                <Money value={expected} className="font-extrabold" />
              </div>
            </Card>

            <p className="mt-5 mb-2 font-extrabold">Combien avez-vous compté ?</p>
            <div className="flex items-center rounded-2xl border-2 border-brand bg-white px-4">
              <input disabled={closed} inputMode="numeric" value={counted ? num(Number(counted)) : ''} onChange={(e) => setCounted(e.target.value.replace(/\D/g, ''))} className="h-14 w-full bg-transparent text-2xl font-extrabold outline-none" placeholder="0" />
              <span className="font-bold text-muted">F</span>
            </div>

            {diff !== null && (
              <div className={cx('mt-4 rounded-2xl border p-4', diff === 0 ? 'border-brand/30 bg-brand-soft' : 'border-[#f0d58a] bg-warn-soft')}>
                <p className="text-sm font-bold">{diff === 0 ? 'Caisse juste' : 'Écart constaté'}</p>
                <p className={cx('text-3xl font-extrabold', diff === 0 ? 'text-in' : 'text-warn')}>{money(diff, { sign: true })}</p>
                <p className="mt-1 text-[15px]">
                  {diff === 0 ? 'Bravo, tout est noté.' : diff < 0 ? 'Il manque de l’argent. Une dépense ou un retrait a peut-être été oublié.' : 'Il y a plus d’argent que prévu. Une vente a peut-être été oubliée.'}
                </p>
                {explain && <p className="mt-2 text-sm italic">« {explain} »</p>}
              </div>
            )}

            {closed ? (
              <div className="mt-5 rounded-2xl bg-brand-soft p-4 text-center font-bold text-brand">
                ✓ Journée clôturée. Demain, le fond de caisse proposé sera {num(day.counted ?? 0)} F.
                <button className="mt-2 block w-full text-sm underline" onClick={() => db.cash.put({ ...day, closedAt: undefined })}>
                  Rouvrir la journée
                </button>
              </div>
            ) : (
              <div className="mt-5 space-y-3">
                {diff !== null && diff !== 0 && (
                  <Button variant="secondary" className="w-full" onClick={() => setExplaining(true)}>
                    Noter l’écart et expliquer
                  </Button>
                )}
                <Button className="w-full" disabled={c === null} onClick={close}>
                  Clôturer la journée
                </Button>
              </div>
            )}
          </>
        )
      )}

      {past.length > 0 && (
        <>
          <h2 className="mt-8 mb-2 font-extrabold">Clôtures précédentes</h2>
          <Card className="divide-y divide-line">
            {past.slice(0, 10).map((p) => (
              <div key={p.id} className="flex items-center justify-between px-4 py-3 text-sm">
                <span>{dayLabel(p.date)}</span>
                <span className="text-muted">compté <Money value={p.counted ?? 0} /></span>
                <span className={cx('w-20 text-right font-bold', (p.diff ?? 0) === 0 ? 'text-in' : 'text-warn')}>{money(p.diff ?? 0, { sign: true })}</span>
              </div>
            ))}
          </Card>
        </>
      )}

      <Sheet open={explaining} onClose={() => setExplaining(false)} title="Expliquer l’écart">
        <textarea autoFocus value={explain} onChange={(e) => setExplain(e.target.value)} className={cx(inputCls, 'h-28 py-2')} placeholder="Ex. : j’ai donné 2 500 F de monnaie à un client" />
        <Button className="mt-3 w-full" onClick={() => setExplaining(false)}>
          OK
        </Button>
      </Sheet>
    </div>
  )
}
