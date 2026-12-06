import { describe, expect, it } from 'vitest'
import { parseSentence, parseQuestion } from './parser'
import { toWords } from './format'
import type { Space } from './types'

const mk = (id: string, type: Space['type'], name: string, nicknames: string[] = []): Space => ({
  id, type, name, description: '', nicknames, color: '', icon: '', currency: 'XOF', archived: false,
  paymentMethods: [{ type: 'cash', initialBalance: 0 }], order: 0, createdAt: '', updatedAt: '',
})
const spaces = [
  mk('p', 'perso', 'Perso'),
  mk('a', 'business', 'Boutique', ['la boutique', 'A', 'entreprise A']),
  mk('b', 'business', 'Traiteur', ['le traiteur', 'B']),
  mk('t', 'business', 'Taxi', ['le taxi']),
]
const ctx = { spaces, today: '2026-12-05' }
const one = (s: string) => {
  const r = parseSentence(s, ctx)
  expect(r).toHaveLength(1)
  return r[0]
}

describe('montants', () => {
  it.each([
    ['reçu 5000 pour A', 5000],
    ['reçu 5 000 pour A', 5000],
    ['reçu 5.000 pour A', 5000],
    ['reçu 5k pour A', 5000],
    ['reçu cinq mille pour A', 5000],
    ['reçu 2 500 f pour A', 2500],
    ['salaire reçu 250 mille', 250000],
    ['vendu deux cent cinquante mille francs boutique', 250000],
    ['loyer 1,5 million boutique', 1500000],
    ['vente 5 mille 500 boutique', 5500],
  ])('%s -> %d', (s, v) => {
    expect(one(s).amount).toBe(v)
  })
  it('écrit en lettres', () => {
    expect(toWords(5000)).toBe('cinq mille')
    expect(toWords(250000)).toBe('deux cent cinquante mille')
    expect(toWords(71)).toBe('soixante et onze')
    expect(toWords(80)).toBe('quatre-vingts')
  })
})

describe('exemples du PRD', () => {
  it("J'ai reçu 5000 FCFA aujourd'hui pour l'entreprise A", () => {
    const d = one("J'ai reçu 5000 FCFA aujourd'hui pour l'entreprise A")
    expect(d).toMatchObject({ kind: 'in', amount: 5000, spaceId: 'a', category: 'Vente', date: '2026-12-05', payment: 'cash' })
    expect(d.description).toBe('Encaissement de 5 000 FCFA')
    expect(d.uncertain.payment).toBe(true)
  })
  it('carburant taxi 7500 wave', () => {
    const d = one('carburant taxi 7500 wave')
    expect(d).toMatchObject({ kind: 'out', amount: 7500, spaceId: 't', category: 'Carburant', payment: 'wave' })
    expect(d.description).toBe('Carburant payé par Wave')
  })
  it('vendu 3 pagnes 15k et payé transport 2000', () => {
    const r = parseSentence('vendu 3 pagnes 15k et payé transport 2000', ctx)
    expect(r).toHaveLength(2)
    expect(r[0]).toMatchObject({ kind: 'in', amount: 15000, category: 'Vente', spaceId: null })
    expect(r[0].description).toBe('Vente de 3 pagnes')
    expect(r[1]).toMatchObject({ kind: 'out', amount: 2000, category: 'Transport', spaceId: null })
    expect(r[0].uncertain.space).toBe(true)
  })
  it("j'ai pris 20 000 dans la caisse de la boutique pour moi", () => {
    const d = one("j'ai pris 20 000 dans la caisse de la boutique pour moi")
    expect(d).toMatchObject({ kind: 'transfer', amount: 20000, spaceId: 'a', toSpaceId: 'p', category: 'Retrait du propriétaire' })
  })
  it("j'ai pris 20 000 dans la caisse de B", () => {
    expect(one("j'ai pris 20 000 dans la caisse de B")).toMatchObject({ kind: 'transfer', spaceId: 'b', toSpaceId: 'p' })
  })
  it('salaire reçu 250 mille', () => {
    expect(one('salaire reçu 250 mille')).toMatchObject({ kind: 'in', amount: 250000, spaceId: 'p', category: 'Salaire', description: 'Salaire du mois' })
  })
  it("j'ai payé le loyer de la boutique 50 000 hier", () => {
    expect(one("j'ai payé le loyer de la boutique 50 000 hier")).toMatchObject({ kind: 'out', amount: 50000, spaceId: 'a', category: 'Loyer', date: '2026-12-04', description: 'Loyer' })
  })
  it('achat tissu fournisseur 35 000 orange money', () => {
    const d = one('achat tissu fournisseur 35 000 orange money')
    expect(d).toMatchObject({ kind: 'out', amount: 35000, payment: 'orange', category: 'Achat marchandises' })
    expect(d.description).toBe('Achat tissu fournisseur payé par Orange Money')
  })
  it('mis 10 000 dans la caisse du traiteur = apport', () => {
    expect(one('mis 10 000 dans la caisse du traiteur')).toMatchObject({ kind: 'transfer', spaceId: 'p', toSpaceId: 'b', category: 'Apport du propriétaire' })
  })
  it('Moussa m’a payé 10 000 pour le tissu boutique', () => {
    expect(one('Moussa m’a payé 10 000 pour le tissu boutique')).toMatchObject({ kind: 'in', spaceId: 'a' })
  })
  it('payé les salaires boutique 60 000', () => {
    expect(one('payé les salaires boutique 60 000')).toMatchObject({ kind: 'out', category: 'Salaires', spaceId: 'a' })
  })
  it('crédit téléphone 1000 perso wave', () => {
    expect(one('crédit téléphone 1000 perso wave')).toMatchObject({ kind: 'out', category: 'Téléphone et internet', spaceId: 'p', payment: 'wave' })
  })
  it('commande mariage 30 000 traiteur orange money lundi', () => {
    const d = one('commande mariage 30 000 traiteur orange money lundi')
    expect(d).toMatchObject({ kind: 'in', spaceId: 'b', payment: 'orange', date: '2026-11-30' })
  })
  it("n'interprète pas « a » comme un espace", () => {
    expect(one('il a payé 3000 de transport').spaceId).toBeNull()
  })
  it('apprend des corrections', () => {
    const d = parseSentence('cotisation association 5000 perso', { ...ctx, learned: [{ word: 'association', category: 'Famille', kind: 'out' }] })[0]
    expect(d.category).toBe('Famille')
  })
  it('espace par défaut', () => {
    const d = parseSentence('transport 2000', { ...ctx, defaultSpaceId: 'b' })[0]
    expect(d.spaceId).toBe('b')
  })
  it('date « le 3 décembre » et année ignorée', () => {
    const d = one('loyer boutique 50000 le 3 décembre 2026')
    expect(d.amount).toBe(50000)
    expect(d.date).toBe('2026-12-03')
  })
})

describe('questions', () => {
  it('combien j’ai dépensé en carburant ce mois ?', () => {
    expect(parseQuestion('combien j’ai dépensé en carburant ce mois ?', '2026-12-05')).toMatchObject({ kind: 'out', category: 'Carburant', from: '2026-12-01', to: '2026-12-05' })
  })
})
