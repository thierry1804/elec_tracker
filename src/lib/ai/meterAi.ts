import { apiRequest, NetworkError } from '../api';

export interface AiModelInfo {
  id: string;
  label: string;
  inputPerMTok: number;
  outputPerMTok: number;
}

export interface AiConfig {
  enabled: boolean;
  hasKey: boolean;
  keyHint: string | null;
  model: string;
  models: AiModelInfo[];
  dailyLimit: number;
  usedToday: number;
  /** Plafond du plan gratuit (`null` = illimité) et lectures déjà faites ce mois-ci. */
  monthlyLimit?: number | null;
  usedThisMonth?: number;
}

export interface AiCallRow {
  id: number;
  date: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  status: 'ok' | 'echec';
  errorCode: string | null;
  resultValue: number | null;
}

export interface AiTotals {
  calls: number;
  costUsd: number;
  inputTokens: number;
  outputTokens: number;
}

export interface AiUsage {
  totals: { all: AiTotals; month: AiTotals };
  calls: AiCallRow[];
}

export interface AiUsageInfo {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  model: string;
}

export interface AiCandidate {
  value: number;
  confidence: 'high' | 'medium' | 'low';
  label: string;
}

export interface AiReading {
  candidates: AiCandidate[];
  usage: AiUsageInfo;
}

export class AiReadError extends Error {
  constructor(
    message: string,
    public code: string,
    public usage: AiUsageInfo | null,
  ) {
    super(message);
    this.name = 'AiReadError';
  }
}

const JSON_TYPE = 'application/json';

export async function fetchAiConfig(): Promise<AiConfig | null> {
  try {
    const r = await apiRequest('GET', '/ai/config');
    return r.status === 200 ? (r.data as AiConfig) : null;
  } catch {
    return null;
  }
}

/** Envoie les réglages modifiés ; `apiKey: null` supprime la clé. Lève une Error avec le message du serveur. */
export async function saveAiConfig(patch: { enabled?: boolean; apiKey?: string | null; model?: string }): Promise<AiConfig> {
  let r;
  try {
    r = await apiRequest('PUT', '/ai/config', patch, JSON_TYPE);
  } catch (e) {
    throw e instanceof NetworkError ? new Error('Serveur injoignable : réessayez en ligne.') : e;
  }
  if (r.status !== 200) throw new Error(r.data?.detail ?? `Enregistrement impossible (${r.status}).`);
  return r.data as AiConfig;
}

export async function fetchAiUsage(limit = 20): Promise<AiUsage | null> {
  try {
    const r = await apiRequest('GET', `/ai/usage?limit=${limit}`);
    return r.status === 200 ? (r.data as AiUsage) : null;
  } catch {
    return null;
  }
}

/** Photo réduite (1280 px au plus) en JPEG base64 : environ 150 à 400 Ko, sans préfixe data:. */
export async function imageToJpegBase64(blob: Blob): Promise<string> {
  const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  try {
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas indisponible');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.85).split(',')[1];
  } finally {
    bitmap.close();
  }
}

/** Lecture par IA via le serveur. Lève AiReadError (avec le coût si l'appel a été facturé) ou NetworkError. */
export async function readMeterWithAi(imageBase64: string, previousIndex: number | null): Promise<AiReading> {
  const r = await apiRequest(
    'POST',
    '/ai/meter-reading',
    { image: imageBase64, mediaType: 'image/jpeg', ...(previousIndex !== null ? { previousIndex } : {}) },
    JSON_TYPE,
  );
  if (r.status === 200) return r.data as AiReading;
  throw new AiReadError(r.data?.detail ?? `Lecture impossible (${r.status}).`, r.data?.code ?? 'error', r.data?.usage ?? null);
}

/** Coût en dollars lisible : « 0,0123 $ », « moins de 0,0001 $ » pour les très petits montants. */
export function formatUsd(v: number): string {
  if (v === 0) return '0 $';
  if (v < 0.0001) return 'moins de 0,0001 $';
  return `${v.toLocaleString('fr-FR', { minimumFractionDigits: 4, maximumFractionDigits: v < 1 ? 4 : 2 })} $`;
}
