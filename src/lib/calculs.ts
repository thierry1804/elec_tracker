import type { Achat, CompteurMode, Releve } from '../types';

const JOURS_MARGE_ACHAT = 3;
const SEUIL_KWH_ALERTE = 20;
const SEUIL_JOURS_ALERTE = 7;

export interface ConsoEntreReleves {
  dateDebut: string;
  dateFin: string;
  kwhAvant: number;
  kwhApres: number;
  kwhConsommes: number;
  nbJours: number;
  tauxJournalier: number;
}

export function dateStrToLocalEndOfDayMs(date: string): number {
  if (date.includes('T')) return new Date(date).getTime();
  const [y, m, d] = date.split('-').map((v) => Number(v));
  // On suppose `YYYY-MM-DD` et on interprète en heure locale "midi" (12:00) :
  // ça évite les décalages UTC qui cassent le tri.
  const dt = new Date(y, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0);
  return dt.getTime();
}

export function getRelevesTries(releves: Releve[]): Releve[] {
  return [...releves].sort((a, b) => {
    const da = dateStrToLocalEndOfDayMs(a.date);
    const db = dateStrToLocalEndOfDayMs(b.date);
    if (da !== db) return da - db;
    return a.id.localeCompare(b.id);
  });
}

const MS_PAR_JOUR = 24 * 60 * 60 * 1000;
/** Durée minimale entre deux relevés pour éviter des taux aberrants (1 h). */
const NB_JOURS_MIN = 1 / 24;
/** Intervalles < 6h sont exclus du calcul de prévision (extrapolation horaire non fiable). */
const MIN_INTERVAL_JOURS_PREVISION = 6 / 24;
/** Historique minimum (en jours réels) pour afficher une prévision. */
const JOURS_MIN_HISTORIQUE_PREVISION = 2;
/** En dessous de ce nombre de jours d'historique, la prévision est considérée comme peu fiable. */
const JOURS_SEUIL_FIABILITE_PREVISION = 3;

export function getConsommationsEntreReleves(
  releves: Releve[],
  mode: CompteurMode = 'prepaye'
): ConsoEntreReleves[] {
  const tries = getRelevesTries(releves);
  const result: ConsoEntreReleves[] = [];
  for (let i = 1; i < tries.length; i++) {
    const prev = tries[i - 1];
    const curr = tries[i];
    const kwhConsommes =
      mode === 'postpaye'
        ? curr.creditRestantKwh - prev.creditRestantKwh
        : prev.creditRestantKwh - curr.creditRestantKwh;
    const dateDebutMs = dateStrToLocalEndOfDayMs(prev.date);
    const dateFinMs = dateStrToLocalEndOfDayMs(curr.date);
    const deltaMs = dateFinMs - dateDebutMs;
    const nbJours = Math.max(NB_JOURS_MIN, deltaMs / MS_PAR_JOUR);
    const tauxJournalier = kwhConsommes / nbJours;
    result.push({
      dateDebut: prev.date,
      dateFin: curr.date,
      kwhAvant: prev.creditRestantKwh,
      kwhApres: curr.creditRestantKwh,
      kwhConsommes,
      nbJours,
      tauxJournalier,
    });
  }
  return result;
}

/**
 * Achats enregistrés entre deux relevés (date après le 1er relevé, au plus tard au 2e).
 * Sert à comparer le crédit déclaré sur l’achat avec la hausse réelle lue au compteur.
 */
export function findAchatsDansIntervalleReleves(
  achats: Achat[],
  dateDebutReleve: string,
  dateFinReleve: string
): Achat[] {
  const tStart = new Date(dateDebutReleve).getTime();
  const tEnd = new Date(dateFinReleve).getTime();
  const lo = Math.min(tStart, tEnd);
  const hi = Math.max(tStart, tEnd);
  return [...achats]
    .filter((a) => {
      const t = new Date(a.date).getTime();
      return t > lo && t <= hi;
    })
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
}

/**
 * Étendue de l'historique en jours (du premier au dernier relevé).
 */
