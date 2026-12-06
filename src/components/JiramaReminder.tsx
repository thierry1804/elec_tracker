import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useApp } from '../context/AppContext';
import { useLayoutActions } from '../context/LayoutContext';
import { useSettings } from '../context/SettingsContext';
import { etatFenetreJirama, fenetreJirama, indexAEnvoyer, urlJiramaValide } from '../lib/jirama';
import './JiramaReminder.css';

type Copie = 'idle' | 'ok' | 'echec';

/** Force un nouveau rendu à la reprise de l'onglet et chaque minute (changement de jour). */
function useTopHorloge(): Date {
  const [, setTick] = useState(0);
  useEffect(() => {
    const maj = () => setTick((n) => n + 1);
    const visibilite = () => {
      if (document.visibilityState === 'visible') maj();
    };
    const id = window.setInterval(maj, 60_000);
    window.addEventListener('focus', maj);
    document.addEventListener('visibilitychange', visibilite);
    return () => {
      window.clearInterval(id);
      window.removeEventListener('focus', maj);
      document.removeEventListener('visibilitychange', visibilite);
    };
  }, []);
  return new Date();
}

/** Rappel du relevé à communiquer à la JIRAMA (compteurs postpayés, fenêtre d'envoi). */
export default function JiramaReminder() {
  const { data, marquerEnvoiJirama } = useApp();
  const { settings } = useSettings();
  const layoutActions = useLayoutActions();
  const [copie, setCopie] = useState<Copie>('idle');
  const maintenant = useTopHorloge();

  const fenetre = fenetreJirama(settings);
  const etat = etatFenetreJirama(maintenant, fenetre, data.releves);
  if (etat.phase !== 'ouverte') return null;
  const { releve, envoye } = etat;

  if (!releve) {
    return (
      <div className="jirama-reminder" role="status">
        <p className="jirama-reminder__text">
          Relevé JIRAMA à faire (jusqu'au {fenetre.fin})
        </p>
        <div className="jirama-reminder__actions">
          <button
            type="button"
            className="btn btn-primary jirama-reminder__btn"
            onClick={() => layoutActions?.openReleve()}
          >
            Prendre le relevé
          </button>
        </div>
      </div>
    );
  }

  if (envoye) {
    const jour = new Date(releve.envoyeJiramaLe as string).toLocaleDateString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
    });
    return (
      <div className="jirama-reminder jirama-reminder--done" role="status">
        <p className="jirama-reminder__text">Envoyé à la JIRAMA le {jour}</p>
        <button
          type="button"
          className="btn btn-secondary btn-sm jirama-reminder__btn"
          onClick={() => marquerEnvoiJirama(releve.id, null)}
        >
          Annuler l'envoi
        </button>
      </div>
    );
  }

  const chiffres = indexAEnvoyer(releve.creditRestantKwh);
  const urlOk = urlJiramaValide(settings.jiramaUrl ?? '');

  async function copier() {
    try {
      await navigator.clipboard.writeText(chiffres);
      setCopie('ok');
    } catch {
      setCopie('echec');
    }
  }

  return (
    <div className="jirama-reminder" role="status">
      <p className="jirama-reminder__text">
        Index à envoyer : <strong className="jirama-reminder__index">{chiffres}</strong>
      </p>
      <div className="jirama-reminder__actions">
        <button type="button" className="btn btn-primary jirama-reminder__btn" onClick={copier}>
          {copie === 'ok' ? 'Copié' : 'Copier'}
        </button>
        {urlOk ? (
          <a
            className="btn btn-secondary jirama-reminder__btn"
            href={(settings.jiramaUrl ?? '').trim()}
            target="_blank"
            rel="noopener noreferrer"
          >
            Ouvrir le site de la JIRAMA
          </a>
        ) : (
          <>
            <span className="btn btn-secondary jirama-reminder__btn jirama-reminder__btn--off" aria-disabled="true">
              Ouvrir le site de la JIRAMA
            </span>
            <Link className="jirama-reminder__link" to="/parametres?onglet=alertes">
              Renseigner l'adresse
            </Link>
          </>
        )}
        <button
          type="button"
          className="btn btn-secondary jirama-reminder__btn"
          onClick={() => marquerEnvoiJirama(releve.id, new Date().toISOString())}
        >
          J'ai envoyé à la JIRAMA
        </button>
      </div>
      {copie === 'echec' && (
        <p className="jirama-reminder__hint">
          Copie impossible : recopiez l'index {chiffres} à la main.
        </p>
      )}
    </div>
  );
}
