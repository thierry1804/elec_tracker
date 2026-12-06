import type { Achat, AppSettings, Releve } from '../types';
import { dateStrToLocalEndOfDayMs } from './calculs';

export interface PalierDetecte {
  seuilKwh: number;
  prixArPerKwh: number;
}

export interface AnalysePaliers {
  paliers: PalierDetecte[];
  message: string;
}

/**
 * Détecte les paliers tarifaires JIRAMA à partir de l'historique des achats.
 * On cherche des clusters de prix unitaires distincts corrélés à la quantité achetée.
 * Retourne null si pas assez de données ou si un seul palier est détecté.
 */
export function detecterPaliersJirama(achats: Achat[]): AnalysePaliers | null {
  if (achats.length < 3) return null;

  // Regrouper les prix unitaires en clusters (tolérance de 5%)
  const prixList = achats
    .map((a) => ({ prix: a.prixUnitaireArPerKwh, kwh: a.creditKwh }))
    .filter((p) => p.prix > 0 && p.kwh > 0)
    .sort((a, b) => a.prix - b.prix);

  if (prixList.length < 3) return null;

  // K-means simplifié : on cherche 2 ou 3 clusters de prix
  const allPrix = prixList.map((p) => p.prix);
  const min = allPrix[0];
  const max = allPrix[allPrix.length - 1];

  // Si l'écart max-min < 10%, un seul palier
  if ((max - min) / min < 0.10) return null;

  // Séparation en 2 clusters par l'écart maximal entre prix consécutifs triés
  let maxGap = 0;
  let splitIdx = 0;
  for (let i = 1; i < allPrix.length; i++) {
    const gap = allPrix[i] - allPrix[i - 1];
    if (gap > maxGap) {
      maxGap = gap;
      splitIdx = i;
    }
  }

  // Pas de séparation significative
  if (maxGap / min < 0.08) return null;

  const cluster1 = prixList.slice(0, splitIdx);
  const cluster2 = prixList.slice(splitIdx);

  if (cluster1.length === 0 || cluster2.length === 0) return null;

  const avgPrix1 = cluster1.reduce((s, p) => s + p.prix, 0) / cluster1.length;
  const avgPrix2 = cluster2.reduce((s, p) => s + p.prix, 0) / cluster2.length;
  const avgKwh1 = cluster1.reduce((s, p) => s + p.kwh, 0) / cluster1.length;
  const avgKwh2 = cluster2.reduce((s, p) => s + p.kwh, 0) / cluster2.length;

  // Le palier à prix bas correspond généralement aux petites quantités (tranche 1)
  const paliers: PalierDetecte[] = [
    {
      seuilKwh: Math.round(Math.min(avgKwh1, avgKwh2)),
      prixArPerKwh: Math.round(Math.min(avgPrix1, avgPrix2) * 100) / 100,
    },
    {
      seuilKwh: Math.round(Math.max(avgKwh1, avgKwh2)),
      prixArPerKwh: Math.round(Math.max(avgPrix1, avgPrix2) * 100) / 100,
    },
  ];

  const message = paliers
    .map((p, i) =>
      i === 0
        ? `Tranche 1 (≤ ~${p.seuilKwh} kWh) : ~${p.prixArPerKwh} Ar/kWh`
        : `Tranche 2 (> ~${paliers[0].seuilKwh} kWh) : ~${p.prixArPerKwh} Ar/kWh`
    )
    .join(' · ');

  return { paliers, message };
}

export const JIRAMA_JOUR_DEBUT_DEFAUT = 18;
export const JIRAMA_JOUR_FIN_DEFAUT = 22;

export interface FenetreJirama {
  debut: number;
  fin: number;
}

export type EtatJirama =
  | { phase: 'avant'; joursAvantOuverture: number }
  | { phase: 'ouverte'; joursRestants: number; releve: Releve | null; envoye: boolean }
  | { phase: 'passee' };

function jourValide(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 28;
}

/** Fenêtre d'envoi configurée ; valeurs par défaut si absente ou incohérente. */
export function fenetreJirama(
  s: Pick<AppSettings, 'jiramaJourDebut' | 'jiramaJourFin'>,
): FenetreJirama {
  const { jiramaJourDebut: debut, jiramaJourFin: fin } = s;
  if (jourValide(debut) && jourValide(fin) && debut <= fin) return { debut, fin };
  return { debut: JIRAMA_JOUR_DEBUT_DEFAUT, fin: JIRAMA_JOUR_FIN_DEFAUT };
}

