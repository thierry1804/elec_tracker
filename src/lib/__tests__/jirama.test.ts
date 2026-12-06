import { describe, it, expect } from 'vitest';
import {
  fenetreJirama,
  etatFenetreJirama,
  indexAEnvoyer,
  urlJiramaValide,
  appliquerEnvoiJirama,
  validerReglagesJirama,
  texteChampSynchronise,
  normaliserUrlJirama,
  texteUrlSynchronise,
} from '../jirama';
import type { Releve } from '../../types';

const F = { debut: 18, fin: 22 };
const r = (id: string, date: string, extra: Partial<Releve> = {}): Releve => ({
  id,
  date,
  creditRestantKwh: 100,
  ...extra,
});

describe('fenetreJirama', () => {
  it('fenetre par défaut 18-22', () => {
    expect(fenetreJirama({})).toEqual({ debut: 18, fin: 22 });
    expect(fenetreJirama({ jiramaJourDebut: 5, jiramaJourFin: 9 })).toEqual({ debut: 5, fin: 9 });
  });
  it('fenetre incohérente retombe sur les défauts', () => {
    expect(fenetreJirama({ jiramaJourDebut: 20, jiramaJourFin: 10 })).toEqual(F);
    expect(fenetreJirama({ jiramaJourDebut: 0, jiramaJourFin: 10 })).toEqual(F);
    expect(fenetreJirama({ jiramaJourDebut: 10, jiramaJourFin: 40 })).toEqual(F);
    expect(fenetreJirama({ jiramaJourDebut: 1.5, jiramaJourFin: 10 })).toEqual(F);
  });
});

describe('etatFenetreJirama', () => {
  it('le 17 à 23h59 : avant (1 jour)', () => {
    expect(etatFenetreJirama(new Date(2026, 11, 17, 23, 59), F, [])).toEqual({
      phase: 'avant',
      joursAvantOuverture: 1,
    });
  });
  it('le 18 : ouverte, 5 jours', () => {
    expect(etatFenetreJirama(new Date(2026, 11, 18, 8, 0), F, [])).toEqual({
      phase: 'ouverte',
      joursRestants: 5,
      releve: null,
      envoye: false,
    });
  });
  it('le 22 à 23h59 : ouverte, 1 jour', () => {
    const e = etatFenetreJirama(new Date(2026, 11, 22, 23, 59), F, []);
    expect(e).toMatchObject({ phase: 'ouverte', joursRestants: 1 });
  });
  it('le 23 : passée', () => {
    expect(etatFenetreJirama(new Date(2026, 11, 23, 0, 0), F, [])).toEqual({ phase: 'passee' });
  });
  it('février 28 jours', () => {
    expect(etatFenetreJirama(new Date(2027, 1, 17, 10), { debut: 28, fin: 28 }, [])).toEqual({
      phase: 'avant',
      joursAvantOuverture: 11,
    });
    expect(etatFenetreJirama(new Date(2027, 1, 28, 10), { debut: 28, fin: 28 }, [])).toMatchObject({
      phase: 'ouverte',
      joursRestants: 1,
    });
  });
  it('un relevé du 15 ne compte pas', () => {
    const e = etatFenetreJirama(new Date(2026, 11, 19, 10), F, [r('a', '2026-12-15')]);
    expect(e).toMatchObject({ phase: 'ouverte', releve: null, envoye: false });
  });
  it('plusieurs relevés dans la fenêtre : le dernier est retenu', () => {
    const e = etatFenetreJirama(new Date(2026, 11, 21, 10), F, [
      r('b', '2026-12-20'),
      r('a', '2026-12-19'),
    ]);
    expect(e).toMatchObject({ phase: 'ouverte' });
    expect((e as { releve: Releve }).releve.id).toBe('b');
  });
  it("envoye vrai seulement si le relevé retenu est marqué", () => {
    const marque = r('a', '2026-12-19', { envoyeJiramaLe: '2026-12-19T08:00:00.000Z' });
    const plusRecent = r('b', '2026-12-20');
    const now = new Date(2026, 11, 21, 10);
    expect(etatFenetreJirama(now, F, [marque])).toMatchObject({ envoye: true });
    expect(etatFenetreJirama(now, F, [marque, plusRecent])).toMatchObject({ envoye: false });
  });
  it("un relevé d'un autre mois est ignoré", () => {
    const e = etatFenetreJirama(new Date(2026, 11, 19, 10), F, [
      r('a', '2026-11-20'),
      r('b', '2027-01-20'),
    ]);
    expect(e).toMatchObject({ releve: null });
  });
});

