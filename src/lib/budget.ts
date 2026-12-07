/**
 * Budget mensuel par espace : combien il reste, à quel rythme l'argent part,
 * et si le budget tiendra jusqu'à la fin du mois.
 */
import { valid } from './ops'
import { money, monthName, parseISO, todayISO } from './format'
import type { Operation, Space } from './types'

export type BudgetStatus = 'ok' | 'watch' | 'danger' | 'over'

export interface BudgetState {
  budget: number
  spent: number // argent sorti depuis le 1er du mois
  left: number // budget - spent (négatif si dépassé)
  pct: number // part du budget utilisée, en %
  day: number // jour du mois (1 à 31)
  daysInMonth: number
  daysLeft: number // jours restants, aujourd'hui compris
  monthPct: number // part du mois écoulée, en %
  dailyAvg: number // dépense moyenne par jour depuis le 1er
  dailyAllowance: number // montant à ne pas dépasser par jour pour tenir
  projected: number // dépense prévue sur le mois au rythme actuel
  runOutDay: number | null // jour où le budget sera épuisé au rythme actuel
  status: BudgetStatus
  topCategory?: [string, number]
}

/** Arrondi vers le bas à un montant facile à retenir */
export function niceFloor(n: number): number {
  if (n <= 0) return 0
  const step = n >= 10000 ? 500 : n >= 1000 ? 100 : 50
  return Math.floor(n / step) * step
}

/** Argent sorti d'un espace entre deux dates : dépenses + retraits/transferts vers un autre espace */
export function spentIn(ops: Operation[], spaceId: string, from: string, to: string): number {
  let s = 0
  for (const o of valid(ops)) {
    if (o.date < from || o.date > to || o.spaceId !== spaceId) continue
    if (o.kind === 'out' || o.kind === 'transfer') s += o.amount
  }
  return s
}

export function budgetState(ops: Operation[], space: Space, today = todayISO()): BudgetState | null {
  const budget = space.budget ?? 0
  if (budget <= 0) return null
  const d = parseISO(today)
  const day = d.getDate()
  const daysInMonth = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate()
  const from = today.slice(0, 8) + '01'
  const spent = spentIn(ops, space.id, from, today)
  const left = budget - spent
  const daysLeft = daysInMonth - day + 1
  const dailyAvg = spent / day
  const projected = Math.round(dailyAvg * daysInMonth)
  const pct = Math.round((spent / budget) * 100)
  const monthPct = Math.round((day / daysInMonth) * 100)

  // Catégorie qui pèse le plus ce mois-ci
  const cats = new Map<string, number>()
  for (const o of valid(ops)) {
    if (o.date < from || o.date > today || o.spaceId !== space.id) continue
    if (o.kind === 'out') cats.set(o.category, (cats.get(o.category) ?? 0) + o.amount)
    else if (o.kind === 'transfer') cats.set('Retraits', (cats.get('Retraits') ?? 0) + o.amount)
  }
  const topCategory = [...cats.entries()].sort((a, b) => b[1] - a[1])[0]

  // Le rythme n'a de sens qu'après quelques jours (ou si une grosse part est déjà partie)
  const paceReliable = day >= 3 || pct >= 50
  const runOutDay = left > 0 && dailyAvg > 0 && paceReliable && projected > budget ? Math.max(day, Math.floor(budget / dailyAvg)) : null

  let status: BudgetStatus = 'ok'
  if (left < 0) status = 'over'
  // Rouge seulement si le budget sera vide au moins 3 jours avant la fin du mois ; sinon, simple vigilance
  else if (runOutDay !== null && runOutDay <= daysInMonth - 3) status = 'danger'
  else if (runOutDay !== null && runOutDay < daysInMonth) status = 'watch'
  else if (pct >= 80 || (paceReliable && pct > monthPct + 10)) status = 'watch'

  return {
    budget,
    spent,
    left,
    pct,
    day,
    daysInMonth,
    daysLeft,
    monthPct,
    dailyAvg,
    dailyAllowance: left > 0 ? niceFloor(left / daysLeft) : 0,
    projected,
    runOutDay,
    status,
    topCategory,
  }
}

const jours = (n: number) => `${n} jour${n > 1 ? 's' : ''}`

/** Phrase courte qui résume la situation (carte, notifications, écran « enregistré ») */
export function budgetHeadline(b: BudgetState, today = todayISO()): string {
  const month = monthName(Number(today.slice(5, 7)) - 1)
  switch (b.status) {
    case 'over':
      return `Budget dépassé de ${money(-b.left)}, et il reste encore ${jours(b.daysLeft)}.`
    case 'danger':
      return `À ce rythme, votre budget sera vide vers le ${b.runOutDay} ${month}, ${jours(b.daysInMonth - b.runOutDay!)} avant la fin du mois.`
    case 'watch':
      if (b.runOutDay !== null) return `Attention : à ce rythme, le budget sera juste pour finir le mois. Ralentissez un peu.`
      return `Attention : ${b.pct} % du budget est déjà utilisé, alors que le mois n’est passé qu’à ${b.monthPct} %.`
    default:
      return `Bon rythme : il vous reste ${money(b.left)} pour ${jours(b.daysLeft)}.`
  }
}

/** Conseils concrets, en langage simple */
export function budgetAdvice(b: BudgetState, tips: Record<string, string[]> = {}): string[] {
  const lines: string[] = []
  const avg = niceFloor(b.dailyAvg)
  if (b.status === 'over') {
    lines.push(`Vous avez dépensé ${money(b.spent)} pour un budget de ${money(b.budget)}.`)
    lines.push(`Il reste ${jours(b.daysLeft)} : limitez-vous à l’indispensable (nourriture, transport, factures).`)
    lines.push('Reportez au mois prochain les achats qui peuvent attendre.')
  } else if (b.status === 'danger') {
    lines.push(`Pour tenir jusqu’à la fin du mois, ne dépassez pas ${money(b.dailyAllowance)} par jour.`)
    lines.push(`Aujourd’hui vous dépensez en moyenne ${money(avg)} par jour : le mois coûterait environ ${money(Math.round(b.projected / 500) * 500)}, soit ${money(Math.round((b.projected - b.budget) / 500) * 500)} de trop.`)
  } else if (b.status === 'watch') {
    lines.push(`Il reste ${money(b.left)} pour ${jours(b.daysLeft)}.`)
    lines.push(`Ralentissez un peu : pas plus de ${money(b.dailyAllowance)} par jour${avg > b.dailyAllowance ? ` (vous êtes à ${money(avg)} en moyenne)` : ''}.`)
  } else {
    lines.push(`Vous pouvez dépenser jusqu’à ${money(b.dailyAllowance)} par jour et rester dans votre budget.`)
    if (b.daysLeft > 3 && b.left > 0) lines.push(`Si vous dépensez moins, mettez la différence de côté dès maintenant.`)
  }
  if (b.status !== 'ok' && b.topCategory && b.topCategory[1] > 0) {
    const [cat, amount] = b.topCategory
    lines.push(`Ce qui coûte le plus ce mois : ${cat} (${money(amount)}). C’est là qu’il faut réduire en premier.`)
    const tip = tips[cat]?.[0]
    if (tip) lines.push(`Idée : ${tip}`)
  }
  return lines
}
