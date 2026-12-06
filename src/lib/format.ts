import type { PaymentType } from './types'

export const PAYMENT_LABELS: Record<PaymentType, string> = {
  cash: 'Espèces',
  wave: 'Wave',
  orange: 'Orange Money',
  mtn: 'MTN MoMo',
  moov: 'Moov Money',
  bank: 'Banque',
}

export const ALL_PAYMENTS: PaymentType[] = ['cash', 'wave', 'orange', 'mtn', 'moov', 'bank']

const nf = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 0 })

/** 5000 -> "5 000" (espace fine insécable remplacée par une espace simple) */
export function num(n: number): string {
  return nf.format(Math.round(n)).replace(/[  ]/g, ' ')
}

export function money(n: number, opts: { sign?: boolean; unit?: 'F' | 'FCFA'; hidden?: boolean } = {}): string {
  const unit = opts.unit ?? 'F'
  if (opts.hidden) return `••• ${unit}`
  const s = opts.sign ? (n > 0 ? '+' : n < 0 ? '−' : '') : n < 0 ? '−' : ''
  return `${s}${num(Math.abs(n))} ${unit}`
}

const UNITS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze', 'treize', 'quatorze', 'quinze', 'seize']
const TENS = ['', 'dix', 'vingt', 'trente', 'quarante', 'cinquante', 'soixante', 'soixante', 'quatre-vingt', 'quatre-vingt']

function below100(n: number): string {
  if (n < 17) return UNITS[n]
  if (n < 20) return 'dix-' + UNITS[n - 10]
  const t = Math.floor(n / 10)
  let u = n % 10
  if (t === 7 || t === 9) u += 10
  let s = TENS[t]
  if (u === 0) return t === 8 ? s + 's' : s
  if ((u === 1 || u === 11) && t < 8) return s + ' et ' + UNITS[u]
  return s + '-' + below100(u)
}

function below1000(n: number): string {
  const h = Math.floor(n / 100)
  const r = n % 100
  let s = ''
  if (h > 0) s = h === 1 ? 'cent' : UNITS[h] + ' cent' + (r === 0 ? 's' : '')
  if (r > 0) s += (s ? ' ' : '') + below100(r)
  return s
}

/** Montant en toutes lettres : 5000 -> "cinq mille" */
export function toWords(n: number): string {
  n = Math.round(Math.abs(n))
  if (n === 0) return 'zéro'
  const parts: string[] = []
  const billions = Math.floor(n / 1e9)
  const millions = Math.floor((n % 1e9) / 1e6)
  const thousands = Math.floor((n % 1e6) / 1000)
  const rest = n % 1000
  if (billions) parts.push(below1000(billions) + (billions > 1 ? ' milliards' : ' milliard'))
  if (millions) parts.push(below1000(millions) + (millions > 1 ? ' millions' : ' million'))
  if (thousands) parts.push(thousands === 1 ? 'mille' : below1000(thousands).replace(/cents$/, 'cent') + ' mille')
  if (rest) parts.push(below1000(rest))
  return parts.join(' ')
}

// ---- Dates ----
export function todayISO(d = new Date()): string {
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

export function parseISO(s: string): Date {
  const [y, m, d] = s.split('-').map(Number)
  return new Date(y, m - 1, d)
}

export function addDays(iso: string, n: number): string {
  const d = parseISO(iso)
  d.setDate(d.getDate() + n)
  return todayISO(d)
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

export function monthName(m: number) {
  return MONTHS[m]
}

export function longDate(iso: string): string {
  const d = parseISO(iso)
  const s = `${DAYS[d.getDay()]} ${d.getDate()} ${MONTHS[d.getMonth()]}`
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function dayLabel(iso: string): string {
  const t = todayISO()
  if (iso === t) return 'Aujourd’hui'
  if (iso === addDays(t, -1)) return 'Hier'
  return longDate(iso)
}

export function friendlyDate(iso: string): string {
  const d = parseISO(iso)
  const base = `${d.getDate()} ${MONTHS[d.getMonth()]}`
  const t = todayISO()
  if (iso === t) return `Aujourd’hui, ${base}`
  if (iso === addDays(t, -1)) return `Hier, ${base}`
  return `${DAYS[d.getDay()].replace(/^./, (c) => c.toUpperCase())} ${base}`
}

export function timeOf(isoDateTime: string): string {
  const d = new Date(isoDateTime)
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

export function monthKey(iso: string) {
  return iso.slice(0, 7)
}

export function monthLabel(key: string) {
  const [y, m] = key.split('-').map(Number)
  return `${MONTHS[m - 1].replace(/^./, (c) => c.toUpperCase())} ${y}`
}

export function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) return crypto.randomUUID()
  return Math.random().toString(36).slice(2) + Date.now().toString(36)
}

export function stripAccents(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '')
}
