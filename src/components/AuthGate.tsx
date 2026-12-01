import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AuthContext } from '../context/AuthContext';
import { fetchMe, importLegacyData, loginWithGoogle, logoutRequest } from '../lib/auth';
import { getEngine, startSync, stopSync } from '../lib/sync';
import {
  buildLegacyImport,
  copyLive,
  getOwner,
  hasLegacyData,
  LEGACY_STASH,
  OWNER_KEY,
  restoreStash,
  setOwner,
  stashLive,
  type LegacyExport,
} from '../lib/sync/cache';
import GoogleSignInButton from './GoogleSignInButton';
import './AuthGate.css';

type Phase =
  | { name: 'loading' }
  | { name: 'login'; message?: string }
  | { name: 'import'; email: string; legacy: LegacyExport; error?: string; busy?: boolean }
  | { name: 'syncing' }
  | { name: 'ready'; email: string; offline: boolean };

const LOGIN_ERRORS: Record<string, string> = {
  forbidden: "Ce compte Google ne peut pas se connecter pour le moment. Réessayez avec un autre compte.",
  invalid: 'Connexion Google refusée. Réessayez.',
  offline: 'Serveur injoignable. Vérifiez votre connexion.',
  error: 'Une erreur est survenue. Réessayez.',
};

/** Illustration de l'écran de chargement : pylônes, compteur et données qui montent vers le cloud. */
function SyncArt({ syncing }: { syncing: boolean }) {
  return (
    <svg className={`auth-boot-art${syncing ? ' is-syncing' : ''}`} viewBox="0 0 320 220" fill="none" aria-hidden>
      {/* lignes électriques */}
      <path className="boot-wire" d="M0 70 Q40 90 80 70 T160 70 T240 70 T320 70" />
      <path className="boot-wire" d="M0 84 Q40 104 80 84 T160 84 T240 84 T320 84" />
      {/* pylônes */}
      <g className="boot-pylon">
        <path d="M30 60 L18 170 M30 60 L42 170 M23 110 H37 M26 85 H34 M30 60 V52 M22 60 H38" />
        <path d="M290 60 L278 170 M290 60 L302 170 M283 110 H297 M286 85 H294 M290 60 V52 M282 60 H298" />
      </g>
      {/* sol */}
      <path className="boot-ground" d="M0 190 H320" />
      {/* nuage */}
      <g className="boot-cloud">
        <path d="M122 46 a14 14 0 0 1 4-27 a20 20 0 0 1 38-3 a16 16 0 0 1 8 30 z" />
      </g>
      {/* données qui montent */}
      <g className="boot-packets">
        <rect x="146" y="64" width="6" height="6" rx="1.5" />
        <rect x="160" y="64" width="6" height="6" rx="1.5" />
        <rect x="174" y="64" width="6" height="6" rx="1.5" />
      </g>
      {/* compteur */}
      <rect className="boot-meter" x="106" y="96" width="108" height="86" rx="12" />
      <rect className="boot-screen" x="118" y="108" width="84" height="26" rx="5" />
      <text className="boot-digits" x="160" y="127" textAnchor="middle">04827<tspan className="boot-dec">3</tspan></text>
      <circle className="boot-dial" cx="160" cy="157" r="14" />
      <path className="boot-needle" d="M160 157 L160 146" />
      <path className="boot-bolt" d="M184 150 l-6 10 h5 l-3 9 l9 -12 h-5 z" />
    </svg>
  );
}

/** Accueil d'un compte qui vient d'être créé : ce que contient le plan gratuit, une fois, fermable. */
function WelcomeNotice({ onClose }: { onClose: () => void }) {
  return (
    <aside className="welcome-notice" role="status" aria-live="polite">
      <p className="welcome-notice-title">Bienvenue sur ElecTracker</p>
      <p className="welcome-notice-text">
        Votre compte est créé en plan gratuit : 1 compteur et 5 lectures par IA par mois. Le premium lève ces limites.
      </p>
      <div className="welcome-notice-actions">
        <a className="btn btn-secondary btn-sm" href="#/parametres?onglet=abonnement" onClick={onClose}>
          Voir le premium
        </a>
        <button type="button" className="btn btn-primary btn-sm" onClick={onClose}>
          Compris
        </button>
      </div>
    </aside>
  );
}

const IconBolt = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
    <path d="M13.5 2 5 13.5h5.5L9.5 22 19 9.5h-5.8z" />
  </svg>
);

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="auth-screen">
      <main className="auth-main">
        <div className="auth-card">
          <h1 className="auth-title">ElecTracker</h1>
          {children}
        </div>
      </main>
    </div>
  );
}

