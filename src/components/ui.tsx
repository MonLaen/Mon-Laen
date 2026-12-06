import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { money } from '../lib/format'
import { useApp } from '../lib/store'
import type { Operation, Space } from '../lib/types'
import { PAYMENT_LABELS, timeOf } from '../lib/format'

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(' ')
}

export function Logo({ size = 'md' }: { size?: 'sm' | 'md' | 'lg' }) {
  const fs = size === 'lg' ? 'text-4xl' : size === 'sm' ? 'text-base' : 'text-xl'
  return (
    <span className={cx('inline-flex items-center rounded-xl bg-[#111814] px-2.5 py-1 font-extrabold tracking-tight', fs)}>
      <span className="text-[#2ecc71]">mon</span>
      <span className="ml-1 text-white">
        l<span className="border-b-2 border-gold">aen</span>
      </span>
    </span>
  )
}

export function Button({ variant = 'primary', className, ...p }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'secondary' | 'ghost' | 'danger' }) {
  const v = {
    primary: 'bg-brand text-white active:bg-brand-dark disabled:opacity-40',
    secondary: 'bg-white text-ink border border-line active:bg-bg disabled:opacity-40',
    ghost: 'text-brand font-bold',
    danger: 'bg-white text-out border border-out/40',
  }[variant]
  return <button {...p} className={cx('h-13 min-h-12 rounded-2xl px-4 text-[16px] font-bold transition', v, className)} />
}

export function Card({ children, className, onClick }: { children: ReactNode; className?: string; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={cx('rounded-2xl border border-line bg-white', onClick && 'cursor-pointer active:bg-bg', className)}>
      {children}
    </div>
  )
}

export function BackHeader({ title, subtitle, right, onBack, close }: { title?: string; subtitle?: string; right?: ReactNode; onBack?: () => void; close?: boolean }) {
  const nav = useNavigate()
  return (
    <div className="flex items-center gap-3 px-4 pt-4 pb-2">
      <button aria-label={close ? 'Fermer' : 'Retour'} onClick={onBack ?? (() => nav(-1))} className="grid size-10 shrink-0 place-items-center rounded-xl border border-line bg-white text-lg">
        {close ? '✕' : '‹'}
      </button>
      <div className="min-w-0 flex-1">
        {title && <h1 className="truncate text-xl font-extrabold">{title}</h1>}
        {subtitle && <p className="truncate text-sm text-muted">{subtitle}</p>}
      </div>
      {right}
    </div>
  )
}

export function Money({ value, sign, unit = 'F', className }: { value: number; sign?: boolean; unit?: 'F' | 'FCFA'; className?: string }) {
  const { hidden } = useApp()
  return <span className={cx('tabular whitespace-nowrap', className)}>{money(value, { sign, unit, hidden })}</span>
}

export function SpaceDot({ space, size = 10 }: { space?: Space; size?: number }) {
  return <span className="inline-block shrink-0 rounded-full" style={{ width: size, height: size, background: space?.color ?? '#999' }} />
}

export function Chips<T extends string>({ items, value, onChange }: { items: { id: T; label: string; color?: string }[]; value: T; onChange: (v: T) => void }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
      {items.map((it) => (
        <button
          key={it.id}
          onClick={() => onChange(it.id)}
          className={cx('flex h-10 shrink-0 items-center gap-2 rounded-full border px-4 text-[15px] font-bold transition', value === it.id ? 'border-ink bg-ink text-white' : 'border-line bg-white text-ink')}
        >
          {it.color && value !== it.id && <span className="size-2 rounded-full" style={{ background: it.color }} />}
          {it.label}
        </button>
      ))}
    </div>
  )
}

export function SpaceChips({ withAll = true }: { withAll?: boolean }) {
  const { spaces, filter, setFilter } = useApp()
  const items = [...(withAll ? [{ id: 'all', label: 'Tout' }] : []), ...spaces.map((s) => ({ id: s.id, label: s.name, color: s.color }))]
  return <Chips items={items} value={filter} onChange={setFilter} />
}

const SOURCE_LABEL = { text: 'écrit', voice: 'vocal', manual: 'formulaire', sms: 'SMS' }

export function OpRow({ op, showSource, onClick }: { op: Operation; showSource?: boolean; onClick?: () => void }) {
  const { spaceById } = useApp()
  const sp = spaceById(op.spaceId)
  const to = spaceById(op.toSpaceId)
  const icon = op.kind === 'in' ? '+' : op.kind === 'out' ? '−' : '↔'
  const iconCls = op.kind === 'in' ? 'bg-brand-soft text-in' : op.kind === 'out' ? 'bg-out-soft text-out' : 'bg-[#eceef6] text-[#3b4a7a]'
  const meta = op.kind === 'transfer' ? `${sp?.name} → ${to?.name}` : `${sp?.name} · ${PAYMENT_LABELS[op.payment]}`
  return (
    <button onClick={onClick} className={cx('flex w-full items-center gap-3 px-4 py-3 text-left', op.status === 'cancelled' && 'opacity-45')}>
      <span className={cx('grid size-10 shrink-0 place-items-center rounded-xl text-lg font-extrabold', iconCls)}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className={cx('block truncate font-bold', op.status === 'cancelled' && 'line-through')}>{op.description}</span>
        <span className="flex items-center gap-1.5 truncate text-[13px] text-muted">
          <SpaceDot space={sp} size={8} />
          {meta} · {showSource ? SOURCE_LABEL[op.source] : timeOf(op.createdAt)}
        </span>
      </span>
      <Money value={op.kind === 'out' ? -op.amount : op.amount} sign={op.kind !== 'transfer'} className={cx('font-extrabold', op.kind === 'in' ? 'text-in' : op.kind === 'out' ? 'text-out' : 'text-ink')} />
    </button>
  )
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="px-4 py-8 text-center text-muted">{children}</p>
}

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label?: string }) {
  return (
    <button role="switch" aria-checked={on} aria-label={label} onClick={() => onChange(!on)} className={cx('relative h-7 w-12 shrink-0 rounded-full transition', on ? 'bg-brand' : 'bg-[#cfd2cf]')}>
      <span className={cx('absolute top-0.5 size-6 rounded-full bg-white shadow transition-all', on ? 'left-[22px]' : 'left-0.5')} />
    </button>
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-bold">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  )
}

export const inputCls = 'h-12 w-full rounded-xl border border-line bg-white px-3 text-[16px] outline-none focus:border-brand focus:ring-2 focus:ring-brand/20'

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title?: string; children: ReactNode }) {
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40" onClick={onClose}>
      <div className="animate-up safe-bottom max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5" onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-extrabold">{title}</h2>
          <button onClick={onClose} aria-label="Fermer" className="grid size-9 place-items-center rounded-xl border border-line">
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}