export function getSpanHistoriqueJours(releves: Releve[]): number {
  const tries = getRelevesTries(releves);
  if (tries.length < 2) return 0;
  const first = dateStrToLocalEndOfDayMs(tries[0].date);
  const last = dateStrToLocalEndOfDayMs(tries[tries.length - 1].date);
  return (last - first) / MS_PAR_JOUR;
}

/**
 * Consommations entre relevés dont l'intervalle est >= 6h.
 * Utilisé pour la prévision pour éviter d'extrapoler à partir de snapshots horaires.
 */
function getConsommationsFiablesPourPrevision(
  releves: Releve[],
  mode: CompteurMode = 'prepaye'
): ConsoEntreReleves[] {
  return getConsommationsEntreReleves(releves, mode).filter(
    (c) => c.nbJours >= MIN_INTERVAL_JOURS_PREVISION && c.kwhConsommes >= 0 && c.tauxJournalier >= 0
  );
}

export function getPrixMoyenArPerKwh(achats: Achat[]): number | null {
  if (achats.length === 0) return null;
  const total = achats.reduce((s, a) => s + a.prixUnitaireArPerKwh, 0);
  return total / achats.length;
}

export function getTauxJournalierRecent(
  releves: Releve[],
  nbJours = 7,
  mode: CompteurMode = 'prepaye'
): number | null {
  const consos = getConsommationsEntreReleves(releves, mode).filter((c) => c.kwhConsommes >= 0 && c.tauxJournalier >= 0);
  if (consos.length === 0) return null;
  const now = Date.now();
  const limit = now - nbJours * 24 * 60 * 60 * 1000;
  const recent = consos.filter((c) => dateStrToLocalEndOfDayMs(c.dateFin) >= limit);
  if (recent.length === 0) return consos[consos.length - 1].tauxJournalier;
  const totalKwh = recent.reduce((s, c) => s + c.kwhConsommes, 0);
  const totalJours = recent.reduce((s, c) => s + c.nbJours, 0);
  return totalJours > 0 ? totalKwh / totalJours : null;
}

const POIDS_SEMAINE = 0.6;
const POIDS_MOIS = 0.3;
const POIDS_GLOBAL = 0.1;

function getTauxSurPeriode(consos: ConsoEntreReleves[], nbJours: number): number | null {
  if (consos.length === 0) return null;
  const now = Date.now();
  const limit = now - nbJours * MS_PAR_JOUR;
  const period = consos.filter((c) => dateStrToLocalEndOfDayMs(c.dateFin) >= limit);
  if (period.length === 0) return null;
  const totalKwh = period.reduce((s, c) => s + c.kwhConsommes, 0);
  const totalJours = period.reduce((s, c) => s + c.nbJours, 0);
  return totalJours > 0 ? totalKwh / totalJours : null;
}

function getTauxJournalierPondereFromConsos(consos: ConsoEntreReleves[]): number | null {
  if (consos.length === 0) return null;
  const taux7 = getTauxSurPeriode(consos, 7);
  const taux30 = getTauxSurPeriode(consos, 30);
  const totalKwh = consos.reduce((s, c) => s + c.kwhConsommes, 0);
  const totalJours = consos.reduce((s, c) => s + c.nbJours, 0);
  const tauxGlobal = totalJours > 0 ? totalKwh / totalJours : null;
  const parts: { poids: number; taux: number }[] = [];
  if (taux7 != null) parts.push({ poids: POIDS_SEMAINE, taux: taux7 });
  if (taux30 != null) parts.push({ poids: POIDS_MOIS, taux: taux30 });
  if (tauxGlobal != null) parts.push({ poids: POIDS_GLOBAL, taux: tauxGlobal });
  if (parts.length === 0) return null;
  const totalPoids = parts.reduce((s, p) => s + p.poids, 0);
  return parts.reduce((s, p) => s + (p.poids / totalPoids) * p.taux, 0);
}

/**
 * Taux journalier moyen pondéré : 7 derniers jours (0.6) + 30 derniers jours (0.3) + global (0.1).
 * Repli sur les périodes disponibles si pas assez de données.
 */
