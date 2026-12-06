import type { Releve } from '../types';
import { formatNombreSouple } from './format';
import { dateStrToLocalEndOfDayMs, getRelevesTries, getTauxJournalierPrediction } from './calculs';

const MS_PAR_JOUR = 24 * 60 * 60 * 1000;
const JOURS_MIN_INTERVALLE = 2;

export interface PrecisionReleve {
  releveId: string;
  date: string;
  prevu: number;
  reel: number;
  /** reel − prevu, en kWh. */
  ecart: number;
  /** Écart signé en % de la consommation prévue depuis le relevé précédent. */
  ecartPct: number;
}

/**
 * Pour chaque relevé n, compare l'index réel à celui prévu à partir des seuls
 * relevés jusqu'à n−1 (postpayé : l'index monte).
 */
export function precisionPrevisions(releves: Releve[]): PrecisionReleve[] {
  const tries = getRelevesTries(releves);
  const result: PrecisionReleve[] = [];
  for (let n = 2; n < tries.length; n++) {
    const precedent = tries[n - 1];
    const courant = tries[n];
    const jours =
      (dateStrToLocalEndOfDayMs(courant.date) - dateStrToLocalEndOfDayMs(precedent.date)) / MS_PAR_JOUR;
    if (!Number.isFinite(jours) || jours < JOURS_MIN_INTERVALLE) continue;
    const taux = getTauxJournalierPrediction(tries.slice(0, n), 'postpaye');
    if (taux == null || !Number.isFinite(taux) || taux <= 0) continue;
    const consoPrevue = taux * jours;
    if (!Number.isFinite(consoPrevue) || consoPrevue <= 0) continue;
    const prevu = precedent.creditRestantKwh + consoPrevue;
    const reel = courant.creditRestantKwh;
    const ecart = reel - prevu;
    result.push({
      releveId: courant.id,
      date: courant.date,
      prevu,
      reel,
      ecart,
      ecartPct: (ecart / consoPrevue) * 100,
    });
  }
  return result;
}

/** Moyenne des écarts absolus (en %) sur les `derniers` lignes ; null sous 3 lignes. */
export function syntheseEcart(
  p: PrecisionReleve[],
  derniers = 6
): { ecartMoyenPct: number; nombre: number } | null {
  const retenues = p.slice(-Math.max(0, derniers));
  if (retenues.length < 3) return null;
  const somme = retenues.reduce((s, l) => s + Math.abs(l.ecartPct), 0);
  return { ecartMoyenPct: somme / retenues.length, nombre: retenues.length };
}

/** Précisions indexées par identifiant de relevé (deux relevés d'une même date restent distincts). */
export function precisionParReleve(releves: Releve[]): Map<string, PrecisionReleve> {
  return new Map(precisionPrevisions(releves).map((p) => [p.releveId, p]));
}

/** « Prévu 130 · Réel 128 (écart −2 kWh) » pour la confirmation d'un relevé. */
export function messagePrevuReel(p: PrecisionReleve): string {
  const abs = Math.round(Math.abs(p.ecart) * 100) / 100;
  const signe = abs === 0 ? '' : p.ecart > 0 ? '+' : '\u2212';
  return `Prévu ${formatNombreSouple(p.prevu)} · Réel ${formatNombreSouple(p.reel)} (écart ${signe}${formatNombreSouple(abs)} kWh)`;
}

/** Ligne du tableau de bord : écart moyen absolu sur les derniers relevés. */
export function ligneEcartMoyen(s: { ecartMoyenPct: number; nombre: number }): string {
  return `Prévisions : écart moyen ±${formatNombreSouple(Math.round(s.ecartMoyenPct), 0)} % sur les ${s.nombre} derniers relevés`;
}
