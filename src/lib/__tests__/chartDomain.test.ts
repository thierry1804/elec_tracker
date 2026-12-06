import { describe, expect, it } from 'vitest';
import { domaineAutour, valeursPourDomaine } from '../chartDomain';

describe('domaineAutour', () => {
  it("resserre l'échelle autour d'un index qui varie de quelques kWh", () => {
    const [min, max] = domaineAutour([24296, 24300, 24311, 24357.5])!;
    expect(min).toBeGreaterThan(24200);
    expect(max).toBeLessThan(24450);
    expect(min).toBeLessThanOrEqual(24296);
    expect(max).toBeGreaterThanOrEqual(24357.5);
  });

  it('garde une hauteur minimale quand toutes les valeurs sont identiques', () => {
    const [min, max] = domaineAutour([24311, 24311, 24311])!;
    expect(max - min).toBeGreaterThanOrEqual(5);
    expect(min).toBeLessThan(24311);
    expect(max).toBeGreaterThan(24311);
  });

  it('ignore les valeurs non numériques et renvoie undefined sans données', () => {
    expect(domaineAutour([])).toBeUndefined();
    expect(domaineAutour([NaN])).toBeUndefined();
    expect(domaineAutour([100, NaN, 110])).toEqual(domaineAutour([100, 110]));
  });
});

const CLES = ['solde', 'prevision', 'previsionMin', 'previsionMax', 'prevu'] as const;

describe('valeursPourDomaine', () => {
  it('inclut les valeurs prévues dans le domaine', () => {
    const points: { solde?: number; prevision?: number; previsionMin?: number; previsionMax?: number; prevu?: number }[] = [
      { solde: 1000, prevision: 1000 },
      { solde: 1100, prevu: 1250 },
      { prevision: 1180, previsionMin: 1150, previsionMax: 1210 },
    ];
    const [min, max] = domaineAutour(valeursPourDomaine(points, CLES))!;
    expect(min).toBeLessThanOrEqual(1000);
    expect(max).toBeGreaterThanOrEqual(1250);
    expect(valeursPourDomaine(points, CLES)).toContain(1250);
  });
});