export function getTauxJournalierPondere(
  releves: Releve[],
  mode: CompteurMode = 'prepaye'
): number | null {
  // On ne veut pas que les achats/recharges (qui augmentent le solde) soient interprétés comme de la consommation.
  const consos = getConsommationsEntreReleves(releves, mode).filter((c) => c.kwhConsommes >= 0 && c.tauxJournalier >= 0);
  return getTauxJournalierPondereFromConsos(consos);
}

function getTendanceConsoFromConsos(
  consos: ConsoEntreReleves[],
  firstDateReleves: string
): number {
  if (consos.length < 2) return 0;
  const firstTime = dateStrToLocalEndOfDayMs(firstDateReleves);
  let sumX = 0;
  let sumY = 0;
  let sumXY = 0;
  let sumX2 = 0;
  const n = consos.length;
  for (let i = 0; i < n; i++) {
    const x = (dateStrToLocalEndOfDayMs(consos[i].dateFin) - firstTime) / MS_PAR_JOUR;
    const y = consos[i].tauxJournalier;
    sumX += x;
    sumY += y;
    sumXY += x * y;
    sumX2 += x * x;
  }
  const denom = n * sumX2 - sumX * sumX;
  if (Math.abs(denom) < 1e-10) return 0;
  return (n * sumXY - sumX * sumY) / denom;
}

/**
 * Régression linéaire : taux_journalier en fonction du temps (jours depuis premier relevé).
 * Retourne la pente (kWh/j par jour) ou 0 si pas assez de points.
 */
export function getTendanceConso(releves: Releve[], mode: CompteurMode = 'prepaye'): number {
  // Filtre les intervalles qui correspondent à une recharge (solde qui augmente).
  const consos = getConsommationsEntreReleves(releves, mode).filter((c) => c.kwhConsommes >= 0 && c.tauxJournalier >= 0);
  const tries = getRelevesTries(releves);
  return getTendanceConsoFromConsos(consos, tries[0]?.date ?? '');
}

/**
 * Les relevés vont-ils dans le mauvais sens pour le type du compteur ?
 * Prépayé : le crédit ne baisse jamais et aucun achat n'explique la hausse. Postpayé : l'index baisse à chaque relevé.
 * Il faut au moins deux intervalles pour conclure.
 */
export function isTypeCompteurSuspect(
  releves: Releve[],
  mode: CompteurMode,
  nbAchats: number
): boolean {
  const consos = getConsommationsEntreReleves(releves, mode);
  if (consos.length < 2) return false;
  return mode === 'postpaye'
    ? consos.every((c) => c.kwhConsommes < 0)
    : nbAchats === 0 && consos.every((c) => c.kwhConsommes <= 0);
}

/**
 * Indique si la prévision est basée sur peu de données (moins de 3 jours d'historique).
 */
export function isPrevisionPeuFiable(releves: Releve[]): boolean {
  return getSpanHistoriqueJours(releves) < JOURS_SEUIL_FIABILITE_PREVISION;
}

/**
 * Message d'avertissement quand la prévision est affichée mais peu fiable, ou quand elle est indisponible.
 */
export function getMessageAvertissementPrevision(
  releves: Releve[],
  mode: CompteurMode = 'prepaye'
): string | null {
  const spanJours = getSpanHistoriqueJours(releves);
  const consosFiables = getConsommationsFiablesPourPrevision(releves, mode);

  if (releves.length < 2) return null;
  if (spanJours < JOURS_MIN_HISTORIQUE_PREVISION) {
    return 'Ajoutez des relevés sur au moins 2 jours pour afficher la prévision.';
  }
  if (consosFiables.length === 0) {
    return 'Prévision indisponible : aucun intervalle ≥ 6h entre relevés. Saisir des relevés à heures régulières (matin + soir) sur plusieurs jours.';
  }
  if (spanJours < JOURS_SEUIL_FIABILITE_PREVISION) {
    return 'Prévision basée sur moins de 3 jours de données, peu fiable. Saisir des relevés à heures régulières (matin + soir) pendant 7 jours pour améliorer.';
  }
  return null;
}

/**
 * Taux de prédiction = moyenne pondérée × coefficient tendance.
 * N'utilise que les intervalles >= 6h pour éviter l'extrapolation à partir de snapshots horaires.
 * Retourne null si l'historique couvre moins de 2 jours ou s'il n'y a aucun intervalle fiable.
 */
