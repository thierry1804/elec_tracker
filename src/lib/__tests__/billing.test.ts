import { describe, expect, it } from 'vitest';
import { canAddCompteur, daysLeft, initialMonths, priceFor, type Billing } from '../billing';

const prices = { monthAr: 4000, yearAr: 40000 };
const base: Billing = {
  plan: 'free',
  planUntil: null,
  limits: { maxCompteurs: 1, aiPerMonth: 5 },
  usage: { compteurs: 1, aiThisMonth: 0 },
  prices,
  instructions: '',
  methods: ['mvola'],
  requests: [],
};

describe('priceFor', () => {
  it('multiplie le tarif mensuel', () => expect(priceFor(3, prices)).toBe(12000));
  it("applique le tarif annuel à partir de 12 mois", () => {
    expect(priceFor(12, prices)).toBe(40000);
    expect(priceFor(14, prices)).toBe(48000);
    expect(priceFor(24, prices)).toBe(80000);
  });
});

describe('canAddCompteur', () => {
  it('bloque le plan gratuit dès que la limite est atteinte', () => {
    expect(canAddCompteur(base, 1)).toBe(false);
    expect(canAddCompteur(base, 0)).toBe(true);
  });
  it('ne limite pas le premium', () => {
    expect(canAddCompteur({ ...base, plan: 'premium', limits: { maxCompteurs: null, aiPerMonth: null } }, 9)).toBe(true);
  });
  it("ne bloque rien quand l'état est inconnu (serveur injoignable)", () => {
    expect(canAddCompteur(null, 5)).toBe(true);
  });
});

describe('daysLeft', () => {
  const now = new Date('2026-12-01T00:00:00Z');
  it('compte les jours restants', () => {
    expect(daysLeft({ ...base, plan: 'premium', planUntil: '2026-12-11T00:00:00Z' }, now)).toBe(10);
  });
  it("renvoie null sans échéance ou en gratuit", () => {
    expect(daysLeft({ ...base, plan: 'premium', planUntil: null }, now)).toBeNull();
    expect(daysLeft(base, now)).toBeNull();
  });
});

describe('initialMonths', () => {
  it('reprend la durée du lien quand elle est proposée', () => {
    expect(initialMonths('1')).toBe(1);
    expect(initialMonths('12')).toBe(12);
  });
  it('retombe sur 3 mois si absente ou inconnue', () => {
    expect(initialMonths(null)).toBe(3);
    expect(initialMonths('7')).toBe(3);
    expect(initialMonths('abc')).toBe(3);
  });
});