/** Écran de connexion : trois réponses d'exemple, puis l'action collée en bas (zone du pouce). */
function LoginScreen({ message, onCredential }: { message?: string; onCredential: (credential: string) => void }) {
  return (
    <div className="login">
      <header className="login-bar">
        <span className="login-mark">
          <IconBolt />
        </span>
        <span className="login-name">ElecTracker</span>
      </header>

      <main className="login-main">
        <div className="login-story">
          <h1 className="login-title">Sachez quand recharger, et pourquoi la facture bouge.</h1>
          <p className="login-example">Exemple de ce que vous verrez</p>
          <dl className="answers">
            <div className="answer">
              <dt>Combien il me reste ?</dt>
              <dd>
                <span className="rollers" role="img" aria-label="7">
                  <span className="roller" aria-hidden>
                    7
                  </span>
                </span>
                <span className="answer-unit">jours</span>
                <span className="answer-note">12 400 Ar de crédit</span>
              </dd>
            </div>
            <div className="answer">
              <dt>Quand recharger ?</dt>
              <dd>
                <span className="answer-word">Jeudi</span>
                <span className="answer-note">avant que le crédit ne tombe à zéro</span>
              </dd>
            </div>
            <div className="answer">
              <dt>Pourquoi la facture bouge ?</dt>
              <dd>
                <span className="rollers" role="img" aria-label="plus 0,4">
                  <span className="roller-sign" aria-hidden>
                    +
                  </span>
                  <span className="roller" aria-hidden>
                    0
                  </span>
                  <span className="roller-sep" aria-hidden>
                    ,
                  </span>
                  <span className="roller roller--decimal" aria-hidden>
                    4
                  </span>
                </span>
                <span className="answer-unit">kWh par jour</span>
                <span className="answer-note">par rapport à la semaine passée</span>
              </dd>
            </div>
          </dl>
        </div>

        <section className="login-action" aria-labelledby="login-heading">
          <h2 id="login-heading" className="login-action-title">
            Connexion ou création de compte
          </h2>
          <p className="login-action-lead">Votre compte est créé à la première connexion.</p>
          {message && (
            <p className="auth-error" role="alert">
              {message}
            </p>
          )}
          <GoogleSignInButton onCredential={onCredential} />
          <p className="login-legal">
            Nous ne lisons que votre e-mail. En continuant, vous acceptez les{' '}
            <a href="https://elec.haythi.mg/conditions" target="_blank" rel="noopener noreferrer">
              Conditions
            </a>{' '}
            et la{' '}
            <a href="https://elec.haythi.mg/confidentialite" target="_blank" rel="noopener noreferrer">
              Confidentialité
            </a>
            .
          </p>
        </section>
      </main>
    </div>
  );
}