export function getTauxJournalierPrediction(
  releves: Releve[],
  mode: CompteurMode = 'prepaye'
): number | null {
  const spanJours = getSpanHistoriqueJours(releves);
  if (spanJours < JOURS_MIN_HISTORIQUE_PREVISION) return null;

  const consosFiables = getConsommationsFiablesPourPrevision(releves, mode);
  if (consosFiables.length === 0) return null;

  const tauxPondere = getTauxJournalierPondereFromConsos(consosFiables);
  if (tauxPondere == null || tauxPondere <= 0) return null;

  const tries = getRelevesTries(releves);
  const pente = getTendanceConsoFromConsos(consosFiables, tries[0]?.date ?? '');
  const variationParSemaine = (pente * 7) / tauxPondere;
  const coefficientTendance = Math.max(0.85, Math.min(1.15, 1 + variationParSemaine));
  return tauxPondere * coefficientTendance;
}

/** Marge relative pour l'intervalle de confiance (écart-type des taux ou 15 % par défaut). Utilise les intervalles >= 6h pour éviter une bande trop large. */
export function getMargeIntervalleConfiance(
  releves: Releve[],
  mode: CompteurMode = 'prepaye'
): number {
  const consos = getConsommationsFiablesPourPrevision(releves, mode);
  if (consos.length < 2) return 0.15;
  const tauxPondere = getTauxJournalierPondereFromConsos(consos) ?? 0;
  if (tauxPondere <= 0) return 0.15;
  const mean = consos.reduce((s, c) => s + c.tauxJournalier, 0) / consos.length;
  const variance =
    consos.reduce((s, c) => s + (c.tauxJournalier - mean) ** 2, 0) / consos.length;
  const std = Math.sqrt(variance);
  const marge = std / tauxPondere;
  return Math.min(0.35, Math.max(0.08, marge));
}

/**
 * Date d'épuisement estimée à partir de la date de référence (date du dernier relevé)
 * et du solde à cette date. Doit utiliser la même référence que la courbe de prévision.
 */
export function getDateEpuisementEstimee(
  kwhRestants: number,
  tauxJournalier: number,
  dateDernierReleve: string
): Date | null {
  if (tauxJournalier <= 0) return null;
  const d = new Date(dateDernierReleve);
  d.setHours(0, 0, 0, 0);
  const jours = kwhRestants / tauxJournalier;
  d.setDate(d.getDate() + Math.floor(jours));
  return d;
}

export function getJoursRestants(dateEpuisement: Date | null): number | null {
  if (!dateEpuisement) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const ep = new Date(dateEpuisement);
  ep.setHours(0, 0, 0, 0);
  const diff = Math.round((ep.getTime() - today.getTime()) / (24 * 60 * 60 * 1000));
  return Math.max(0, diff);
}

export function getProchainAchatSuggere(dateEpuisement: Date | null): Date | null {
  if (!dateEpuisement) return null;
  const d = new Date(dateEpuisement);
  d.setDate(d.getDate() - JOURS_MARGE_ACHAT);
  return d;
}

/** Suggestion de kWh à acheter pour ~7 jours d'autonomie (pour affichage CTA). */
export function getKwhAchatSuggere(tauxJournalier: number | null): number | null {
  if (tauxJournalier == null || tauxJournalier <= 0) return null;
  return Math.max(10, Math.round(tauxJournalier * 7));
}

export function getCoutMensuelEstime(tauxJournalier: number, prixMoyenArPerKwh: number): number {
  const kwhMois = tauxJournalier * 30;
  return Math.round(kwhMois * prixMoyenArPerKwh);
}

export function isAlerteCreditFaible(kwhRestants: number, joursRestants: number | null): boolean {
  if (kwhRestants < SEUIL_KWH_ALERTE) return true;
  if (joursRestants !== null && joursRestants < SEUIL_JOURS_ALERTE) return true;
  return false;
}

export function getDonneesGraphiqueSolde(
  releves: Releve[]
): { date: string; solde: number; envoyeJiramaLe?: string; releveId?: string }[] {
  return getRelevesTries(releves).map((r) => ({
    releveId: r.id,
    date: r.date,
    solde: r.creditRestantKwh,
    ...(r.envoyeJiramaLe ? { envoyeJiramaLe: r.envoyeJiramaLe } : {}),
  }));
}

