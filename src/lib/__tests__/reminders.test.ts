import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { tryShowReminderJirama } from '../reminders';
import type { EtatJirama } from '../jirama';
import type { Releve } from '../../types';

const CLE = 'electracker_reminder_last_notified_jirama';
const releve = { id: 'r1', date: '2026-12-19', creditRestantKwh: 1234.5 } as Releve;
const ouverte: EtatJirama = { phase: 'ouverte', joursRestants: 3, releve: null, envoye: false };

let store: Record<string, string>;
let notifs: Array<{ title: string; options?: NotificationOptions }>;

function installer(permission: string, enabled = true) {
  store = enabled ? { electracker_reminder: JSON.stringify({ enabled: true, daysBefore: 3 }) } : {};
  notifs = [];
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (k in store ? store[k] : null),
    setItem: (k: string, v: string) => {
      store[k] = v;
    },
  });
  class FakeNotification {
    static permission = permission;
    constructor(title: string, options?: NotificationOptions) {
      notifs.push({ title, options });
    }
  }
  vi.stubGlobal('Notification', FakeNotification);
  vi.stubGlobal('window', { Notification: FakeNotification });
}

describe('tryShowReminderJirama', () => {
  beforeEach(() => installer('granted'));
  afterEach(() => vi.unstubAllGlobals());

  it("ne notifie qu'en fenêtre ouverte, non envoyée, rappel activé et permission accordée", () => {
    const now = new Date(2026, 11, 19, 10, 0);
    expect(tryShowReminderJirama(ouverte, now, 22)).toBe(true);
    expect(notifs).toHaveLength(1);
    expect(notifs[0].title).toBe('ElecTracker : relevé JIRAMA');
    expect(notifs[0].options?.body).toBe('Index à communiquer avant le 22.');
    expect(store[CLE]).toBe('2026-12-19');

    installer('granted');
    expect(tryShowReminderJirama({ ...ouverte, releve, envoye: false }, now)).toBe(true);
  });

  it('au plus une fois par jour', () => {
    expect(tryShowReminderJirama(ouverte, new Date(2026, 11, 19, 8, 0))).toBe(true);
    expect(tryShowReminderJirama(ouverte, new Date(2026, 11, 19, 20, 0))).toBe(false);
    expect(tryShowReminderJirama(ouverte, new Date(2026, 11, 20, 8, 0))).toBe(true);
    expect(notifs).toHaveLength(2);
  });

  it('utilise le jour local pour la clé (23h30 local)', () => {
    tryShowReminderJirama(ouverte, new Date(2026, 11, 19, 23, 30));
    expect(store[CLE]).toBe('2026-12-19');
  });

  it('rien quand envoyé ni hors fenêtre', () => {
    const now = new Date(2026, 11, 19, 10, 0);
    expect(tryShowReminderJirama({ ...ouverte, releve, envoye: true }, now)).toBe(false);
    expect(tryShowReminderJirama({ phase: 'avant', joursAvantOuverture: 2 }, now)).toBe(false);
    expect(tryShowReminderJirama({ phase: 'passee' }, now)).toBe(false);
    expect(notifs).toHaveLength(0);
  });

  it('rien quand le rappel est désactivé ou la permission non accordée', () => {
    const now = new Date(2026, 11, 19, 10, 0);
    installer('granted', false);
    expect(tryShowReminderJirama(ouverte, now)).toBe(false);
    installer('denied');
    expect(tryShowReminderJirama(ouverte, now)).toBe(false);
    installer('default');
    expect(tryShowReminderJirama(ouverte, now)).toBe(false);
    expect(notifs).toHaveLength(0);
  });
});