export default function AuthGate({ children }: { children: ReactNode }) {
  const [phase, setPhase] = useState<Phase>({ name: 'loading' });
  /** Compte créé à l'instant : affiche une fois l'accueil du plan gratuit. */
  const [welcome, setWelcome] = useState(false);
  const booted = useRef(false);

  const finishSync = useCallback(async (email: string, offline: boolean) => {
    setPhase({ name: 'syncing' });
    const engine = startSync();
    if (offline) {
      engine.scheduleFlush(0);
    } else {
      const result = await Promise.race([
        engine.pull('apply'),
        new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 10_000)),
      ]);
      if (result === 'unauth') {
        stopSync();
        setPhase({ name: 'login', message: 'Session expirée. Reconnectez-vous.' });
        return;
      }
    }
    setPhase({ name: 'ready', email, offline });
  }, []);

  /** Rattache le cache local au compte qui vient de se connecter, puis synchronise. */
  const proceed = useCallback(
    async (email: string) => {
      const owner = getOwner();
      if (owner && owner !== email) {
        stashLive(owner);
        restoreStash(email);
        setOwner(email);
      } else if (!owner) {
        if (hasLegacyData()) {
          setPhase({ name: 'import', email, legacy: buildLegacyImport() });
          return;
        }
        restoreStash(email);
        setOwner(email);
      }
      await finishSync(email, false);
    },
    [finishSync],
  );

  useEffect(() => {
    if (booted.current) return;
    booted.current = true;
    void (async () => {
      const me = await fetchMe();
      if (me.status === 'ok') return proceed(me.email);
      if (me.status === 'unauth') return setPhase({ name: 'login' });
      const owner = getOwner();
      if (owner) return finishSync(owner, true);
      setPhase({ name: 'login', message: 'Connexion requise : serveur injoignable.' });
    })();
  }, [proceed, finishSync]);

  const onCredential = useCallback(
    async (credential: string) => {
      const res = await loginWithGoogle(credential);
      if (res.ok) {
        if (res.created) setWelcome(true);
        await proceed(res.email);
      }
      else setPhase({ name: 'login', message: LOGIN_ERRORS[res.reason] });
    },
    [proceed],
  );

  const logout = useCallback(async () => {
    const owner = getOwner();
    stopSync();
    await logoutRequest();
    if (owner) stashLive(owner);
    localStorage.removeItem(OWNER_KEY);
    setPhase({ name: 'login' });
  }, []);

  // Session expirée pendant l'utilisation : retour à l'écran de connexion (la file d'attente est conservée).
  const readyEmail = phase.name === 'ready' ? phase.email : null;
  useEffect(() => {
    if (!readyEmail) return;
    return getEngine()?.subscribe((st) => {
      if (st.state === 'unauth') {
        stopSync();
        setPhase({ name: 'login', message: 'Session expirée. Reconnectez-vous.' });
      }
    });
  }, [readyEmail]);

  const authValue = useMemo(
    () => (phase.name === 'ready' ? { email: phase.email, offline: phase.offline, logout: () => void logout() } : null),
    [phase, logout],
  );

  if (phase.name === 'loading' || phase.name === 'syncing') {
    const syncing = phase.name === 'syncing';
    return (
      <div className="auth-boot" role="status" aria-live="polite">
        <SyncArt syncing={syncing} />
        <p className="auth-boot-title">{syncing ? 'Synchronisation en cours' : 'Ouverture de l’application'}</p>
        <p className="auth-boot-sub">
          {syncing ? 'Récupération de vos compteurs et relevés…' : 'Vérification de votre session…'}
        </p>
        <span className="auth-boot-bar" aria-hidden="true" />
      </div>
    );
  }

  if (phase.name === 'login') {
    return <LoginScreen message={phase.message} onCredential={onCredential} />;
  }

  if (phase.name === 'import') {
    const { legacy, email } = phase;
    const sum = (key: 'achats' | 'releves') => legacy.payload.compteurs.reduce((n, c) => n + c[key].length, 0);
    const compteurs = legacy.payload.compteurs.filter((c) => c.achats.length + c.releves.length > 0 || c.id !== 'principal').length;
    const importNow = async () => {
      setPhase({ ...phase, busy: true, error: undefined });
      const res = await importLegacyData(legacy.payload);
      if (!res.ok) {
        setPhase({ ...phase, busy: false, error: res.error });
        return;
      }
      copyLive('avant-import');
      setOwner(email);
      await finishSync(email, false);
    };
    const skip = async () => {
      stashLive(LEGACY_STASH);
      setOwner(email);
      await finishSync(email, false);
    };
    return (
      <Shell>
        <h2 className="auth-subtitle">Données trouvées sur cet appareil</h2>
        <p className="auth-muted">
          Cet appareil contient {sum('releves')} relevé(s) et {sum('achats')} achat(s) sur {compteurs} compteur(s),
          enregistrés avant la connexion. Les importer dans le compte <strong>{email}</strong> ?
        </p>
        {legacy.skipped > 0 && (
          <p className="auth-muted">{legacy.skipped} ligne(s) invalide(s) (montant nul ou date illisible) ne seront pas importées.</p>
        )}
        {phase.error && (
          <p className="auth-error" role="alert">
            Import impossible : {phase.error}
          </p>
        )}
        <div className="auth-actions">
          <button type="button" className="btn btn-primary" disabled={phase.busy} onClick={() => void importNow()}>
            {phase.busy ? 'Import…' : 'Importer mes données'}
          </button>
          <button type="button" className="btn btn-secondary" disabled={phase.busy} onClick={() => void skip()}>
            Ne pas importer
          </button>
        </div>
        <p className="auth-muted auth-fineprint">Ces données restent sauvegardées sur l&apos;appareil dans tous les cas.</p>
      </Shell>
    );
  }

  return (
    <AuthContext.Provider value={authValue!}>
      {children}
      {welcome && <WelcomeNotice onClose={() => setWelcome(false)} />}
    </AuthContext.Provider>
  );
}
