/**
 * Analyseur local de phrases en français (Côte d'Ivoire).
 * Transforme « vendu 3 pagnes 15k et payé transport 2000 » en opérations structurées,
 * avec un indicateur d'incertitude par champ. Fonctionne sans réseau.
 */
import { CATEGORIES } from './categories'
import { addDays, num, stripAccents, todayISO, PAYMENT_LABELS } from './format'
import type { Draft, Learned, OpKind, PaymentType, Space } from './types'

export interface ParseContext {
  spaces: Space[]
  learned?: Learned[]
  defaultSpaceId?: string | null
  today?: string
  source?: Draft['source']
}

// ---------- Normalisation ----------

/** minuscules, sans accents, apostrophes -> espace ; garde la même longueur que l'entrée NFC minuscule */
function norm(s: string): string {
  return stripAccents(s.normalize('NFC').toLowerCase()).replace(/[’'`]/g, ' ')
}

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

function kwRegex(kw: string): RegExp {
  const prefix = kw.endsWith('*')
  const base = escapeRe(prefix ? kw.slice(0, -1) : kw).replace(/ /g, '\\s+')
  return new RegExp(`(?:^|[^a-z0-9])(${base}${prefix ? '[a-z]*' : ''})(?![a-z0-9])`)
}

function has(s: string, re: RegExp) {
  return re.test(s)
}

// ---------- Montants ----------

interface AmountHit {
  value: number
  start: number
  end: number
  fromWords: boolean
}

const WORD_NUMS: Record<string, number> = {
  zero: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9,
  dix: 10, onze: 11, douze: 12, treize: 13, quatorze: 14, quinze: 15, seize: 16,
  vingt: 20, vingts: 20, trente: 30, quarante: 40, cinquante: 50, soixante: 60,
}
const MULTS: Record<string, number> = { cent: 100, cents: 100, mille: 1000, mil: 1000, million: 1e6, millions: 1e6 }
const MONTHS_N = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre']
const CURRENCY_AFTER = /^\s*(?:f\s*cfa|fcfa|francs?\s*cfa|francs?|frs?|cfa|f)(?![a-z])/

function findAmounts(n: string): AmountHit[] {
  const hits: AmountHit[] = []
  // 1) chiffres : 5000, 5 000, 5.000, 15k, 1,5k, 250 mille, 2 millions, 2 500 f
  const re = /(\d{1,3}(?:[ .]\d{3})+(?![\d])|\d+(?:[.,]\d+)?)(\s*(?:k(?![a-z])|mille|mil(?![a-z])|millions?|m(?![a-z])))?/g
  let m: RegExpExecArray | null
  while ((m = re.exec(n))) {
    const raw = m[1]
    const mult = (m[2] || '').trim()
    let end = m.index + m[0].length
    const before = n.slice(Math.max(0, m.index - 12), m.index)
    const after = n.slice(end)
    // années, heures, numéros
    if (MONTHS_N.some((mo) => before.trimEnd().endsWith(mo))) continue
    if (/^\s*(h(?![a-z])|heures?|min)/.test(after)) continue
    if (raw.replace(/\D/g, '').length >= 9 && !mult) continue
    let value: number
    if (/^\d{1,3}(?:[ .]\d{3})+$/.test(raw)) value = Number(raw.replace(/[ .]/g, ''))
    else if (/[.,]\d{3}$/.test(raw) && !mult) value = Number(raw.replace(/[.,]/g, ''))
    else value = Number(raw.replace(',', '.'))
    let strong = false
    if (mult === 'k' || mult === 'mille' || mult === 'mil') {
      value *= 1000
      strong = true
      // « 5 mille 500 »
      const tail = /^\s+(\d{1,3})(?![\d ]*\d{3})(?![\d])/.exec(after)
      if (tail && (mult === 'mille' || mult === 'mil')) {
        value += Number(tail[1])
        end += tail[0].length
      }
    } else if (mult.startsWith('million') || mult === 'm') {
      value *= 1e6
      strong = true
    }
    const cur = CURRENCY_AFTER.exec(n.slice(end))
    if (cur) {
      strong = true
      end += cur[0].length
    }
    // chiffre isolé < 100 sans unité : quantité (« 3 pagnes ») ou jour (« le 8 ») -> ignoré
    if (!strong && value < 100) continue
    if (value <= 0) continue
    re.lastIndex = end
    hits.push({ value: Math.round(value), start: m.index, end, fromWords: false })
  }

  // 2) en lettres : « cinq mille », « deux cent cinquante mille », « 250 mille » déjà traité
  const tokRe = /[a-z]+/g
  const toks: { w: string; s: number; e: number }[] = []
  while ((m = tokRe.exec(n))) toks.push({ w: m[0], s: m.index, e: m.index + m[0].length })
  let i = 0
  while (i < toks.length) {
    const t = toks[i].w
    if (!(t in WORD_NUMS) && !(t in MULTS)) {
      i++
      continue
    }
    let j = i
    let total = 0
    let current = 0
    let hasMult = false
    let prev = ''
    while (j < toks.length) {
      const w = toks[j].w
      if (w === 'et' && j + 1 < toks.length && (toks[j + 1].w === 'un' || toks[j + 1].w === 'une') && prev) {
        j++
        continue
      }
      if (w in WORD_NUMS) {
        const v = WORD_NUMS[w]
        if ((w === 'vingt' || w === 'vingts') && prev === 'quatre') current = current - 4 + 80
        else current += v
      } else if (w === 'cent' || w === 'cents') {
        current = (current || 1) * 100
        hasMult = true
      } else if (w === 'mille' || w === 'mil') {
        total += (current || 1) * 1000
        current = 0
        hasMult = true
      } else if (w === 'million' || w === 'millions') {
        total += (current || 1) * 1e6
        current = 0
        hasMult = true
      } else break
      prev = w
      j++
    }
    const value = total + current
    const start = toks[i].s
    let end = toks[j - 1].e
    // « un/une » seul n'est pas un montant ; chevauchement avec un nombre en chiffres -> ignoré
    const overlaps = hits.some((h) => start < h.end && end > h.start)
    const cur = CURRENCY_AFTER.exec(n.slice(end))
    if (cur) end += cur[0].length
    if (!overlaps && value >= 100 && (hasMult || cur)) {
      hits.push({ value, start, end, fromWords: true })
    }
    i = Math.max(j, i + 1)
  }
  return hits.sort((a, b) => a.start - b.start)
}

// ---------- Découpage en plusieurs opérations ----------

function splitClauses(original: string, n: string): { text: string; n: string }[] {
  const amounts = findAmounts(n)
  if (amounts.length < 2) return [{ text: original, n }]
  const cuts: number[] = []
  for (let k = 0; k < amounts.length - 1; k++) {
    const from = amounts[k].end
    const to = amounts[k + 1].start
    const seg = n.slice(from, to)
    const c = /(\s+et\s+|\s*[,;]\s*|\s+puis\s+|\s+plus\s+|\s+ensuite\s+)/.exec(seg)
    cuts.push(c ? from + c.index : from)
  }
  const parts: { text: string; n: string }[] = []
  let prev = 0
  for (const c of [...cuts, n.length]) {
    const t = original.slice(prev, c).replace(/^\s*(et|puis|plus|ensuite)\s+/i, '').replace(/^[\s,;]+|[\s,;]+$/g, '')
    const nn = norm(t)
    if (t) parts.push({ text: t, n: nn })
    prev = c
  }
  return parts
}

// ---------- Espaces ----------

const ARTICLES = /^(la|le|les|l|mon|ma|mes|notre|nos)\s+/
const SPACE_STOP = new Set(['de', 'du', 'des', 'la', 'le', 'les', 'et', 'service', 'entreprise', 'mon', 'ma'])

interface Mention {
  spaceId: string
  pos: number
}

function spaceKeywords(sp: Space): { kw: string; strict: boolean }[] {
  const out: { kw: string; strict: boolean }[] = []
  const add = (raw: string) => {
    const k = norm(raw).trim().replace(ARTICLES, '').replace(/\s+/g, ' ')
    if (!k) return
    out.push({ kw: k, strict: k.length <= 2 })
  }
  add(sp.name)
  for (const w of norm(sp.name).split(/\s+/)) if (w.length >= 4 && !SPACE_STOP.has(w)) add(w)
  sp.nicknames.forEach(add)
  if (sp.type === 'perso') ['perso', 'personnel', 'pour moi', 'moi meme', 'maison', 'ma poche', 'mon compte'].forEach(add)
  return out
}

function findMentions(n: string, spaces: Space[]): Mention[] {
  const res: Mention[] = []
  for (const sp of spaces) {
    if (sp.archived) continue
    for (const { kw, strict } of spaceKeywords(sp)) {
      // « A », « B » : seulement après « pour », « de », « entreprise », « caisse », « sur » ou en fin de phrase
      const re = strict
        ? new RegExp(`(?:^|\\s)(?:entreprise|pour|de|caisse|sur|chez|dans)\\s+(${escapeRe(kw)})(?![a-z0-9])|(?:^|\\s)(${escapeRe(kw)})\\s*$`, 'g')
        : new RegExp(`(?:^|[^a-z0-9])(${escapeRe(kw).replace(/ /g, '\\s+')})(?![a-z0-9])`, 'g')
      let m: RegExpExecArray | null
      while ((m = re.exec(n))) {
        const g = m[1] ?? m[2]
        const pos = m.index + m[0].lastIndexOf(g)
        res.push({ spaceId: sp.id, pos })
      }
    }
  }
  // dédoublonner : garder la première position par espace
  const first = new Map<string, number>()
  for (const r of res) if (!first.has(r.spaceId) || r.pos < first.get(r.spaceId)!) first.set(r.spaceId, r.pos)
  return [...first.entries()].map(([spaceId, pos]) => ({ spaceId, pos })).sort((a, b) => a.pos - b.pos)
}

// ---------- Paiement ----------

function findPayment(n: string): PaymentType | null {
  if (/(^|[^a-z])wave([^a-z]|$)/.test(n)) return 'wave'
  if (/orange\s*money|(^|[^a-z])om([^a-z]|$)|(^|[^a-z])orange([^a-z]|$)/.test(n)) return 'orange'
  if (/(^|[^a-z])(mtn|momo)([^a-z]|$)/.test(n)) return 'mtn'
  if (/(^|[^a-z])(moov|flooz)([^a-z]|$)/.test(n)) return 'moov'
  if (/(^|[^a-z])(banque|virement|cheque|carte bancaire|bancaire|compte bancaire)([^a-z]|$)/.test(n)) return 'bank'
  if (/(^|[^a-z])(especes?|cash|liquide|main a main|caisse)([^a-z]|$)/.test(n)) return 'cash'
  return null
}

// ---------- Date ----------

const WEEKDAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi']

function findDate(n: string, today: string): string | null {
  if (/avant\s+hier/.test(n)) return addDays(today, -2)
  if (/(^|[^a-z])hier([^a-z]|$)/.test(n)) return addDays(today, -1)
  if (/aujourd\s*hui|ce matin|ce soir|tout a l heure|ce midi/.test(n)) return today
  let m = /il y a (\d+|un|deux|trois|quatre|cinq|six) jours?/.exec(n)
  if (m) {
    const k = /\d/.test(m[1]) ? Number(m[1]) : WORD_NUMS[m[1]]
    return addDays(today, -k)
  }
  m = new RegExp(`(?:^|\\s)(?:le\\s+)?(\\d{1,2})(?:er)?\\s+(${MONTHS_N.join('|')})`).exec(n)
  if (m) {
    const [y] = today.split('-').map(Number)
    const mo = MONTHS_N.indexOf(m[2]) + 1
    let iso = `${y}-${String(mo).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}`
    if (iso > today) iso = `${y - 1}${iso.slice(4)}`
    return iso
  }
  m = /(?:^|\s)le\s+(\d{1,2})(?:er)?(?![\d\s]*\d{3})(?=\s|$)/.exec(n)
  if (m) {
    const d = Number(m[1])
    if (d >= 1 && d <= 31) {
      let [y, mo] = today.split('-').map(Number)
      let iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      if (iso > today) {
        mo -= 1
        if (mo === 0) { mo = 12; y -= 1 }
        iso = `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`
      }
      return iso
    }
  }
  for (let k = 0; k < 7; k++) {
    if (new RegExp(`(^|[^a-z])${WEEKDAYS[k]}([^a-z]|$)`).test(n)) {
      const t = new Date(today + 'T12:00:00')
      const diff = (t.getDay() - k + 7) % 7
      return addDays(today, -diff)
    }
  }
  return null
}

// ---------- Sens ----------

const RE_IN_STRONG = /(^|[^a-z])(m a|me|nous a)\s+(paye|payee|donne|envoye|verse|rembourse|regle|paie|donne|envoie|verse)/
const IN_CUES = ['recu', 'recus', 'recue', 'recois', 'encaisse*', 'vendu*', 'vente*', 'vend', 'gagne*', 'touche', 'rentree*', 'entree*', 'benefice*', 'versement recu', 'commande*', 'recette*']
const OUT_CUES = ['paye', 'payee', 'payes', 'payer', 'paie', 'achete*', 'achat*', 'depense*', 'donne', 'envoye', 'frais', 'sortie*', 'regle', 'cotise', 'rembourse', 'facture', 'acheter', 'perdu']
const IN_RES = IN_CUES.map(kwRegex)
const OUT_RES = OUT_CUES.map(kwRegex)

function firstHit(n: string, res: RegExp[]): number {
  let best = Infinity
  for (const re of res) {
    const m = re.exec(n)
    if (m) best = Math.min(best, m.index)
  }
  return best
}

const RE_WITHDRAW = /(^|[^a-z])(pris|prendre|prends|preleve|retire|retrait|sorti|recupere)([^a-z]|$)/
const RE_DEPOSIT = /(^|[^a-z])(mis|mets|mettre|ajoute|apport|apporte|injecte|depose|remis|renfloue)([^a-z]|$)/
const RE_TRANSFER = /(^|[^a-z])(transfere|transferer|transfert|vire|virement interne|bascule|deplace)([^a-z]|$)/

// ---------- Description ----------

const OBJ_STOP = new Set(
  (
    'j ai a au aux le la les l de des du d un une pour par sur dans avec et en mon ma mes ton ta tes sa son ses ce cet cette c est qu que qui il elle on je me m moi nous vous ' +
    'aujourd hui hier avant matin soir midi fcfa f francs franc cfa frs fr k mille mil plus puis aussi deja encore entreprise caisse tout heure ' +
    'recu recue recus recois paye payee payes payer paie achete achetee acheter vendu vendue vendus vend vente encaisse depense depenses pris mis donne envoye gagne touche transfere ' +
    'regle cotise rembourse frais sortie entree rentree il y jours jour ' +
    'wave orange money om mtn momo moov flooz especes espece cash banque virement liquide main ' +
    WEEKDAYS.join(' ') + ' ' + MONTHS_N.join(' ') + ' ' + Object.keys(WORD_NUMS).join(' ') + ' cent cents million millions'
  ).split(/\s+/),
)

function capitalize(s: string) {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s
}

function extractObject(clause: string, n: string, amounts: AmountHit[], spaces: Space[]): string {
  // efface montants et mots d'espaces
  let chars = clause.normalize('NFC').toLowerCase().split('')
  for (const a of amounts) for (let i = a.start; i < a.end && i < chars.length; i++) chars[i] = ' '
  let txt = chars.join('').replace(/[’'`]/g, ' ')
  let nn = norm(txt)
  const kws = spaces.flatMap((s) => spaceKeywords(s).map((k) => k.kw))
  for (const kw of kws.sort((a, b) => b.length - a.length)) {
    const re = new RegExp(`(^|[^a-z0-9])${escapeRe(kw).replace(/ /g, '\\s+')}(?![a-z0-9])`, 'g')
    let m: RegExpExecArray | null
    while ((m = re.exec(nn))) {
      const s = m.index + m[1].length
      const e = s + m[0].length - m[1].length
      txt = txt.slice(0, s) + ' '.repeat(e - s) + txt.slice(e)
      nn = nn.slice(0, s) + ' '.repeat(e - s) + nn.slice(e)
    }
  }
  void n
  const words = txt.split(/[^\p{L}\p{N}-]+/u).filter(Boolean)
  const kept: string[] = []
  for (let i = 0; i < words.length; i++) {
    const w = words[i]
    const wn = stripAccents(w)
    if (OBJ_STOP.has(wn)) continue
    if (/^\d+$/.test(w)) {
      // quantité suivie d'un nom : « 3 pagnes »
      const next = words[i + 1]
      if (next && !OBJ_STOP.has(stripAccents(next)) && !/^\d/.test(next)) kept.push(w)
      continue
    }
    if (w.length < 2) continue
    kept.push(w)
  }
  return kept.slice(0, 4).join(' ')
}

function describe(d: Draft, object: string, spaces: Space[]): string {
  const sp = (id?: string | null) => spaces.find((s) => s.id === id)?.name ?? '?'
  if (d.kind === 'transfer') {
    if (d.category === 'Retrait du propriétaire') return 'Retrait du propriétaire'
    if (d.category === 'Apport du propriétaire') return 'Apport du propriétaire'
    return `Transfert ${sp(d.spaceId)} vers ${sp(d.toSpaceId)}`
  }
  const amt = d.amount ? `${num(d.amount)} FCFA` : ''
  if (d.kind === 'in') {
    if (d.category === 'Salaire') return 'Salaire du mois'
    if (d.category === 'Vente') {
      if (object && !/^(vente|client|commande)$/i.test(object)) {
        if (/^(commande|client)/i.test(object)) return capitalize(object)
        return `Vente de ${object}`
      }
      return `Encaissement de ${amt}`.trim()
    }
    return object ? capitalize(object) : d.category
  }
  const base = object ? capitalize(object) : d.category
  return d.payment !== 'cash' ? `${base} payé par ${PAYMENT_LABELS[d.payment]}` : base
}

// ---------- Catégorie ----------

function findCategory(n: string, kind: OpKind, spaceType: string | undefined, learned: Learned[]): string | null {
  const words = new Set(n.split(/[^a-z0-9]+/).filter((w) => w.length >= 3))
  for (const l of learned) if (l.kind === kind && words.has(l.word)) return l.category
  let best: { name: string; pos: number } | null = null
  for (const c of CATEGORIES) {
    if (c.kind !== kind) continue
    if (c.only && spaceType && c.only !== spaceType) continue
    for (const kw of c.keywords) {
      const m = kwRegex(kw).exec(n)
      if (m && (!best || m.index < best.pos)) best = { name: c.name, pos: m.index }
    }
  }
  return best?.name ?? null
}

function guessKindFromCategory(n: string): { kind: OpKind; cat: string } | null {
  let best: { kind: OpKind; cat: string; pos: number } | null = null
  for (const c of CATEGORIES) {
    if (c.kind === 'transfer') continue
    for (const kw of c.keywords) {
      const m = kwRegex(kw).exec(n)
      if (m && (!best || m.index < best.pos)) best = { kind: c.kind, cat: c.name, pos: m.index }
    }
  }
  return best
}

// ---------- Tiers ----------

function findParty(clause: string, spaces: Space[]): string | undefined {
  const kws = new Set(spaces.flatMap((s) => spaceKeywords(s).map((k) => k.kw)))
  const re = /(?:^|\s)(?:à|a|de|pour|chez|par|client|cliente|fournisseur)\s+([A-ZÀ-Ý][\p{L}-]+)/gu
  let m: RegExpExecArray | null
  while ((m = re.exec(clause))) {
    const w = m[1]
    if (kws.has(norm(w))) continue
    if (/^(Wave|Orange|MTN|Moov|Entreprise|FCFA|CFA)$/i.test(w)) continue
    return w
  }
  return undefined
}

// ---------- Analyse principale ----------

export function parseSentence(text: string, ctx: ParseContext): Draft[] {
  const today = ctx.today ?? todayISO()
  const spaces = ctx.spaces.filter((s) => !s.archived)
  const perso = spaces.find((s) => s.type === 'perso')
  const learned = ctx.learned ?? []
  const original = text.trim().normalize('NFC')
  if (!original) return []
  const nAll = norm(original)
  const clauses = splitClauses(original, nAll)
  const sentenceMentions = findMentions(nAll, spaces)
  const sentencePayment = findPayment(nAll)
  const sentenceDate = findDate(nAll, today)

  return clauses.map(({ text: clause, n }) => {
    const amounts = findAmounts(n)
    const amt = amounts.length ? amounts.reduce((a, b) => (b.value > a.value && !a.fromWords ? b : a)) : null
    const mentions = findMentions(n, spaces)
    const pay = findPayment(n) ?? (clauses.length > 1 ? null : sentencePayment)
    const date = findDate(n, today) ?? sentenceDate
    const uncertain: Draft['uncertain'] = {}

    const d: Draft = {
      kind: null,
      amount: amt?.value ?? null,
      amountText: amt ? clause.slice(amt.start, amt.end).trim() : undefined,
      spaceId: null,
      payment: pay ?? 'cash',
      category: '',
      date: date ?? today,
      description: '',
      originalText: original,
      source: ctx.source ?? 'text',
      uncertain,
    }
    if (!amt) uncertain.amount = true
    if (!pay) uncertain.payment = true

    const businessMentions = mentions.filter((m) => m.spaceId !== perso?.id)
    const isWithdraw = has(n, RE_WITHDRAW) && (/caisse|pour moi|perso|poche/.test(n) || businessMentions.length > 0)
    const isDeposit = has(n, RE_DEPOSIT) && /(dans|caisse|apport)/.test(n) && !/pour moi/.test(n)
    const isTransfer = has(n, RE_TRANSFER) && mentions.length >= 2

    if (isWithdraw || isDeposit || isTransfer) {
      d.kind = 'transfer'
      const bm = businessMentions.length ? businessMentions : sentenceMentions.filter((m) => m.spaceId !== perso?.id)
      if (isTransfer && !isWithdraw && !isDeposit) {
        d.spaceId = mentions[0].spaceId
        d.toSpaceId = mentions[1].spaceId
        d.category = 'Transfert'
      } else if (isWithdraw) {
        d.spaceId = bm[0]?.spaceId ?? null
        d.toSpaceId = bm.length >= 2 && !/pour moi|perso/.test(n) ? bm[1].spaceId : perso?.id ?? null
        d.category = d.toSpaceId === perso?.id ? 'Retrait du propriétaire' : 'Transfert'
      } else {
        if (mentions.length >= 2) {
          d.spaceId = mentions[0].spaceId
          d.toSpaceId = mentions[1].spaceId
        } else {
          d.spaceId = perso?.id ?? null
          d.toSpaceId = bm[0]?.spaceId ?? null
        }
        d.category = d.spaceId === perso?.id ? 'Apport du propriétaire' : 'Transfert'
      }
      d.toPayment = d.payment
      if (!d.spaceId) uncertain.space = true
      if (!d.toSpaceId) uncertain.space = true
      if (d.spaceId && d.spaceId === d.toSpaceId) {
        d.toSpaceId = null
        uncertain.space = true
      }
      if (!pay) uncertain.payment = false // « caisse » = espèces par défaut, pas besoin d'alerter
      d.description = describe(d, '', spaces)
      return d
    }

    // Sens
    let kind: OpKind | null = null
    if (RE_IN_STRONG.test(n)) kind = 'in'
    else {
      const pin = firstHit(n, IN_RES)
      const pout = firstHit(n, OUT_RES)
      if (pin < Infinity || pout < Infinity) kind = pin <= pout ? 'in' : 'out'
      // « salaire reçu » vs « payé les salaires »
      if (kind === 'in' && /(^|[^a-z])salaires([^a-z]|$)/.test(n) && pout < Infinity) kind = 'out'
    }
    let guessed: { kind: OpKind; cat: string } | null = null
    if (!kind) {
      guessed = guessKindFromCategory(n)
      if (guessed) kind = guessed.kind
    }
    if (!kind) {
      kind = 'out'
      uncertain.kind = true
    }
    d.kind = kind

    // Espace
    let spaceId: string | null = mentions[0]?.spaceId ?? null
    if (!spaceId) {
      const distinct = [...new Set(sentenceMentions.map((m) => m.spaceId))]
      if (distinct.length === 1) spaceId = distinct[0]
    }
    if (!spaceId && /pour moi|(^|[^a-z])perso([^a-z]|$)/.test(n)) spaceId = perso?.id ?? null
    // Catégorie (dépend du type d'espace pour « Salaire »)
    const spType = spaces.find((s) => s.id === spaceId)?.type
    let cat = findCategory(n, kind, spType, learned)
    if (!cat && guessed && guessed.kind === kind) cat = guessed.cat
    if (!spaceId && cat === 'Salaire') spaceId = perso?.id ?? null
    if (!spaceId && spaces.length === 1) spaceId = spaces[0].id
    if (!spaceId && ctx.defaultSpaceId && spaces.some((s) => s.id === ctx.defaultSpaceId)) spaceId = ctx.defaultSpaceId
    if (!spaceId) uncertain.space = true
    d.spaceId = spaceId

    const finalType = spaces.find((s) => s.id === spaceId)?.type
    if (cat === 'Salaire' && finalType === 'business') cat = kind === 'in' ? 'Vente' : 'Salaires'
    if (!cat) {
      cat = kind === 'in' ? (finalType === 'perso' ? 'Autre entrée' : 'Vente') : 'Divers'
      if (kind === 'out' || finalType === 'perso') uncertain.category = true
    }
    d.category = cat
    d.party = findParty(clause, spaces)
    const object = extractObject(clause, n, amounts, spaces)
    d.description = describe(d, object, spaces)
    return d
  })
}

/** Mots significatifs d'une phrase, pour apprendre des corrections */
export function significantWords(text: string): string[] {
  return norm(text)
    .split(/[^a-z]+/)
    .filter((w) => w.length >= 4 && !OBJ_STOP.has(w))
}

// ---------- Recherche en langage naturel ----------

export interface NLQuery {
  kind: OpKind | null
  category: string | null
  from: string
  to: string
  label: string
}

export function parseQuestion(q: string, today = todayISO()): NLQuery | null {
  const n = norm(q)
  if (!/combien|total|quel montant|somme/.test(n)) return null
  let kind: OpKind | null = null
  if (/depense|paye|sorti|achete|perdu/.test(n)) kind = 'out'
  else if (/gagne|recu|vendu|encaisse|entre|rentre/.test(n)) kind = 'in'
  const g = guessKindFromCategory(n.replace(/combien|depense\w*|gagne\w*|recu\w*|vendu\w*/g, ' '))
  const category = g && (!kind || g.kind === kind) ? g.cat : null
  if (!kind && g) kind = g.kind
  let from = today.slice(0, 8) + '01'
  let to = today
  let label = 'ce mois'
  if (/aujourd/.test(n)) { from = today; label = 'aujourd’hui' }
  else if (/hier/.test(n)) { from = to = addDays(today, -1); label = 'hier' }
  else if (/semaine/.test(n)) {
    const d = new Date(today + 'T12:00:00')
    from = addDays(today, -((d.getDay() + 6) % 7))
    label = 'cette semaine'
  } else if (/mois dernier/.test(n)) {
    const d = new Date(today + 'T12:00:00')
    d.setDate(0)
    to = todayISO(d)
    from = to.slice(0, 8) + '01'
    label = 'le mois dernier'
  } else if (/annee|an /.test(n)) { from = today.slice(0, 4) + '-01-01'; label = 'cette année' }
  return { kind, category, from, to, label }
}
