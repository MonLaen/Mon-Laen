export type SpaceType = 'perso' | 'business'
export type PaymentType = 'cash' | 'wave' | 'orange' | 'mtn' | 'moov' | 'bank'
export type OpKind = 'in' | 'out' | 'transfer'
export type Source = 'text' | 'voice' | 'manual' | 'sms'

export interface PaymentMethod {
  type: PaymentType
  initialBalance: number
}

export interface Space {
  id: string
  type: SpaceType
  name: string // nom court : « Boutique »
  description: string // « Boutique de tissus »
  nicknames: string[]
  color: string
  icon: string
  currency: string
  archived: boolean
  paymentMethods: PaymentMethod[]
  /** Budget mensuel : montant que l'utilisateur s'autorise à dépenser chaque mois (absent ou 0 = pas de budget) */
  budget?: number
  order: number
  createdAt: string
  updatedAt: string
}

export interface Operation {
  id: string
  kind: OpKind
  amount: number
  currency: string
  spaceId: string // pour un transfert : espace d'origine
  toSpaceId?: string // transfert : espace de destination
  payment: PaymentType
  toPayment?: PaymentType
  category: string
  date: string // AAAA-MM-JJ
  description: string
  party?: string
  source: Source
  originalText?: string
  confidence?: number
  corrected: boolean
  status: 'valid' | 'cancelled'
  createdAt: string
  updatedAt: string
}

export interface HistoryEntry {
  id?: number
  opId: string
  field: string
  oldValue: string
  newValue: string
  at: string
}

export interface CashDay {
  id: string // `${spaceId}_${date}`
  spaceId: string
  date: string
  opening: number
  counted?: number
  diff?: number
  explanation?: string
  closedAt?: string
}

export interface PendingPhrase {
  id?: number
  text: string
  source: Source
  createdAt: string
  audio?: Blob
}

export interface Learned {
  word: string
  category: string
  kind: OpKind
}

export interface Reminder {
  id: string
  spaceId: string
  name: string
  amount: number
  dueDay: number
  notifyDays: 1 | 3 | 7
  active: boolean
  custom: boolean
  createdAt: string
}

export interface AdvisorQuestion {
  id?: number
  spaceId: string // 'all' possible
  question: string
  answer: string
  at: string
}

export interface Profile {
  name: string
  contact: string
  contactType: 'phone' | 'email'
  country: string
  plan: 'free' | 'pro'
  consentImprove: boolean
  consentImproveAt?: string
  createdAt: string
}

export interface Settings {
  eveningHour: string // "20:00"
  dailyReminder: boolean
  alerts: boolean
  hideAmounts: boolean
  defaultSpaceId?: string
  useDefaultSpace: boolean
  pinHash?: string
}

/** Opération proposée par l'analyseur, avant validation */
export interface Draft {
  kind: OpKind | null
  amount: number | null
  amountText?: string
  spaceId: string | null
  toSpaceId?: string | null
  payment: PaymentType
  toPayment?: PaymentType
  category: string
  date: string
  description: string
  party?: string
  originalText: string
  source: Source
  uncertain: Partial<Record<'kind' | 'amount' | 'space' | 'payment' | 'category' | 'date', boolean>>
}