export function etatFenetreJirama(
  maintenant: Date,
  fenetre: FenetreJirama,
  releves: Releve[],
): EtatJirama {
  const jour = maintenant.getDate();
  if (jour < fenetre.debut) return { phase: 'avant', joursAvantOuverture: fenetre.debut - jour };
  if (jour > fenetre.fin) return { phase: 'passee' };

  const annee = maintenant.getFullYear();
  const mois = maintenant.getMonth();
  const dansFenetre = releves
    .map((r) => ({ r, d: new Date(dateStrToLocalEndOfDayMs(r.date)) }))
    .filter(
      ({ d }) =>
        d.getFullYear() === annee &&
        d.getMonth() === mois &&
        d.getDate() >= fenetre.debut &&
        d.getDate() <= fenetre.fin,
    )
    .sort((a, b) => a.d.getTime() - b.d.getTime() || a.r.id.localeCompare(b.r.id));
  const releve = dansFenetre.length ? dansFenetre[dansFenetre.length - 1].r : null;
  return {
    phase: 'ouverte',
    joursRestants: fenetre.fin - jour + 1,
    releve,
    envoye: !!releve?.envoyeJiramaLe,
  };
}

/** Index à saisir : partie entière, chiffres seuls. */
export function indexAEnvoyer(index: number): string {
  if (!Number.isFinite(index)) throw new RangeError('Index non fini');
  return String(Math.floor(index));
}

const URL_JIRAMA_LONGUEUR_MAX = 255;

const LABEL_HOTE = /^[A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/;

/** Nom d'hôte accepté par PHP FILTER_VALIDATE_URL : IPv6 entre crochets, ou labels alphanumériques (un point final toléré). */
function hoteValide(hote: string): boolean {
  if (hote.startsWith('[') && hote.endsWith(']')) return true;
  const sansPoint = hote.endsWith('.') ? hote.slice(0, -1) : hote;
  return sansPoint.length <= 253 && sansPoint.split('.').every((l) => LABEL_HOTE.test(l));
}

/**
 * Adresse JIRAMA normalisée (schéma en minuscules, chemin encodé), ou null si le serveur la refuserait :
 * https uniquement, hôte non vide, pas d'identifiants, ASCII seul, 255 caractères maximum.
 */
export function normaliserUrlJirama(url: string): string | null {
  try {
    const u = new URL(url.trim());
    if (u.protocol !== 'https:' || !u.hostname || u.username || u.password) return null;
    if (!hoteValide(u.hostname)) return null;
    const href = u.href;
    if (href.length > URL_JIRAMA_LONGUEUR_MAX || !/^[\x21-\x7e]+$/.test(href)) return null;
    return href;
  } catch {
    return null;
  }
}

export function urlJiramaValide(url: string): boolean {
  return normaliserUrlJirama(url) !== null;
}

/** Texte du champ adresse après changement de la valeur enregistrée : garde la saisie si elle se normalise en cette valeur. */
export function texteUrlSynchronise(saisie: string, enregistre: string): string {
  return normaliserUrlJirama(saisie) === enregistre ? saisie : texteChampSynchronise(saisie, enregistre);
}

export function appliquerEnvoiJirama(
  releves: Releve[],
  id: string,
  quand: string | null,
): Releve[] {
  return releves.map((r) => {
    if (r.id !== id) return r;
    if (quand === null) {
      const { envoyeJiramaLe: _retire, ...reste } = r;
      void _retire;
      return reste;
    }
    return { ...r, envoyeJiramaLe: quand };
  });
}

export interface ReglagesJirama {
  url: string;
  debut: string;
  fin: string;
}

export interface ValidationJirama {
  erreurUrl: string | null;
  erreurJours: string | null;
}

/** Valide la saisie des réglages JIRAMA (champs texte). Vide = non renseigné. */
export function validerReglagesJirama({ url, debut, fin }: ReglagesJirama): ValidationJirama {
  let erreurUrl: string | null = null;
  if (url.trim() && !urlJiramaValide(url)) {
    erreurUrl = "Adresse https:// invalide (sans identifiant, 255 caractères maximum).";
  }
  let erreurJours: string | null = null;
  const d = debut.trim();
  const f = fin.trim();
  if (d || f) {
    const nd = Number(d);
    const nf = Number(f);
    if (!d || !f) {
      erreurJours = 'Renseignez le jour de début et le jour de fin.';
    } else if (![nd, nf].every((n) => Number.isInteger(n) && n >= 1 && n <= 28)) {
      erreurJours = 'Les jours doivent être des nombres entiers de 1 à 28.';
    } else if (nf < nd) {
      erreurJours = 'Le jour de fin doit être après le jour de début.';
    }
  }
  return { erreurUrl, erreurJours };
}

/** Texte à afficher dans un champ après changement de la valeur enregistrée : garde la saisie si elle n'en diffère que par des espaces. */
export function texteChampSynchronise(saisie: string, enregistre: string): string {
  return saisie.trim() === enregistre ? saisie : enregistre;
}
