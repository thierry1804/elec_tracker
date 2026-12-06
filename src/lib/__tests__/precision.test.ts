import { describe, it, expect } from 'vitest';
import { precisionPrevisions, precisionParReleve, syntheseEcart, messagePrevuReel, ligneEcartMoyen, type PrecisionReleve } from '../precision';
import type { Releve } from '../../types';

const r = (id: string, jour: number, idx: number): Releve => ({
  id,
  date: `2026-01-${String(jour).padStart(2, '0')}T12:00:00.000Z`,
  creditRestantKwh: idx,
});

const reguliers = [r('a', 1, 100), r('b', 4, 130), r('c', 7, 160), r('d', 10, 190)];

const ligne = (ecartPct: number): PrecisionReleve => ({
  releveId: 'x',
  date: '2026-01-01T12:00:00.000Z',
  prevu: 0,
  reel: 0,
  ecart: 0,
  ecartPct,
});

describe('precisionPrevisions', () => {
  it('relevés réguliers : prévu = réel, écart 0', () => {
    const res = precisionPrevisions(reguliers);
    expect(res.map((l) => l.releveId)).toEqual(['c', 'd']);
    for (const l of res) {
      expect(l.prevu).toBeCloseTo(l.reel, 6);
      expect(l.ecart).toBeCloseTo(0, 6);
      expect(l.ecartPct).toBeCloseTo(0, 6);
    }
  });

  it('consommation qui augmente : écart positif', () => {
    const res = precisionPrevisions([...reguliers.slice(0, 3), r('d', 10, 220)]);
    const d = res[res.length - 1];
    expect(d.prevu).toBeCloseTo(190, 6);
    expect(d.ecart).toBeCloseTo(30, 6);
    expect(d.ecartPct).toBeCloseTo(100, 6);
  });

  it('consommation qui baisse : écart négatif', () => {
    const res = precisionPrevisions([...reguliers.slice(0, 3), r('d', 10, 170)]);
    const d = res[res.length - 1];
    expect(d.ecart).toBeCloseTo(-20, 6);
    expect(d.ecartPct).toBeCloseTo((-20 / 30) * 100, 6);
  });

  it('moins de trois relevés : liste vide', () => {
    expect(precisionPrevisions([])).toEqual([]);
    expect(precisionPrevisions(reguliers.slice(0, 2))).toEqual([]);
  });

  it('deux relevés le même jour : ignoré', () => {
    const res = precisionPrevisions([r('a', 1, 100), r('b', 4, 130), r('c', 7, 160), r('d', 7, 161)]);
    expect(res.map((l) => l.releveId)).toEqual(['c']);
  });

  it('taux null : ignoré', () => {
    // historique de moins de 2 jours avant le relevé : taux null
    const res = precisionPrevisions([r('a', 1, 100), r('b', 2, 110), r('c', 5, 140)]);
    expect(res).toEqual([]);
  });

  it('consommation prévue nulle : pas de NaN', () => {
    const res = precisionPrevisions([r('a', 1, 100), r('b', 4, 100), r('c', 7, 100), r('d', 10, 120)]);
    expect(res).toEqual([]);
    for (const l of res) expect(Number.isFinite(l.ecartPct)).toBe(true);
  });

  it("la prévision d'un relevé n'utilise jamais ce relevé ni les suivants", () => {
    const base = precisionPrevisions(reguliers.slice(0, 3));
    const plus = precisionPrevisions([...reguliers, r('e', 13, 400)]);
    expect(plus.slice(0, base.length)).toEqual(base);
    // changer le réel du dernier relevé ne modifie pas les lignes précédentes
    const modifie = precisionPrevisions([...reguliers.slice(0, 3), r('d', 10, 999)]);
    expect(modifie[0]).toEqual(base[0]);
  });
});

describe('syntheseEcart', () => {
  it('moyenne des valeurs absolues, null sous 3 lignes', () => {
    expect(syntheseEcart([ligne(10), ligne(-10)])).toBeNull();
    expect(syntheseEcart([ligne(10), ligne(-20), ligne(30)])).toEqual({ ecartMoyenPct: 20, nombre: 3 });
  });

  it('ne retient que les derniers', () => {
    const lignes = [ligne(100), ligne(100), ligne(1), ligne(-1), ligne(1)];
    expect(syntheseEcart(lignes, 3)).toEqual({ ecartMoyenPct: 1, nombre: 3 });
  });
});

describe('precisionParReleve', () => {
  it("ne fait pas partager une précision à deux relevés d'un même jour", () => {
    const map = precisionParReleve([...reguliers, r('e', 10, 195)]);
    expect(map.has('d')).toBe(true);
    expect(map.has('e')).toBe(false);
    expect(map.get('d')?.reel).toBe(190);
  });
});

describe('messagePrevuReel', () => {
  const base = { releveId: 'x', date: '', ecartPct: 0 };
  it("formate prévu, réel et écart signé (moins typographique)", () => {
    expect(messagePrevuReel({ ...base, prevu: 130, reel: 128.5, ecart: -1.5 })).toBe(
      'Prévu 130 · Réel 128,5 (écart \u22121,5 kWh)'
    );
    expect(messagePrevuReel({ ...base, prevu: 130, reel: 133, ecart: 3 })).toBe('Prévu 130 · Réel 133 (écart +3 kWh)');
    expect(messagePrevuReel({ ...base, prevu: 130, reel: 130, ecart: 0 })).toBe('Prévu 130 · Réel 130 (écart 0 kWh)');
  });
  it("n'affiche pas de signe pour un écart qui s'arrondit à zéro", () => {
    expect(messagePrevuReel({ ...base, prevu: 130, reel: 130, ecart: -0.001 })).toBe('Prévu 130 · Réel 130 (écart 0 kWh)');
    expect(messagePrevuReel({ ...base, prevu: 130, reel: 130, ecart: 0.004 })).toBe('Prévu 130 · Réel 130 (écart 0 kWh)');
  });
});

describe('ligneEcartMoyen', () => {
  it('arrondit à l\'entier', () => {
    expect(ligneEcartMoyen({ ecartMoyenPct: 7.6, nombre: 5 })).toBe(
      'Prévisions : écart moyen ±8 % sur les 5 derniers relevés'
    );
  });
});
