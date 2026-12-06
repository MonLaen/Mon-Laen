import type { OpKind, SpaceType } from './types'

export interface CategoryDef {
  name: string
  kind: OpKind
  icon: string
  keywords: string[]
  only?: SpaceType
}

// Mots-clés sans accents, en minuscules. Un mot-clé terminé par * est un préfixe.
export const CATEGORIES: CategoryDef[] = [
  // Entrées
  { name: 'Vente', kind: 'in', icon: '🛍️', keywords: ['vendu*', 'vente*', 'vend', 'encaiss*', 'client*', 'commande*', 'recette*'] },
  { name: 'Salaire', kind: 'in', icon: '💼', keywords: ['salaire*', 'paie', 'paye du mois'], only: 'perso' },
  { name: 'Prestation', kind: 'in', icon: '🧾', keywords: ['prestation*', 'mission*', 'service rendu', 'course*'] },
  { name: 'Don reçu', kind: 'in', icon: '🎁', keywords: ['cadeau', 'don', 'offert*'] },
  { name: 'Autre entrée', kind: 'in', icon: '➕', keywords: [] },
  // Sorties
  { name: 'Carburant', kind: 'out', icon: '⛽', keywords: ['carburant', 'essence', 'gasoil', 'gazoil', 'super', 'plein'] },
  { name: 'Transport', kind: 'out', icon: '🚌', keywords: ['transport*', 'woro', 'gbaka', 'moto', 'deplacement*', 'yango', 'livraison*'] },
  { name: 'Loyer', kind: 'out', icon: '🏠', keywords: ['loyer*', 'location'] },
  { name: 'Électricité', kind: 'out', icon: '💡', keywords: ['cie', 'electricite', 'courant', 'lumiere'] },
  { name: 'Eau', kind: 'out', icon: '🚰', keywords: ['sodeci', 'eau'] },
  { name: 'Téléphone et internet', kind: 'out', icon: '📱', keywords: ['credit telephone', 'credit tel', 'forfait*', 'internet', 'unite*', 'recharge*', 'pass', 'data'] },
  { name: 'Achat marchandises', kind: 'out', icon: '📦', keywords: ['achat*', 'achete*', 'stock', 'marchandise*', 'fournisseur*', 'tissu*', 'pagne*'] },
  { name: 'Salaires', kind: 'out', icon: '👥', keywords: ['salaires', 'employe*', 'apprenti*', 'vendeuse', 'gerant'] },
  { name: 'Nourriture', kind: 'out', icon: '🍲', keywords: ['nourriture', 'repas', 'manger', 'marche', 'popote', 'dejeuner', 'diner', 'garba', 'attieke'] },
  { name: 'Santé', kind: 'out', icon: '💊', keywords: ['pharmacie', 'medicament*', 'hopital', 'docteur', 'sante', 'clinique'] },
  { name: 'Scolarité', kind: 'out', icon: '🎒', keywords: ['ecole', 'scolarite', 'fournitures', 'cantine'] },
  { name: 'Impôts et taxes', kind: 'out', icon: '🏛️', keywords: ['impot*', 'patente', 'taxe*', 'mairie', 'cnps'] },
  { name: 'Entretien et réparation', kind: 'out', icon: '🔧', keywords: ['reparation*', 'repare*', 'entretien', 'vidange', 'garage', 'mecanicien', 'pneu*'] },
  { name: 'Famille', kind: 'out', icon: '👪', keywords: ['famille', 'maman', 'papa', 'enfant*', 'bapteme', 'mariage', 'funerailles', 'deuil'] },
  { name: 'Remboursement', kind: 'out', icon: '↩️', keywords: ['rembours*', 'dette', 'pret'] },
  { name: 'Divers', kind: 'out', icon: '•', keywords: [] },
  // Transferts
  { name: 'Retrait du propriétaire', kind: 'transfer', icon: '↔', keywords: [] },
  { name: 'Apport du propriétaire', kind: 'transfer', icon: '↔', keywords: [] },
  { name: 'Transfert', kind: 'transfer', icon: '↔', keywords: [] },
]

export function categoriesFor(kind: OpKind | null): CategoryDef[] {
  return CATEGORIES.filter((c) => c.kind === kind)
}

export function categoryIcon(name: string): string {
  return CATEGORIES.find((c) => c.name === name)?.icon ?? '•'
}

export const FIXED_EXPENSES = {
  perso: ['Loyer', 'Électricité (CIE)', 'Eau (SODECI)', 'Internet', 'Forfait téléphone', 'Scolarité', 'Transport', 'Assurance', 'Remboursement de crédit'],
  business: ['Loyer du local', 'Salaires', 'Électricité (CIE)', 'Eau (SODECI)', 'Internet', 'Impôts et patente', 'Cotisations CNPS', 'Fournisseur régulier', 'Remboursement de crédit', 'Gardiennage'],
}
