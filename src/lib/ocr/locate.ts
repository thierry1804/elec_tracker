import type { Raster } from './preprocess';
import { toGrayscale } from './preprocess';

export interface Rect {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface CounterWindow {
  /** Zone recadrée : bande des rouleaux, case rouge des dixièmes incluse. */
  crop: Rect;
  /** La case rouge elle-même. */
  redCell: Rect;
}

/**
 * Rouge, même délavé par un reflet (≈ 190,130,126) : le rouge domine le vert et le bleu, qui restent proches l'un
 * de l'autre. Le bois brun (vert nettement au-dessus du bleu) est écarté.
 */
const isRed = (r: number, g: number, b: number): boolean =>
  r >= 110 && r - g >= 30 && r - b >= 30 && r > g * 1.2 && Math.abs(g - b) < 0.5 * (r - g);

interface Component {
  box: Rect;
  area: number;
}

/** Composantes connexes (4 voisins) des pixels rouges. */
function redComponents(r: Raster): Component[] {
  const { data, width: w, height: h } = r;
  const mask = new Uint8Array(w * h);
  for (let i = 0, p = 0; i < mask.length; i++, p += 4) mask[i] = isRed(data[p], data[p + 1], data[p + 2]) ? 1 : 0;

  const out: Component[] = [];
  const stack: number[] = [];
  for (let start = 0; start < mask.length; start++) {
    if (mask[start] !== 1) continue;
    let x0 = w;
    let y0 = h;
    let x1 = 0;
    let y1 = 0;
    let area = 0;
    mask[start] = 2;
    stack.push(start);
    while (stack.length > 0) {
      const i = stack.pop() as number;
      const x = i % w;
      const y = (i - x) / w;
      area++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (x > 0 && mask[i - 1] === 1) (mask[i - 1] = 2), stack.push(i - 1);
      if (x < w - 1 && mask[i + 1] === 1) (mask[i + 1] = 2), stack.push(i + 1);
      if (y > 0 && mask[i - w] === 1) (mask[i - w] = 2), stack.push(i - w);
      if (y < h - 1 && mask[i + w] === 1) (mask[i + w] = 2), stack.push(i + w);
    }
    if (area >= 40) out.push({ box: { x0, y0, x1: x1 + 1, y1: y1 + 1 }, area });
  }
  return out;
}

function meanGray(gray: Uint8ClampedArray, w: number, h: number, rect: Rect): number {
  const x0 = Math.max(0, Math.floor(rect.x0));
  const x1 = Math.min(w, Math.ceil(rect.x1));
  const y0 = Math.max(0, Math.floor(rect.y0));
  const y1 = Math.min(h, Math.ceil(rect.y1));
  if (x1 <= x0 || y1 <= y0) return 255;
  let sum = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) sum += gray[y * w + x];
  return sum / ((x1 - x0) * (y1 - y0));
}

/**
 * Cherche la fenêtre d'un compteur à rouleaux : une case rouge (dixièmes) au bout d'une bande sombre.
 * Les autres rouges d'une photo (voyant, scellés, logo) sont écartés par leur taille, leur forme pleine et
 * l'absence de bande sombre à gauche. Renvoie null si aucune fenêtre n'est reconnue.
 */
export function locateCounterWindow(r: Raster): CounterWindow | null {
  const gray = toGrayscale(r);
  let best: { win: CounterWindow; score: number } | null = null;

  for (const { box, area } of redComponents(r)) {
    const w = box.x1 - box.x0;
    const h = box.y1 - box.y0;
    if (w < r.width * 0.02 || w > r.width * 0.25 || h < r.width * 0.02) continue;
    const aspect = w / h;
    if (aspect < 0.5 || aspect > 1.6) continue;
    if (area / (w * h) < 0.3) continue;

    // Panneau clair au-dessus de la case (référence) ; bande de rouleaux à gauche, plus sombre que le panneau, même
    // éclaircie par un reflet ; panneau clair à droite (« kWh »). Les trois zones doivent être dans la photo : un
    // rouge collé au bord (scellé, logo) n'a pas ce voisinage.
    const au = { x0: box.x0 - w, x1: box.x1 + w, y0: box.y0 - 1.6 * h, y1: box.y0 - 0.4 * h };
    const gauche = { x0: box.x0 - 3 * w, x1: box.x0 - 0.1 * w, y0: box.y0 + 0.2 * h, y1: box.y1 - 0.2 * h };
    const droite = { x0: box.x1 + 0.3 * w, x1: box.x1 + 1.6 * w, y0: box.y0 + 0.2 * h, y1: box.y1 - 0.2 * h };
    const dedans = [au, gauche, droite].every((z) => z.x0 >= 0 && z.x1 <= r.width && z.y0 >= 0 && z.y1 <= r.height);
    if (!dedans) continue;

    const panneau = meanGray(gray, r.width, r.height, au);
    const bande = meanGray(gray, r.width, r.height, gauche);
    const apres = meanGray(gray, r.width, r.height, droite);
    if (panneau < 120 || bande > panneau * 0.82 || apres < panneau * 0.75) continue;

    const score = (panneau - bande) + (area / (w * h)) * 40;
    if (!best || score > best.score) {
      best = {
        score,
        win: {
          redCell: box,
          crop: {
            x0: Math.max(0, box.x0 - 4.4 * w),
            x1: Math.min(r.width, box.x1 + 0.2 * w),
            y0: Math.max(0, box.y0 - 0.3 * h),
            y1: Math.min(r.height, box.y1 + 0.3 * h),
          },
        },
      };
    }
  }
  return best?.win ?? null;
}

export function cropRaster(r: Raster, rect: Rect): Raster {
  const x0 = Math.max(0, Math.round(rect.x0));
  const y0 = Math.max(0, Math.round(rect.y0));
  const x1 = Math.min(r.width, Math.round(rect.x1));
  const y1 = Math.min(r.height, Math.round(rect.y1));
  const width = Math.max(1, x1 - x0);
  const height = Math.max(1, y1 - y0);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const src = ((y0 + y) * r.width + x0) * 4;
    data.set(r.data.subarray(src, src + width * 4), y * width * 4);
  }
  return { data, width, height };
}
