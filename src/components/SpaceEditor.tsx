import { useState } from 'react'
import { ALL_PAYMENTS, PAYMENT_LABELS } from '../lib/format'
import { SPACE_COLORS } from '../lib/db'
import type { PaymentType, Space } from '../lib/types'
import { Button, cx, Field, inputCls, Sheet } from './ui'

const ICONS = ['🏪', '🧵', '🍲', '🚕', '🐔', '💇', '📱', '🛠️', '🌾', '💼']

export function SpaceEditor({ open, onClose, initial, onSave, title }: { open: boolean; onClose: () => void; initial?: Partial<Space>; onSave: (s: Partial<Space>) => void; title: string }) {
  const [name, setName] = useState(initial?.name ?? '')
  const [description, setDescription] = useState(initial?.description ?? '')
  const [nick, setNick] = useState((initial?.nicknames ?? []).join(', '))
  const [color, setColor] = useState(initial?.color ?? SPACE_COLORS[1])
  const [icon, setIcon] = useState(initial?.icon ?? '🏪')
  const [pms, setPms] = useState<{ type: PaymentType; initialBalance: number }[]>(initial?.paymentMethods ?? [{ type: 'cash', initialBalance: 0 }, { type: 'wave', initialBalance: 0 }])
  const isPerso = initial?.type === 'perso'
  const toggle = (t: PaymentType) => setPms((l) => (l.find((p) => p.type === t) ? l.filter((p) => p.type !== t) : [...l, { type: t, initialBalance: 0 }]))
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <div className="space-y-4">
        {!isPerso && (
          <>
            <Field label="Nom court" hint="C’est ce nom qui apparaît partout. Ex. : Boutique">
              <input value={name} onChange={(e) => setName(e.target.value)} className={inputCls} placeholder="Boutique" />
            </Field>
            <Field label="Activité">
              <input value={description} onChange={(e) => setDescription(e.target.value)} className={inputCls} placeholder="Boutique de tissus" />
            </Field>
            <Field label="Surnoms" hint="Les mots que vous utilisez en parlant, séparés par des virgules.">
              <input value={nick} onChange={(e) => setNick(e.target.value)} className={inputCls} placeholder="la boutique, A" />
            </Field>
            <div>
              <span className="mb-1.5 block text-sm font-bold">Icône et couleur</span>
              <div className="flex flex-wrap gap-2">
                {ICONS.map((i) => (
                  <button key={i} onClick={() => setIcon(i)} className={cx('grid size-10 place-items-center rounded-xl border text-lg', icon === i ? 'border-brand bg-brand-soft' : 'border-line')}>
                    {i}
                  </button>
                ))}
              </div>
              <div className="mt-2 flex gap-2">
                {SPACE_COLORS.map((c) => (
                  <button key={c} aria-label={c} onClick={() => setColor(c)} className={cx('size-8 rounded-full', color === c && 'ring-2 ring-ink ring-offset-2')} style={{ background: c }} />
                ))}
              </div>
            </div>
          </>
        )}
        <div>
          <span className="mb-1.5 block text-sm font-bold">Moyens de paiement</span>
          <div className="grid grid-cols-2 gap-2">
            {ALL_PAYMENTS.map((p) => (
              <button key={p} onClick={() => toggle(p)} className={cx('rounded-xl border px-3 py-2.5 text-left text-[15px] font-bold', pms.find((x) => x.type === p) ? 'border-brand bg-brand-soft text-brand' : 'border-line')}>
                {pms.find((x) => x.type === p) ? '✓ ' : ''}
                {PAYMENT_LABELS[p]}
              </button>
            ))}
          </div>
        </div>
        {pms.length > 0 && (
          <div>
            <span className="mb-1.5 block text-sm font-bold">Solde de départ (facultatif)</span>
            <div className="space-y-2">
              {pms.map((p) => (
                <div key={p.type} className="flex items-center gap-2">
                  <span className="w-32 text-sm">{PAYMENT_LABELS[p.type]}</span>
                  <input
                    inputMode="numeric"
                    value={p.initialBalance || ''}
                    onChange={(e) => setPms((l) => l.map((x) => (x.type === p.type ? { ...x, initialBalance: Number(e.target.value.replace(/\D/g, '')) || 0 } : x)))}
                    className={cx(inputCls, 'h-10')}
                    placeholder="0"
                  />
                  <span className="text-sm text-muted">F</span>
                </div>
              ))}
            </div>
          </div>
        )}
        <Button
          className="w-full"
          disabled={!isPerso && !name.trim()}
          onClick={() =>
            onSave({
              name: isPerso ? initial?.name ?? 'Perso' : name.trim(),
              description: description.trim(),
              nicknames: nick.split(',').map((s) => s.trim()).filter(Boolean),
              color,
              icon,
              paymentMethods: pms.length ? pms : [{ type: 'cash', initialBalance: 0 }],
            })
          }
        >
          Enregistrer
        </Button>
      </div>
    </Sheet>
  )
}
