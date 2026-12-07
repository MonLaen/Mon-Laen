import { describe, expect, it } from 'vitest'
import { budgetAdvice, budgetHeadline, budgetState, niceFloor } from './budget'
import type { Operation, Space } from './types'

const space: Space = {
  id: 'p', type: 'perso', name: 'Perso', description: '', nicknames: [], color: '', icon: '', currency: 'XOF', archived: false,
  paymentMethods: [{ type: 'cash', initialBalance: 0 }], order: 0, createdAt: '', updatedAt: '', budget: 100000,
}
let n = 0
const op = (date: string, amount: number, kind: Operation['kind'] = 'out', category = 'Nourriture', spaceId = 'p'): Operation => ({
  id: String(++n), kind, amount, currency: 'XOF', spaceId, toSpaceId: kind === 'transfer' ? 'b' : undefined, payment: 'cash', category, date,
  description: '', source: 'text', corrected: false, status: 'valid', createdAt: '', updatedAt: '',
})

describe('budget mensuel', () => {
  it('sans budget : rien', () => {
    expect(budgetState([], { ...space, budget: 0 }, '2026-12-10')).toBeNull()
  })

  it('bon rythme', () => {
    const b = budgetState([op('2026-12-02', 20000)], space, '2026-12-10')!
    expect(b.left).toBe(80000)
    expect(b.daysLeft).toBe(22)
    expect(b.status).toBe('ok')
    expect(b.dailyAllowance).toBe(3600) // 80 000 / 22 = 3 636 -> 3 600
    expect(budgetHeadline(b, '2026-12-10')).toContain('Bon rythme')
  })

  it('prévoit le passage dans le rouge avant la fin du mois', () => {
    // 60 000 F en 10 jours : 6 000 F/jour -> budget vide le 16
    const b = budgetState([op('2026-12-03', 40000), op('2026-12-09', 20000, 'out', 'Transport')], space, '2026-12-10')!
    expect(b.status).toBe('danger')
    expect(b.runOutDay).toBe(16)
    expect(budgetHeadline(b, '2026-12-10')).toBe('À ce rythme, votre budget sera vide vers le 16 décembre, 15 jours avant la fin du mois.')
    const advice = budgetAdvice(b, { Nourriture: ['Acheter en gros.'] }).join(' ')
    expect(advice).toContain('ne dépassez pas 1 800 F par jour')
    expect(advice).toContain('Nourriture')
    expect(advice).toContain('Acheter en gros.')
  })

  it('un petit dépassement prévu reste une simple vigilance', () => {
    // 35 000 F en 7 jours : 155 000 F prévus pour 150 000 -> vide le 30, pas d'alerte rouge
    const b = budgetState([op('2026-12-02', 35000)], { ...space, budget: 150000 }, '2026-12-07')!
    expect(b.runOutDay).toBe(30)
    expect(b.status).toBe('watch')
    expect(budgetHeadline(b, '2026-12-07')).toContain('sera juste')
  })

  it('budget dépassé', () => {
    const b = budgetState([op('2026-12-05', 90000), op('2026-12-06', 15000, 'transfer')], space, '2026-12-20')!
    expect(b.spent).toBe(105000)
    expect(b.status).toBe('over')
    expect(budgetHeadline(b, '2026-12-20')).toBe('Budget dépassé de 5 000 F, et il reste encore 12 jours.')
  })

  it('ignore les entrées, les autres espaces, les opérations annulées et le mois précédent', () => {
    const cancelled = { ...op('2026-12-04', 50000), status: 'cancelled' as const }
    const b = budgetState([op('2026-12-04', 50000, 'in'), op('2026-12-04', 50000, 'out', 'Divers', 'b'), cancelled, op('2026-11-30', 50000)], space, '2026-12-10')!
    expect(b.spent).toBe(0)
  })

  it('arrondis faciles à retenir', () => {
    expect(niceFloor(3636)).toBe(3600)
    expect(niceFloor(12740)).toBe(12500)
    expect(niceFloor(780)).toBe(750)
  })
})