/**
 * Retourne les points de la courbe de prévision d'épuisement (taux pondéré × tendance).
 */
export function getDonneesPrevisionSolde(
  releves: Releve[],
  mode: CompteurMode = 'prepaye'
): { date: string; solde: number }[] {
  const tries = getRelevesTries(releves);
  if (tries.length === 0) return [];
  const taux = getTauxJournalierPrediction(releves, mode);
  if (taux == null || taux <= 0) return [];
  const dernier = tries[tries.length - 1];
  const result: { date: string; solde: number }[] = [];
  const toIso = (d: Date) => d.toISOString().slice(0, 10);
  let date = new Date(dernier.date);
  date.setDate(date.getDate() + 1);
  let solde = Math.max(0, dernier.creditRestantKwh - taux);
  while (solde > 0.01) {
    result.push({ date: toIso(date), solde });
    date.setDate(date.getDate() + 1);
    solde -= taux;
  }
  result.push({ date: toIso(date), solde: 0 });
  return result;
}

/**
 * Retourne la prévision avec intervalle de confiance (min/max) pour la bande grisée.
 */
export function getDonneesPrevisionAvecIntervalle(
  releves: Releve[],
  mode: CompteurMode = 'prepaye'
): { date: string; solde: number; soldeMin: number; soldeMax: number }[] {
  const taux = getTauxJournalierPrediction(releves, mode);
  if (taux == null || taux <= 0) return [];
  return getDonneesPrevisionAvecIntervalleFromTaux(releves, taux, mode);
}

/**
 * Même courbe de prévision à partir d’un taux journalier donné (ex. fourni par l’IA).
 */
export function getDonneesPrevisionAvecIntervalleFromTaux(
  releves: Releve[],
  tauxJournalier: number,
  mode: CompteurMode = 'prepaye'
): { date: string; solde: number; soldeMin: number; soldeMax: number }[] {
  const tries = getRelevesTries(releves);
  if (tries.length === 0 || tauxJournalier <= 0) return [];
  const marge = getMargeIntervalleConfiance(releves, mode);
  const tauxMin = tauxJournalier * (1 - marge);
  const tauxMax = tauxJournalier * (1 + marge);
  const dernier = tries[tries.length - 1];
  const toIso = (d: Date) => d.toISOString().slice(0, 10);
  const result: { date: string; solde: number; soldeMin: number; soldeMax: number }[] = [];
  let date = new Date(dernier.date);
  date.setDate(date.getDate() + 1);
  let solde = Math.max(0, dernier.creditRestantKwh - tauxJournalier);
  let soldeMin = Math.max(0, dernier.creditRestantKwh - tauxMax);
  let soldeMax = Math.max(0, dernier.creditRestantKwh - tauxMin);
  while (solde > 0.01 || soldeMax > 0.01) {
    result.push({
      date: toIso(date),
      solde: Math.max(0, solde),
      soldeMin: Math.max(0, soldeMin),
      soldeMax: Math.max(0, soldeMax),
    });
    date.setDate(date.getDate() + 1);
    solde -= tauxJournalier;
    soldeMin -= tauxMax;
    soldeMax -= tauxMin;
  }
  result.push({ date: toIso(date), solde: 0, soldeMin: 0, soldeMax: 0 });
  return result;
}

export interface ProjectionIndexMois {
  /** Un point par jour, du lendemain du dernier relevé à la fin du mois courant. */
  points: { date: string; solde: number; soldeMin: number; soldeMax: number }[];
  /** Index attendu le dernier jour du mois, au rythme actuel. */
  indexFinMois: number;
  /** Consommation estimée sur le mois entier (index de fin de mois moins index au 1er du mois). */
  consoMois: number;
  /** Aucun relevé avant le 1er du mois : la consommation est comptée depuis le premier relevé du mois. */
  depuisPremierReleve: boolean;
}

const MS_JOUR = 24 * 60 * 60 * 1000;

