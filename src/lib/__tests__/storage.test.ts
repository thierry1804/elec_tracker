import { describe, it, expect, beforeEach } from 'vitest';
import { loadSettings, SETTINGS_KEY } from '../storage';

const memoire = new Map<string, string>();
beforeEach(() => {
  memoire.clear();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => memoire.get(k) ?? null,
    setItem: (k: string, v: string) => void memoire.set(k, v),
    removeItem: (k: string) => void memoire.delete(k),
  };
});

describe('loadSettings : réglages JIRAMA', () => {
  it('relit l\'adresse et les jours enregistrés', () => {
    memoire.set(SETTINGS_KEY, JSON.stringify({
      jiramaUrl: 'https://espaceclient.jirama.mg/app/dashbord',
      jiramaJourDebut: 18,
      jiramaJourFin: 22,
    }));
    expect(loadSettings()).toEqual({
      jiramaUrl: 'https://espaceclient.jirama.mg/app/dashbord',
      jiramaJourDebut: 18,
      jiramaJourFin: 22,
    });
  });

  it('ignore une adresse non https et des jours hors 1–28', () => {
    memoire.set(SETTINGS_KEY, JSON.stringify({ jiramaUrl: 'http://x.mg', jiramaJourDebut: 0, jiramaJourFin: 29 }));
    expect(loadSettings()).toEqual({});
  });
});
