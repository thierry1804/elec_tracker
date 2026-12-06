import { describe, expect, it } from 'vitest';
import { domaineAutour } from '../chartDomain';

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
