/**
 * Conseiller local : répond à partir des chiffres réels de l'espace.
 * (Dans la version serveur, la même structure de chiffres sera envoyée au modèle d'IA.)
 */
import { byCategory, totals, valid } from './ops'
import { money, todayISO, addDays, monthName } from './format'
import type { Operation, Space } from './types'
import { budgetAdvice, budgetHeadline, budgetState } from './budget'

export const TIPS: Record<string, string[]> = {
  Carburant: ['Facturer la livraison, par exemple 1 000 F par commande.', 'Regrouper les livraisons d’un même quartier.', 'Comparer le prix du carburant entre deux stations sur votre trajet.'],
  Transport: ['Regrouper vos courses pour faire moins de trajets.', 'Négocier un tarif fixe avec un livreur ou un taxi habituel.', 'Faire payer le transport au client pour les petites commandes.'],
  'Achat marchandises': ['Acheter en plus grande quantité les articles qui se vendent le plus.', 'Comparer au moins deux fournisseurs chaque mois.', 'Éviter de stocker les articles qui restent plus d’un mois.'],
  Loyer: ['Le loyer est fixe : visez des ventes régulières pour le couvrir dès le 15 du mois.', 'Mettez de côté chaque semaine le quart du loyer.'],
  Nourriture: ['Fixer un budget nourriture par semaine et le noter.', 'Acheter les produits de base en gros au marché.'],
  'Téléphone et internet': ['Prendre un forfait mensuel plutôt que des recharges au jour le jour.'],
  Salaires: ['Lier une partie de la paie aux ventes réalisées.', 'Vérifier que chaque employé rapporte plus qu’il ne coûte sur le mois.'],
  Famille: ['Décider à l’avance d’un montant mensuel pour la famille.', 'Séparer clairement ces dépenses de la caisse de l’entreprise.'],
  Divers: ['Préciser vos dépenses « Divers » pour voir où part l’argent.'],
}

const GENERIC_GROW = ['Attendre d’avoir trois mois de suite avec un résultat positif avant d’investir.', 'Garder de côté au moins un mois de dépenses avant d’agrandir.', 'Commencer petit : tester le nouveau produit ou lieu un mois.']
const GENERIC_SAVE = ['Mettre de côté un montant fixe dès que l’argent rentre, pas en fin de mois.', 'Utiliser un compte ou un espace séparé pour l’épargne.', 'Commencer par 10 % de vos entrées, puis augmenter.']

export function advise(question: string, ops: Operation[], spaces: Space[], spaceId: string | null): string {
  const today = todayISO()
  const from = today.slice(0, 8) + '01'
  const sp = spaces.find((s) => s.id === spaceId)
  const label = sp ? sp.name : 'l’ensemble de vos espaces'
  const t = totals(ops, spaceId, from, today)
  const prevTo = addDays(from, -1)
  const prevFrom = prevTo.slice(0, 8) + '01'
  const tp = totals(ops, spaceId, prevFrom, prevTo)
  const cats = byCategory(ops, spaceId, 'out', from, today)
  const count = valid(ops).filter((o) => o.date >= from && (!spaceId || o.spaceId === spaceId || o.toSpaceId === spaceId)).length
  const month = monthName(Number(today.slice(5, 7)) - 1)
  const q = question.toLowerCase()
  const lines: string[] = []

  const budgets = (sp ? [sp] : spaces).map((s) => ({ s, b: budgetState(ops, s, today) })).filter((x) => x.b)

  if (/budget|tenir|fin du mois|rouge|combien.*(reste|dépenser|depenser)|par jour/.test(q)) {
    if (!budgets.length) {
      return `Vous n’avez pas encore de budget mensuel pour ${label}. Sur l’accueil, choisissez l’espace puis touchez « Fixer un budget mensuel » : je vous dirai chaque jour combien vous pouvez dépenser et si le budget tiendra jusqu’à la fin du mois.`
    }
    for (const { s, b } of budgets) {
      if (budgets.length > 1) lines.push(`— ${s.name} —`)
      lines.push(`Budget de ${month} : ${money(b!.budget)}. Déjà dépensé : ${money(b!.spent)} (${b!.pct} %), le mois est passé à ${b!.monthPct} %.`)
      lines.push(budgetHeadline(b!, today), ...budgetAdvice(b!, TIPS), '')
    }
    lines.push('Le budget compte toutes les dépenses et les retraits notés depuis le 1er du mois.')
    return lines.join('\n')
  }

  if (count === 0) {
    return `Je n’ai pas encore d’opérations pour ${label} en ${month}. Notez vos entrées et sorties pendant quelques jours, et je pourrai répondre avec vos vrais chiffres.`
  }

  const top = cats[0]
  const share = top && t.out ? Math.round((top[1] / t.out) * 100) : 0

  if (/epargn|épargn|économ|econom|mettre de c/.test(q)) {
    const capacity = Math.max(0, t.result)
    lines.push(`En ${month}, ${label} a ${t.result >= 0 ? 'dégagé' : 'perdu'} ${money(Math.abs(t.result))} (entrées ${money(t.in)}, sorties ${money(t.out)}).`)
    if (capacity > 0) lines.push(`Un objectif raisonnable : épargner ${money(Math.round((capacity * 0.3) / 500) * 500)} par mois, soit environ 30 % de ce résultat.`)
    else lines.push('Pour épargner, il faut d’abord que les entrées dépassent les sorties.')
    lines.push('', 'Trois pistes :', ...GENERIC_SAVE.map((x, i) => `${i + 1}. ${x}`))
  } else if (/agrandi|investi|ouvrir|développ|develop/.test(q)) {
    lines.push(`Ce mois-ci, ${label} affiche un résultat de ${money(t.result, { sign: true })}. Le mois dernier : ${money(tp.result, { sign: true })}.`)
    if (t.result > 0 && tp.result > 0) lines.push('Deux mois positifs de suite : c’est un bon signe, mais restez prudent.')
    else lines.push('Le résultat n’est pas encore positif de façon régulière : mieux vaut consolider avant d’agrandir.')
    lines.push('', 'Trois pistes :', ...GENERIC_GROW.map((x, i) => `${i + 1}. ${x}`))
  } else {
    if (t.result < 0) lines.push(`Vos sorties (${money(t.out)}) dépassent vos entrées (${money(t.in)}).`)
    else lines.push(`Vos entrées (${money(t.in)}) dépassent vos sorties (${money(t.out)}) : le résultat est de ${money(t.result, { sign: true })}.`)
    if (top) lines.push(`${top[0]} pèse le plus : ${money(top[1])}, soit ${share} % des dépenses.`)
    if (tp.in + tp.out > 0) {
      const diff = t.result - tp.result
      lines.push(`Par rapport au mois dernier, le résultat a ${diff >= 0 ? 'augmenté' : 'baissé'} de ${money(Math.abs(diff))}.`)
    }
    const tips = [...(TIPS[top?.[0] ?? ''] ?? []), ...(TIPS[cats[1]?.[0] ?? ''] ?? []), ...GENERIC_SAVE].slice(0, 3)
    lines.push('', 'Trois pistes :', ...tips.map((x, i) => `${i + 1}. ${x}`))
    for (const { s, b } of budgets) if (b!.status !== 'ok') lines.push('', `Budget ${s.name} : ${budgetHeadline(b!, today)}`)
  }
  lines.push('', `D’après vos ${count} opérations de ${month}.`)
  return lines.join('\n')
}