function jourLocalIso(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Projection de l'index d'un compteur postpayé jusqu'à la fin du mois courant, à partir du taux journalier,
 * avec la même fourchette de confiance que la prévision de crédit.
 * Renvoie null s'il n'y a rien à projeter (taux nul, dernier relevé le dernier jour du mois ou trop ancien).
 */
export function getProjectionIndexFinDeMois(
  releves: Releve[],
  tauxJournalier: number,
  now: Date = new Date()
): ProjectionIndexMois | null {
  const tries = getRelevesTries(releves);
  if (tries.length === 0 || !(tauxJournalier > 0)) return null;
  const dernier = tries[tries.length - 1];

  const debutDernierJour = new Date(dateStrToLocalEndOfDayMs(dernier.date));
  debutDernierJour.setHours(0, 0, 0, 0);
  const finDuMois = new Date(now.getFullYear(), now.getMonth() + 1, 0);
  const debutDuMois = new Date(now.getFullYear(), now.getMonth(), 1);
  if (debutDernierJour.getTime() >= finDuMois.getTime()) return null;
  if (now.getTime() - debutDernierJour.getTime() > 31 * MS_JOUR) return null;

  const marge = getMargeIntervalleConfiance(releves, 'postpaye');
  const tauxMin = tauxJournalier * (1 - marge);
  const tauxMax = tauxJournalier * (1 + marge);
  const base = dernier.creditRestantKwh;

  const points: ProjectionIndexMois['points'] = [];
  for (let k = 1; ; k++) {
    const jour = new Date(debutDernierJour.getTime());
    jour.setDate(jour.getDate() + k);
    if (jour.getTime() > finDuMois.getTime()) break;
    points.push({
      date: jourLocalIso(jour),
      solde: base + tauxJournalier * k,
      soldeMin: base + tauxMin * k,
      soldeMax: base + tauxMax * k,
    });
  }
  if (points.length === 0) return null;
  const indexFinMois = points[points.length - 1].solde;

  // Index au 1er du mois : interpolé entre les deux relevés qui l'encadrent, sinon premier relevé du mois.
  const ms = (r: Releve) => dateStrToLocalEndOfDayMs(r.date);
  const avant = [...tries].reverse().find((r) => ms(r) < debutDuMois.getTime());
  const apres = tries.find((r) => ms(r) >= debutDuMois.getTime());
  let indexDebutMois: number;
  let depuisPremierReleve = false;
  if (avant && apres) {
    const span = ms(apres) - ms(avant);
    const part = span > 0 ? (debutDuMois.getTime() - ms(avant)) / span : 0;
    indexDebutMois = avant.creditRestantKwh + (apres.creditRestantKwh - avant.creditRestantKwh) * part;
  } else if (apres) {
    indexDebutMois = apres.creditRestantKwh;
    depuisPremierReleve = true;
  } else {
    // Tous les relevés sont avant le 1er du mois : index au 1er extrapolé au rythme actuel.
    const joursAvantDebut = Math.max(0, (debutDuMois.getTime() - debutDernierJour.getTime()) / MS_JOUR);
    indexDebutMois = base + tauxJournalier * joursAvantDebut;
  }
  return { points, indexFinMois, consoMois: Math.max(0, indexFinMois - indexDebutMois), depuisPremierReleve };
}

/**
 * Données du graphique de consommation, regroupées par jour calendaire
 * (plusieurs intervalles entre relevés le même jour sont additionnés).
 */
export function getDonneesGraphiqueConso(
  releves: Releve[],
  mode: CompteurMode = 'prepaye'
): { label: string; conso: number; dateIso: string }[] {
  const consos = getConsommationsEntreReleves(releves, mode).filter((c) => c.kwhConsommes >= 0 && c.tauxJournalier >= 0);
  const parJour = new Map<string, number>();
  for (const c of consos) {
    const d = new Date(dateStrToLocalEndOfDayMs(c.dateFin));
    const jour = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    parJour.set(jour, (parJour.get(jour) ?? 0) + c.kwhConsommes);
  }
  return [...parJour.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([dateIso, kwh]) => ({
      dateIso,
      label: new Date(dateIso + 'T12:00:00').toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }),
      conso: Math.round(kwh * 100) / 100,
    }));
}