describe('indexAEnvoyer', () => {
  it('tronque la partie décimale', () => {
    expect(indexAEnvoyer(24311.7)).toBe('24311');
    expect(indexAEnvoyer(24311.9)).toBe('24311');
    expect(indexAEnvoyer(24311)).toBe('24311');
  });
  it('lève si non fini', () => {
    expect(() => indexAEnvoyer(NaN)).toThrow(RangeError);
    expect(() => indexAEnvoyer(Infinity)).toThrow(RangeError);
  });
});

describe('urlJiramaValide', () => {
  it('accepte https, refuse le reste', () => {
    expect(urlJiramaValide('https://example.mg/releve')).toBe(true);
    expect(urlJiramaValide('http://example.mg')).toBe(false);
    expect(urlJiramaValide('javascript:alert(1)')).toBe(false);
    expect(urlJiramaValide('')).toBe(false);
    expect(urlJiramaValide('pas une url')).toBe(false);
  });
  it('mêmes règles que le serveur', () => {
    expect(urlJiramaValide('HTTPS://exemple.mg/index')).toBe(true);
    expect(urlJiramaValide('https://user@h.mg')).toBe(false);
    expect(urlJiramaValide('https://u:p@h.mg')).toBe(false);
    expect(urlJiramaValide('https:///')).toBe(false);
    for (const u of ['https://exemple_x.mg', 'https://a_b.c_d/', 'https://a..b', 'https://-x.mg', 'https://.mg', 'https://' + 'a'.repeat(64) + '.mg']) {
      expect(urlJiramaValide(u)).toBe(false);
    }
    for (const u of ['https://exemple.mg', 'https://sub.exemple.mg/path?x=1', 'https://192.168.0.1/x', 'https://exemple.mg./x', 'https://[::1]/x']) {
      expect(urlJiramaValide(u)).toBe(true);
    }
    expect(urlJiramaValide('http://')).toBe(false);
    expect(urlJiramaValide('https://h.mg/' + 'a'.repeat(243))).toBe(false); // 256 caractères
    expect(urlJiramaValide('https://h.mg/' + 'a'.repeat(242))).toBe(true); // 255 caractères
  });
});

describe('normaliserUrlJirama', () => {
  it('met le schéma en minuscules et encode le chemin non ASCII', () => {
    expect(normaliserUrlJirama('HTTPS://exemple.mg/index')).toBe('https://exemple.mg/index');
    expect(normaliserUrlJirama('  https://jirama.mg/relevé ')).toBe('https://jirama.mg/relev%C3%A9');
  });
  it('renvoie null si invalide', () => {
    expect(normaliserUrlJirama('https://u@h.mg')).toBeNull();
    expect(normaliserUrlJirama('')).toBeNull();
  });
  it('valide la valeur normalisée (longueur après encodage)', () => {
    expect(normaliserUrlJirama('https://h.mg/' + 'é'.repeat(100))).toBeNull();
  });
});

describe('texteUrlSynchronise', () => {
  it("garde la saisie si elle ne diffère de l'enregistré que par la normalisation", () => {
    expect(texteUrlSynchronise('HTTPS://exemple.mg/x ', 'https://exemple.mg/x')).toBe('HTTPS://exemple.mg/x ');
    expect(texteUrlSynchronise('https://jirama.mg/relevé', 'https://jirama.mg/relev%C3%A9')).toBe('https://jirama.mg/relevé');
    expect(texteUrlSynchronise('abc', 'https://a.mg')).toBe('https://a.mg');
    expect(texteUrlSynchronise('x', '')).toBe('');
  });
});

describe('appliquerEnvoiJirama', () => {
  it('pose puis retire sans toucher aux autres relevés', () => {
    const base = [r('a', '2026-12-19'), r('b', '2026-12-20')];
    const pose = appliquerEnvoiJirama(base, 'a', '2026-12-20T10:00:00.000Z');
    expect(pose[0].envoyeJiramaLe).toBe('2026-12-20T10:00:00.000Z');
    expect(pose[1]).toBe(base[1]);
    const retire = appliquerEnvoiJirama(pose, 'a', null);
    expect('envoyeJiramaLe' in retire[0]).toBe(false);
    expect(retire[1]).toBe(base[1]);
    expect(base[0].envoyeJiramaLe).toBeUndefined();
  });
});

