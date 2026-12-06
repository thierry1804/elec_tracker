export interface Achat {
  id: string;
  date: string; // ISO
  montantAr: number;
  creditKwh: number;
  prixUnitaireArPerKwh: number;
}

export interface Releve {
  id: string;
  date: string; // ISO
  creditRestantKwh: number;
  /** Relevé créé automatiquement avec un achat (solde théorique). L’affichage du solde utilise le dernier relevé manuel. */
  fromAchat?: boolean;
  /** Date (ISO UTC) à laquelle le relevé a été envoyé à la JIRAMA. Absent = non envoyé. */
  envoyeJiramaLe?: string;
}

export interface AppData {
  achats: Achat[];
  releves: Releve[];
}

export type TabId = 'dashboard' | 'releves' | 'achats' | 'parametres';

/** Prépayé : crédit restant qui baisse. Postpayé : index cumulé qui monte. */
export type CompteurMode = 'prepaye' | 'postpaye';

export interface Compteur {
  id: string;
  nom: string;
  mode: CompteurMode;
}


export type ModelTier = 'light' | 'balanced';

/** Paramètres pour l’assistant IA embarqué (WebLLM). */
export interface EmbeddedAiSettings {
  enabled: boolean;
  modelTier: ModelTier;
  /** ISO date du dernier téléchargement réussi du modèle actif. */
  downloadedAt?: string;
}

/** Objectif / budget mensuel (optionnel). */
export interface AppSettings {
  budgetMensuelAr?: number;
  objectifKwhMois?: number;
  /** Unité d'affichage des montants. */
  uniteAffichage?: 'ar' | 'kar';
  /** Arrondi des montants. */
  arrondiMontant?: 'entier' | 'decimales';
  /** Période par défaut des graphiques (jours ou tout). */
  periodeGraphiques?: '7' | '30' | '90' | 'tout';
  /** Notes persistantes par mois (clé au format YYYY-MM). */
  evenementsParMois?: Record<string, string>;
  /** Liste des compteurs (multi-logement). */
  compteurs?: Compteur[];
  /** ID du compteur actuellement sélectionné. */
  compteurActifId?: string;
  /** Type du compteur principal (stockage sans id). Absent = prépayé. */
  modePrincipal?: CompteurMode;
  /** Nom du compteur principal. Absent = « Principal ». */
  nomPrincipal?: string;
  /** Adresse https du formulaire de relevé JIRAMA. */
  jiramaUrl?: string;
  /** Premier jour du mois (1–28) où l'envoi à la JIRAMA est ouvert. */
  jiramaJourDebut?: number;
  /** Dernier jour du mois (1–28) où l'envoi à la JIRAMA est ouvert. */
  jiramaJourFin?: number;
}
