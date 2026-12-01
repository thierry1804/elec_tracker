import { apiRequest, NetworkError } from './api';

export type PlanId = 'free' | 'premium';
export type PaymentMethod = 'mvola' | 'orange_money' | 'airtel_money' | 'autre';

export interface PaymentRequestRow {
  id: number;
  months: number;
  amountAr: number;
  method: PaymentMethod;
  reference: string;
  status: 'pending' | 'approved' | 'rejected';
  createdAt: string;
  decidedAt: string | null;
  note: string | null;
}

export interface Billing {
  plan: PlanId;
  planUntil: string | null;
  /** `null` = illimité. */
  limits: { maxCompteurs: number | null; aiPerMonth: number | null };
  usage: { compteurs: number; aiThisMonth: number };
  prices: { monthAr: number; yearAr: number };
  instructions: string;
  methods: PaymentMethod[];
  requests: PaymentRequestRow[];
}

export const METHOD_LABELS: Record<PaymentMethod, string> = {
  mvola: 'MVola',
  orange_money: 'Orange Money',
  airtel_money: 'Airtel Money',
  autre: 'Autre',
};

/** État de l'abonnement ; `null` si le serveur est injoignable (l'app ne bloque alors rien : le serveur tranche). */
export async function fetchBilling(): Promise<Billing | null> {
  try {
    const r = await apiRequest('GET', '/billing');
    return r.status === 200 ? (r.data as Billing) : null;
  } catch (e) {
    if (e instanceof NetworkError) return null;
    throw e;
  }
}

export async function requestPremium(input: {
  months: number;
  method: PaymentMethod;
  reference: string;
}): Promise<PaymentRequestRow> {
  const r = await apiRequest('POST', '/billing/requests', input, 'application/json');
  if (r.status === 201) return r.data as PaymentRequestRow;
  throw new Error(r.data?.detail ?? `Demande impossible (${r.status}).`);
}

/** Prix en Ar : le tarif annuel s'applique par tranche de 12 mois (identique au serveur). */
export function priceFor(months: number, prices: { monthAr: number; yearAr: number }): number {
  return Math.floor(months / 12) * prices.yearAr + (months % 12) * prices.monthAr;
}

/** Peut-on ajouter un compteur ? `total` = compteurs déjà présents, principal compris. Inconnu → oui (le serveur tranche). */
export function canAddCompteur(billing: Billing | null, total: number): boolean {
  const max = billing?.limits.maxCompteurs;
  return max == null || total < max;
}

/** Jours restants avant la fin du premium ; `null` si sans échéance ou gratuit. */
export function daysLeft(billing: Billing, now: Date = new Date()): number | null {
  if (billing.plan !== 'premium' || !billing.planUntil) return null;
  return Math.max(0, Math.ceil((new Date(billing.planUntil).getTime() - now.getTime()) / 86_400_000));
}

export const DURATIONS = [1, 3, 6, 12] as const;

/** Durée demandée par un lien (`?duree=12`) ; 3 mois par défaut ou si la valeur est inconnue. */
export function initialMonths(raw: string | null): number {
  const n = Number(raw);
  return (DURATIONS as readonly number[]).includes(n) ? n : 3;
}