describe('bornes de la fenêtre', () => {
  const now = new Date(2026, 11, 20, 10);
  it('un relevé du 22 à 23h30 (local) compte', () => {
    const rel = r('a', new Date(2026, 11, 22, 23, 30).toISOString());
    const e = etatFenetreJirama(now, F, [rel]);
    expect((e as { releve: Releve | null }).releve?.id).toBe('a');
  });
  it('un relevé du 17 ne compte pas', () => {
    const e = etatFenetreJirama(new Date(2026, 11, 18, 8), F, [r('a', '2026-12-17')]);
    expect(e).toMatchObject({ phase: 'ouverte', releve: null });
  });
  it('un relevé ISO UTC tombant le 23 en heure locale ne compte pas', () => {
    const rel = r('a', new Date(2026, 11, 23, 0, 30).toISOString());
    const e = etatFenetreJirama(new Date(2026, 11, 22, 23, 59), F, [rel]);
    expect(e).toMatchObject({ phase: 'ouverte', releve: null });
  });
  it('un relevé au tout début du 18 (local) compte', () => {
    const rel = r('a', new Date(2026, 11, 18, 0, 0).toISOString());
    const e = etatFenetreJirama(now, F, [rel]);
    expect((e as { releve: Releve | null }).releve?.id).toBe('a');
  });
});

describe('validerReglagesJirama', () => {
  const ok = { url: 'https://jirama.example/index', debut: '18', fin: '22' };
  it('accepte des valeurs valides ou vides', () => {
    expect(validerReglagesJirama(ok)).toEqual({ erreurUrl: null, erreurJours: null });
    expect(validerReglagesJirama({ url: '', debut: '', fin: '' })).toEqual({ erreurUrl: null, erreurJours: null });
  });
  it('refuse une adresse non https', () => {
    expect(validerReglagesJirama({ ...ok, url: 'http://a.mg' }).erreurUrl).not.toBeNull();
    expect(validerReglagesJirama({ ...ok, url: 'abc' }).erreurUrl).not.toBeNull();
  });
  it('refuse des jours hors 1-28, incomplets ou inversés', () => {
    expect(validerReglagesJirama({ ...ok, debut: '0' }).erreurJours).not.toBeNull();
    expect(validerReglagesJirama({ ...ok, fin: '29' }).erreurJours).not.toBeNull();
    expect(validerReglagesJirama({ ...ok, fin: '' }).erreurJours).not.toBeNull();
    expect(validerReglagesJirama({ ...ok, debut: '1.5' }).erreurJours).not.toBeNull();
    expect(validerReglagesJirama({ ...ok, debut: '23', fin: '22' }).erreurJours).not.toBeNull();
  });
});

describe('validerReglagesJirama : cas limites', () => {
  it('une adresse faite d\'espaces compte comme vide', () => {
    expect(validerReglagesJirama({ url: '   ', debut: '', fin: '' }).erreurUrl).toBeNull();
  });
  it('début vide avec fin renseignée est une erreur de jours', () => {
    const r = validerReglagesJirama({ url: '', debut: '', fin: '22' });
    expect(r.erreurJours).not.toBeNull();
    expect(r.erreurUrl).toBeNull();
  });
  it('les deux erreurs sont indépendantes', () => {
    const r = validerReglagesJirama({ url: 'http://x', debut: '0', fin: '22' });
    expect(r.erreurUrl).not.toBeNull();
    expect(r.erreurJours).not.toBeNull();
  });
});

describe('texteChampSynchronise', () => {
  it('garde la saisie qui ne diffère que par des espaces', () => {
    expect(texteChampSynchronise('https://a.mg ', 'https://a.mg')).toBe('https://a.mg ');
  });
  it('remplace la saisie par la valeur enregistrée sinon', () => {
    expect(texteChampSynchronise('abc', 'https://a.mg')).toBe('https://a.mg');
    expect(texteChampSynchronise('x', '')).toBe('');
  });
});
