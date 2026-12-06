import { useEffect, useRef, useState } from 'react';
import { useSettingsPage, formatLastSave, type SettingsTabId } from '../../hooks/useSettingsPage';
import { useEmbeddedAi } from '../../context/EmbeddedAiContext';
import { MODELS } from '../../lib/ai/models';
import { buildFullAiContext } from '../../lib/ai/buildContext';
import type { CompteurMode, ModelTier } from '../../types';
import { exportRelevesCSV, exportAchatsCSV } from '../../lib/csvExport';
import { loadDataForCompteur } from '../../lib/storage';
import { JIRAMA_JOUR_DEBUT_DEFAUT, JIRAMA_JOUR_FIN_DEFAUT } from '../../lib/jirama';
import { labelMode, nomCompteurPrincipal, useCompteurMode } from '../../lib/compteurMode';
import { downloadReportHtml } from '../../lib/reportExport';
import { downloadReportPdf } from '../../lib/pdfExport';
import { generateTextSummary, copyToClipboard } from '../../lib/clipboardSummary';
import DeleteConfirmButton from '../DeleteConfirmButton';
import AiReadingSettings from './AiReadingSettings';
import BillingSettings from './BillingSettings';
import { canAddCompteur, fetchBilling, type Billing } from '../../lib/billing';
import { IconTrash } from '../nav/NavIcons';
import '../Modal.css';
import './Settings.css';

const REPORT_TIMEOUT_MS = 35_000;

const IconSun = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41" />
  </svg>
);

const IconClock = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="9" />
    <polyline points="12 7 12 12 15 14" />
  </svg>
);

const IconMonitor = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="2" y="3" width="20" height="14" rx="2" ry="2" />
    <line x1="8" y1="21" x2="16" y2="21" />
    <line x1="12" y1="17" x2="12" y2="21" />
  </svg>
);

const IconMoon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
  </svg>
);

const THEME_CHOICES = [
  { value: 'light', label: 'Clair', Icon: IconSun },
  { value: 'auto', label: 'Auto', Icon: IconClock },
  { value: 'dark', label: 'Sombre', Icon: IconMoon },
] as const;

const IconUpload = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
    <polyline points="17 8 12 3 7 8" />
    <line x1="12" y1="3" x2="12" y2="15" />
  </svg>
);

const IconSave = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" />
    <polyline points="17 21 17 13 7 13 7 21" />
    <polyline points="7 3 7 8 15 8" />
  </svg>
);

const IconTarget = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="12" cy="12" r="10" />
    <circle cx="12" cy="12" r="6" />
    <circle cx="12" cy="12" r="2" />
  </svg>
);

const IconBell = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </svg>
);

const IconSparkles = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z" />
  </svg>
);

const IconCheck = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M20 6 9 17l-5-5" />
  </svg>
);

const IconBraces = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M8 3H7a2 2 0 0 0-2 2v5c0 1-1 2-2 2 1 0 2 1 2 2v5a2 2 0 0 0 2 2h1" />
    <path d="M16 21h1a2 2 0 0 0 2-2v-5c0-1 1-2 2-2-1 0-2-1-2-2V5a2 2 0 0 0-2-2h-1" />
  </svg>
);

const IconTable = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <rect x="3" y="3" width="18" height="18" rx="2" />
    <line x1="3" y1="9" x2="21" y2="9" />
    <line x1="3" y1="15" x2="21" y2="15" />
    <line x1="9" y1="3" x2="9" y2="21" />
    <line x1="15" y1="3" x2="15" y2="21" />
  </svg>
);

const IconCart = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <circle cx="9" cy="21" r="1" />
    <circle cx="20" cy="21" r="1" />
    <path d="M1 1h4l2.68 13.39a2 2 0 0 0 2 1.61h9.72a2 2 0 0 0 2-1.61L23 6H6" />
  </svg>
);

const IconFileReport = () => (
  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
    <polyline points="14 2 14 8 20 8" />
    <line x1="8" y1="13" x2="16" y2="13" />
    <line x1="8" y1="17" x2="14" y2="17" />
  </svg>
);

export interface SettingsPageContentProps {
  activeTab: SettingsTabId;
  /** Ouvre un autre onglet (ex. renvoyer vers l'abonnement depuis la limite de compteurs). */
  onOpenTab?: (tab: SettingsTabId) => void;
}

export default function SettingsPageContent({ activeTab, onOpenTab }: SettingsPageContentProps) {
  const embeddedAi = useEmbeddedAi();
  const [billing, setBilling] = useState<Billing | null>(null);
  useEffect(() => {
    let alive = true;
    void fetchBilling().then((b) => {
      if (alive) setBilling(b);
    });
    return () => {
      alive = false;
    };
  }, []);
  const [reportLoading, setReportLoading] = useState<'html' | 'pdf' | null>(null);
  const [newCompteurNom, setNewCompteurNom] = useState('');
  const [newCompteurMode, setNewCompteurMode] = useState<CompteurMode>('prepaye');
  const mode = useCompteurMode();
  const {
    data,
    currentSettings,
    updateSettings,
    lastSave,
    importPayload,
    importError,
    clipboardOk,
    setClipboardOk,
    theme,
    reminderEnabled,
    reminderDaysBefore,
    reminderByHabit,
    budgetMensuelAr,
    objectifKwhMois,
    uniteAffichage,
    arrondiMontant,
    periodeGraphiques,
    noteDuMois,
    jiramaUrl,
    jiramaJourDebut,
    jiramaJourFin,
    jiramaUrlErreur,
    jiramaJoursErreur,
    handleJiramaUrlChange,
    handleJiramaJoursChange,
    fileInputRef,
    handleReminderToggle,
    handleReminderDaysChange,
    handleReminderByHabitChange,
    handleThemeChange,
    handleBudgetChange,
    handleObjectifKwhChange,
    handleUniteAffichageChange,
    handleArrondiMontantChange,
    handlePeriodeGraphiquesChange,
    handleNoteDuMoisChange,
    switchCompteur,
    handleExport,
    handleImportFile,
    handleImportReplace,
    handleImportMerge,
    handleImportCancel,
  } = useSettingsPage();

  const handleReportExport = async (format: 'html' | 'pdf') => {
    setReportLoading(format);
    try {
      let synthesis = null;
      if (embeddedAi.isReady) {
        const context = buildFullAiContext(data, null);
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), REPORT_TIMEOUT_MS);
        try {
          const result = await embeddedAi.runTask('report', context, controller.signal);
          if (result?.task === 'report') synthesis = result.result;
        } finally {
          clearTimeout(timeout);
        }
      }
      if (format === 'html') {
        downloadReportHtml(data, synthesis);
      } else {
        downloadReportPdf(data, synthesis);
      }
    } finally {
      setReportLoading(null);
    }
  };

  const modelReady = embeddedAi.status === 'ready';
  const modelDownloading = embeddedAi.status === 'downloading';
  const isCheckingWebGpu = embeddedAi.status === 'checking';
  const progressPct = embeddedAi.progress
    ? Math.round(embeddedAi.progress.progress * 100)
    : 0;

  return (
    <div
      className="settings-panel"
      role="tabpanel"
      id={`settings-panel-${activeTab}`}
      aria-labelledby={`settings-tab-${activeTab}`}
    >
      <div className={`settings-form settings-form--${activeTab}`}>
        {activeTab === 'general' && (
          <>
            <section className="settings-section settings-card" aria-labelledby="theme-heading">
              <h3 id="theme-heading" className="settings-card-title settings-card-title-with-icon">
                <IconSun />
                Apparence
              </h3>
              <p className="settings-hint">Choisir le thème de l'application.</p>
              <div className="theme-toggle theme-toggle-three" role="group" aria-label="Thème d’affichage">
                {THEME_CHOICES.map(({ value, label, Icon }) => (
                  <button
                    key={value}
                    type="button"
                    className={`theme-toggle-option ${theme === value ? 'theme-toggle-option-active' : ''}`}
                    onClick={() => handleThemeChange(value)}
                    aria-pressed={theme === value}
                  >
                    <Icon />
                    <span>{label}</span>
                  </button>
                ))}
              </div>
              <p className="settings-hint settings-hint-inline">
                Auto : sombre de 18 h à 6 h, clair en journée, selon l&apos;heure de l&apos;appareil.
              </p>
            </section>

            <section className="settings-section settings-card" aria-labelledby="affichage-heading">
              <h3 id="affichage-heading" className="settings-card-title settings-card-title-with-icon">
                <IconMonitor />
                Affichage
              </h3>
              <p className="settings-hint settings-hint-inline">
                Unité des montants et période par défaut des graphiques.
              </p>
              <div className="ai-settings-fields settings-field-grid">
                <div className="ai-field-row">
                  <label htmlFor="settings-unite">Unité des montants</label>
                  <select
                    id="settings-unite"
                    className="objective-field-input settings-field-narrow"
                    value={uniteAffichage}
                    onChange={(e) => handleUniteAffichageChange(e.target.value as 'ar' | 'kar')}
                  >
                    <option value="ar">Ar</option>
                    <option value="kar">kAr</option>
                  </select>
                </div>
                <div className="ai-field-row">
                  <label htmlFor="settings-arrondi">Arrondi des montants</label>
                  <select
                    id="settings-arrondi"
                    className="objective-field-input settings-field-narrow"
                    value={arrondiMontant}
                    onChange={(e) => handleArrondiMontantChange(e.target.value as 'entier' | 'decimales')}
                  >
                    <option value="entier">Entier</option>
                    <option value="decimales">Décimales</option>
                  </select>
                </div>
                <div className="ai-field-row">
                  <label htmlFor="settings-periode">Période des graphiques</label>
                  <select
                    id="settings-periode"
                    className="objective-field-input settings-field-narrow"
                    value={periodeGraphiques}
                    onChange={(e) => handlePeriodeGraphiquesChange(e.target.value as '7' | '30' | '90' | 'tout')}
                  >
                    <option value="7">7 jours</option>
                    <option value="30">30 jours</option>
                    <option value="90">90 jours</option>
                    <option value="tout">Tout</option>
                  </select>
                </div>
              </div>
            </section>
          </>
        )}

        {activeTab === 'compteurs' && (
          <section className="settings-section settings-card" aria-labelledby="compteur-heading">
            <h3 id="compteur-heading" className="settings-card-title settings-card-title-with-icon">
              <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /><polyline points="9 22 9 12 15 12 15 22" /></svg>
              Compteur
            </h3>
            <p className="settings-hint settings-hint-inline">
              Gérez plusieurs compteurs. Chaque compteur est prépayé ou postpayé.
            </p>
            <div className="ai-settings-fields">
              <div className="ai-field-row">
                <label htmlFor="settings-compteur">Compteur actif</label>
                <select
                  id="settings-compteur"
                  className="objective-field-input settings-field-medium"
                  value={currentSettings.compteurActifId ?? ''}
                  onChange={(e) => {
                    switchCompteur(e.target.value || undefined);
                  }}
                >
                  <option value="">
                    {nomCompteurPrincipal(currentSettings)} ({labelMode(currentSettings.modePrincipal ?? 'prepaye')})
                  </option>
                  {(currentSettings.compteurs ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nom} ({labelMode(c.mode)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="settings-compteur-add">
                <input
                  type="text"
                  className="objective-field-input"
                  placeholder="Nom du nouveau compteur"
                  id="new-compteur-name"
                  value={newCompteurNom}
                  onChange={(e) => setNewCompteurNom(e.target.value)}
                />
                <select
                  id="new-compteur-mode"
                  className="objective-field-input settings-compteur-mode"
                  aria-label="Type du nouveau compteur"
                  value={newCompteurMode}
                  onChange={(e) =>
                    setNewCompteurMode(e.target.value === 'postpaye' ? 'postpaye' : 'prepaye')
                  }
                >
                  <option value="prepaye">Prépayé</option>
                  <option value="postpaye">Postpayé</option>
                </select>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  disabled={!canAddCompteur(billing, 1 + (currentSettings.compteurs ?? []).length)}
                  onClick={() => {
                    const nom = newCompteurNom.trim();
                    if (!nom) return;
                    const id = `compteur-${Date.now()}`;
                    const compteurs = [
                      ...(currentSettings.compteurs ?? []),
                      { id, nom, mode: newCompteurMode },
                    ];
                    updateSettings({ compteurs });
                    setNewCompteurNom('');
                    setNewCompteurMode('prepaye');
                  }}
                >
                  + Ajouter
                </button>
              </div>
              {!canAddCompteur(billing, 1 + (currentSettings.compteurs ?? []).length) && (
                <p className="settings-hint" role="status">
                  Le plan gratuit est limité à {billing?.limits.maxCompteurs} compteur.{' '}
                  {onOpenTab && (
                    <button type="button" className="btn-link" onClick={() => onOpenTab('abonnement')}>
                      Passer au premium
                    </button>
                  )}
                </p>
              )}
              <div className="settings-compteur-list">
                <div className="settings-compteur-row">
                  <CompteurModeRow
                    nom={nomCompteurPrincipal(currentSettings)}
                    mode={currentSettings.modePrincipal ?? 'prepaye'}
                    hasData={compteurADesDonnees()}
                    onChange={(next) => updateSettings({ modePrincipal: next })}
                    onRename={(nom) => updateSettings({ nomPrincipal: nom })}
                  />
                </div>
                {(currentSettings.compteurs ?? []).map((c) => (
                  <div key={c.id} className="settings-compteur-row">
                    <CompteurModeRow
                      nom={c.nom}
                      mode={c.mode}
                      hasData={compteurADesDonnees(c.id)}
                      onChange={(next) => {
                        const compteurs = (currentSettings.compteurs ?? []).map((x) =>
                          x.id === c.id ? { ...x, mode: next } : x
                        );
                        updateSettings({ compteurs });
                      }}
                      onRename={(nom) => {
                        const compteurs = (currentSettings.compteurs ?? []).map((x) =>
                          x.id === c.id ? { ...x, nom } : x
                        );
                        updateSettings({ compteurs });
                      }}
                    />
                    <DeleteConfirmButton
                      itemLabel={c.nom}
                      undoMessage={`Compteur « ${c.nom} » supprimé`}
                      onConfirm={() => {
                        const compteurs = (currentSettings.compteurs ?? []).filter((x) => x.id !== c.id);
                        const patch: Partial<typeof currentSettings> = { compteurs };
                        if (currentSettings.compteurActifId === c.id) patch.compteurActifId = undefined;
                        updateSettings(patch);
                        if (currentSettings.compteurActifId === c.id) window.location.reload();
                      }}
                      icon={<IconTrash />}
                    />
                  </div>
                ))}
              </div>
            </div>
          </section>
        )}

        {activeTab === 'alertes' && (
          <>
            <section className="settings-section settings-card" aria-labelledby="rappels-heading">
              <h3 id="rappels-heading" className="settings-card-title settings-card-title-with-icon">
                <IconBell />
                Rappels
              </h3>
              <p className="settings-hint">
                {mode === 'postpaye'
                  ? "Notification à l'ouverture de l'app si le dernier relevé est trop ancien."
                  : "Notification à l'ouverture de l'app si le crédit arrive à épuisement."}
              </p>
              <label className="reminder-toggle-label">
                <input
                  type="checkbox"
                  className="reminder-toggle-input"
                  checked={reminderEnabled}
                  onChange={(e) => handleReminderToggle(e.target.checked)}
                  aria-describedby="rappels-days-hint"
                />
                <span className="reminder-toggle-track" aria-hidden>
                  <span className="reminder-toggle-thumb" />
                </span>
                <span className="reminder-toggle-text">
                  {mode === 'postpaye' ? "Me rappeler de relever l'index" : 'Me rappeler de recharger'}
                </span>
              </label>
              <div className="reminder-days-field">
                <label htmlFor="reminder-days" className="reminder-days-label">
                  {mode === 'postpaye' ? 'Jours depuis le dernier relevé' : 'Jours avant épuisement'}
                </label>
                <input
                  id="reminder-days"
                  type="number"
                  min={0}
                  max={90}
                  className="reminder-days-input"
                  value={reminderDaysBefore}
                  onChange={(e) => handleReminderDaysChange(parseInt(e.target.value, 10) || 0)}
                  aria-describedby="rappels-days-hint"
                />
              </div>
              <p id="rappels-days-hint" className="settings-hint settings-hint-inline">
                {mode === 'postpaye'
                  ? 'Alerte si le dernier relevé date de plus de jours que ce nombre.'
                  : 'Alerte si jours restants ≤ ce nombre (défaut : 3).'}
              </p>
              {mode === 'prepaye' && (
              <label className="reminder-toggle-label settings-toggle-spaced">
                <input
                  type="checkbox"
                  className="reminder-toggle-input"
                  checked={reminderByHabit}
                  onChange={(e) => handleReminderByHabitChange(e.target.checked)}
                />
                <span className="reminder-toggle-track" aria-hidden>
                  <span className="reminder-toggle-thumb" />
                </span>
                <span className="reminder-toggle-text">Rappel basé sur l'habitude (prochaine recharge suggérée)</span>
              </label>
              )}
            </section>

            <section className="settings-section settings-card" aria-labelledby="objectif-heading">
              <h3 id="objectif-heading" className="settings-card-title settings-card-title-with-icon">
                <IconTarget />
                Objectif mensuel
              </h3>
              <p className="settings-hint settings-hint-inline">
                Optionnel : budget ou plafond de consommation pour l’indicateur du tableau de bord.
              </p>
              <div className="objective-fields">
                <div className="objective-field-row">
                  <label htmlFor="settings-budget" className="objective-field-label">Budget (Ar / mois)</label>
                  <input
                    id="settings-budget"
                    type="text"
                    inputMode="numeric"
                    className="objective-field-input"
                    value={budgetMensuelAr}
                    onChange={(e) => handleBudgetChange(e.target.value)}
                    placeholder="ex: 50000"
                  />
                </div>
                <div className="objective-field-row">
                  <label htmlFor="settings-objectif-kwh" className="objective-field-label">Objectif consommation (kWh / mois)</label>
                  <input
                    id="settings-objectif-kwh"
                    type="text"
                    inputMode="decimal"
                    className="objective-field-input"
                    value={objectifKwhMois}
                    onChange={(e) => handleObjectifKwhChange(e.target.value)}
                    placeholder="ex: 120"
                  />
                </div>
              </div>
            </section>

            {mode === 'postpaye' && (
              <section className="settings-section settings-card" aria-labelledby="jirama-heading">
                <h3 id="jirama-heading" className="settings-card-title settings-card-title-with-icon">
                  <IconBell />
                  Relevé JIRAMA
                </h3>
                <p className="settings-hint settings-hint-inline">
                  Fenêtre d’envoi de l’index à la JIRAMA, et page où vous le saisissez.
                </p>
                <div className="objective-fields">
                  <div className="objective-field-row">
                    <label htmlFor="settings-jirama-url" className="objective-field-label">Adresse de saisie</label>
                    <input
                      id="settings-jirama-url"
                      type="url"
                      inputMode="url"
                      className="objective-field-input"
                      value={jiramaUrl}
                      onChange={(e) => handleJiramaUrlChange(e.target.value)}
                      aria-describedby={jiramaUrlErreur ? 'jirama-url-hint jirama-url-erreur' : 'jirama-url-hint'}
                      aria-invalid={jiramaUrlErreur != null}
                    />
                  </div>
                  <p id="jirama-url-hint" className="settings-hint settings-hint-inline">
                    Page où vous saisissez votre index
                  </p>
                  {jiramaUrlErreur && (
                    <p id="jirama-url-erreur" className="settings-error" role="alert">{jiramaUrlErreur}</p>
                  )}
                  <div className="objective-field-row">
                    <label htmlFor="settings-jirama-debut" className="objective-field-label">Premier jour d’envoi</label>
                    <input
                      id="settings-jirama-debut"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={28}
                      className="objective-field-input"
                      value={jiramaJourDebut}
                      placeholder={String(JIRAMA_JOUR_DEBUT_DEFAUT)}
                      onChange={(e) => handleJiramaJoursChange(e.target.value, jiramaJourFin)}
                      aria-describedby={jiramaJoursErreur ? 'jirama-jours-hint jirama-jours-erreur' : 'jirama-jours-hint'}
                      aria-invalid={jiramaJoursErreur != null}
                    />
                  </div>
                  <div className="objective-field-row">
                    <label htmlFor="settings-jirama-fin" className="objective-field-label">Dernier jour d’envoi</label>
                    <input
                      id="settings-jirama-fin"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={28}
                      className="objective-field-input"
                      value={jiramaJourFin}
                      placeholder={String(JIRAMA_JOUR_FIN_DEFAUT)}
                      onChange={(e) => handleJiramaJoursChange(jiramaJourDebut, e.target.value)}
                      aria-describedby={jiramaJoursErreur ? 'jirama-jours-hint jirama-jours-erreur' : 'jirama-jours-hint'}
                      aria-invalid={jiramaJoursErreur != null}
                    />
                  </div>
                  <p id="jirama-jours-hint" className="settings-hint settings-hint-inline">
                    Jours du mois (1 à 28). Par défaut : du {JIRAMA_JOUR_DEBUT_DEFAUT} au {JIRAMA_JOUR_FIN_DEFAUT}.
                  </p>
                  {jiramaJoursErreur && (
                    <p id="jirama-jours-erreur" className="settings-error" role="alert">{jiramaJoursErreur}</p>
                  )}
                </div>
              </section>
            )}

            <section className="settings-section settings-card" aria-labelledby="notes-heading">
              <h3 id="notes-heading" className="settings-card-title settings-card-title-with-icon">
                <IconFileReport />
                Notes du mois
              </h3>
              <p className="settings-hint settings-hint-inline">
                Annotez le mois en cours (ex. invités, clim, panne, voyage) pour expliquer un pic de consommation.
              </p>
              <textarea
                className="objective-field-input settings-textarea-full"
                rows={3}
                value={noteDuMois}
                onChange={(e) => handleNoteDuMoisChange(e.target.value)}
                placeholder="ex: Climatisation toute la semaine, invités..."
              />
              {noteDuMois.trim() && (
                <button
                  type="button"
                  className="btn btn-secondary btn-sm settings-note-clear"
                  onClick={() => handleNoteDuMoisChange('')}
                >
                  Effacer la note
                </button>
              )}
            </section>
          </>
        )}

        {activeTab === 'donnees' && (
          <section className="settings-section settings-card" aria-labelledby="sauvegarde-heading">
            <h3 id="sauvegarde-heading" className="settings-card-title settings-card-title-with-icon">
              <IconSave />
              Sauvegarde
            </h3>
            <p className="settings-hint backup-last-save">
              Dernière sauvegarde : <strong>{formatLastSave(lastSave)}</strong>
            </p>
            <div className="backup-groups">
              <div className="backup-group">
                <div className="backup-group-text">
                  <h4>Sauvegarde complète</h4>
                  <p>Un fichier JSON avec tout votre suivi, à garder ou à réimporter.</p>
                </div>
                <div className="backup-group-actions">
                  <button
                type="button"
                className="btn btn-secondary backup-btn"
                onClick={handleExport}
                title="Exporter la sauvegarde (JSON)"
                aria-label="Exporter la sauvegarde JSON"
              >
                <IconBraces />
                <span className="backup-btn-label">Exporter</span>
              </button>
                  <label
                className="btn btn-secondary backup-btn backup-btn-import"
                title="Importer une sauvegarde (JSON)"
                aria-label="Importer une sauvegarde JSON"
              >
                <IconUpload />
                <span className="backup-btn-label">Importer</span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json"
                  onChange={handleImportFile}
                  className="input-hidden"
                  aria-label="Choisir un fichier de sauvegarde JSON"
                />
              </label>
                </div>
              </div>
              <div className="backup-group">
                <div className="backup-group-text">
                  <h4>Tableurs (CSV)</h4>
                  <p>Pour ouvrir vos données dans un tableur.</p>
                </div>
                <div className="backup-group-actions">
                  <button
                type="button"
                className="btn btn-secondary backup-btn"
                onClick={() => exportRelevesCSV(data.releves, mode)}
                title="Exporter les relevés (CSV)"
                aria-label="Exporter les relevés en CSV"
              >
                <IconTable />
                <span className="backup-btn-label">Relevés</span>
              </button>
                  <button
                type="button"
                className="btn btn-secondary backup-btn"
                onClick={() => exportAchatsCSV(data.achats, mode)}
                title={mode === 'postpaye' ? 'Exporter les factures (CSV)' : 'Exporter les achats (CSV)'}
                aria-label={mode === 'postpaye' ? 'Exporter les factures en CSV' : 'Exporter les achats en CSV'}
              >
                <IconCart />
                <span className="backup-btn-label">{mode === 'postpaye' ? 'Factures' : 'Achats'}</span>
              </button>
                </div>
              </div>
              <div className="backup-group">
                <div className="backup-group-text">
                  <h4>Rapport</h4>
                  <p>Un résumé lisible, à imprimer ou à partager.</p>
                </div>
                <div className="backup-group-actions">
                  <button
                type="button"
                className="btn btn-secondary backup-btn"
                disabled={reportLoading !== null}
                onClick={() => handleReportExport('html')}
                title="Exporter le rapport (HTML)"
                aria-label="Exporter le rapport HTML"
              >
                <IconFileReport />
                <span className="backup-btn-label">{reportLoading === 'html' ? '…' : 'Page web'}</span>
              </button>
                  <button
                type="button"
                className="btn btn-secondary backup-btn"
                disabled={reportLoading !== null}
                onClick={() => handleReportExport('pdf')}
                title="Exporter le rapport (PDF)"
                aria-label="Exporter le rapport PDF"
              >
                <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                  <path d="M10 12h4M10 16h4M10 20h2" />
                </svg>
                <span className="backup-btn-label">{reportLoading === 'pdf' ? '…' : 'PDF'}</span>
              </button>
                </div>
              </div>
              <div className="backup-group">
                <div className="backup-group-text">
                  <h4>Résumé rapide</h4>
                  <p>Quelques lignes à coller dans un message.</p>
                </div>
                <div className="backup-group-actions">
                  <button
                type="button"
                className={`btn btn-secondary backup-btn${clipboardOk ? ' active' : ''}`}
                onClick={async () => {
                  const text = generateTextSummary(data);
                  const ok = await copyToClipboard(text);
                  if (ok) {
                    setClipboardOk(true);
                    setTimeout(() => setClipboardOk(false), 2000);
                  }
                }}
                title={clipboardOk ? 'Copié !' : 'Copier le résumé (texte)'}
                aria-label="Copier le résumé en texte"
              >
                {clipboardOk ? <IconCheck /> : (
                  <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
                    <path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1" />
                  </svg>
                )}
                <span className="backup-btn-label">{clipboardOk ? 'Copié' : 'Copier le texte'}</span>
              </button>
                </div>
              </div>
            </div>
            {importError && (
              <p className="settings-error" role="alert">
                {importError}
              </p>
            )}
            {importPayload && (
              <div className="import-summary">
                <p>
                  Fichier valide : <strong>{importPayload.data.releves.length}</strong> relevé
                  {importPayload.data.releves.length !== 1 ? 's' : ''},{' '}
                  <strong>{importPayload.data.achats.length}</strong>{' '}
                  {mode === 'postpaye' ? 'facture' : 'achat'}
                  {importPayload.data.achats.length !== 1 ? 's' : ''}.
                </p>
                <p className="settings-hint">Remplacer écrase toutes les données actuelles. Fusionner ajoute les entrées sans doublon (par id).</p>
                <div className="modal-actions">
                  <button type="button" className="btn btn-secondary" onClick={handleImportCancel}>
                    Annuler
                  </button>
                  <button type="button" className="btn btn-secondary" onClick={handleImportMerge}>
                    Fusionner
                  </button>
                  <button type="button" className="btn btn-primary" onClick={handleImportReplace}>
                    Remplacer
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {activeTab === 'avance' && <AiReadingSettings />}
        {activeTab === 'abonnement' && <BillingSettings />}

        {activeTab === 'avance' && (
          <section className="settings-section settings-card" aria-labelledby="assistant-heading">
            <h3 id="assistant-heading" className="settings-card-title settings-card-title-with-icon">
              <IconSparkles />
              Assistant local
            </h3>
            <p className="settings-hint settings-hint-inline">
              Modèle embarqué dans le navigateur pour la prévision, l’analyse et les rapports.
              Sans téléchargement, l’app utilise les calculs locaux.
            </p>

            {isCheckingWebGpu && (
              <p className="settings-hint" role="status">
                Vérification de la compatibilité avec cet appareil…
              </p>
            )}

            {!isCheckingWebGpu && embeddedAi.status === 'unsupported' && (
              <p className="settings-hint settings-hint-warning" role="status">
                {embeddedAi.webGpuReason ?? 'WebGPU non disponible sur cet appareil.'}
                {' '}L’assistant local ne peut pas être installé ici ; les calculs locaux restent disponibles.
              </p>
            )}

            {embeddedAi.isWebGpuSupported && (
              <div className="ai-settings-fields">
                <div className="ai-field-row ai-field-row-toggle">
                  <label htmlFor="settings-ai-enabled">Activer l’assistant</label>
                  <input
                    id="settings-ai-enabled"
                    type="checkbox"
                    checked={embeddedAi.settings.enabled}
                    onChange={(e) => embeddedAi.setEnabled(e.target.checked)}
                  />
                </div>

                <div className="ai-field-row">
                  <label htmlFor="settings-ai-model">Modèle</label>
                  <select
                    id="settings-ai-model"
                    value={embeddedAi.settings.modelTier}
                    disabled={modelDownloading || embeddedAi.status === 'inferring'}
                    onChange={(e) => embeddedAi.setModelTier(e.target.value as ModelTier)}
                  >
                    {(Object.keys(MODELS) as ModelTier[]).map((tier) => (
                      <option key={tier} value={tier}>
                        {MODELS[tier].label} ({MODELS[tier].sizeLabel})
                      </option>
                    ))}
                  </select>
                </div>

                <p className="settings-hint">
                  Premier téléchargement : {MODELS[embeddedAi.settings.modelTier].sizeLabel}. Wi‑Fi recommandé.
                  Nécessite Chrome ou Edge récent avec accélération graphique.
                </p>

                {modelDownloading && embeddedAi.progress && (
                  <div className="ai-download-progress" role="status">
                    <progress max={100} value={progressPct} />
                    <span className="settings-hint">
                      Téléchargement du modèle… {progressPct} %
                    </span>
                  </div>
                )}

                {modelReady && (
                  <p className="settings-hint" role="status">
                    Modèle prêt
                    {embeddedAi.settings.downloadedAt
                      ? ` (téléchargé le ${formatLastSave(embeddedAi.settings.downloadedAt)})`
                      : ''}
                  </p>
                )}

                {embeddedAi.error && (
                  <p className="settings-hint settings-hint-warning" role="alert">
                    {embeddedAi.error}
                  </p>
                )}
              </div>
            )}

            {embeddedAi.isWebGpuSupported && (
              <div className="ai-actions">
                {!modelReady && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    disabled={modelDownloading}
                    onClick={() => embeddedAi.downloadModel()}
                  >
                    {modelDownloading ? 'Téléchargement…' : 'Télécharger le modèle'}
                  </button>
                )}
                {modelReady && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => embeddedAi.clearModel()}
                  >
                    Supprimer le modèle
                  </button>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}

function compteurADesDonnees(id?: string): boolean {
  const data = loadDataForCompteur(id);
  return data.releves.length > 0 || data.achats.length > 0;
}

const NOM_COMPTEUR_MAX = 120;

/** Nom modifiable sur place : Entrée ou clic ailleurs valide, Échap annule, un nom vide est refusé. */
function CompteurNameField({ nom, onCommit }: { nom: string; onCommit: (nom: string) => void }) {
  const [value, setValue] = useState(nom);
  const cancelled = useRef(false);

  useEffect(() => {
    setValue(nom);
  }, [nom]);

  const commit = () => {
    if (cancelled.current) {
      cancelled.current = false;
      setValue(nom);
      return;
    }
    const next = value.trim().slice(0, NOM_COMPTEUR_MAX);
    if (!next) {
      setValue(nom);
      return;
    }
    setValue(next);
    if (next !== nom) onCommit(next);
  };

  return (
    <input
      type="text"
      className="objective-field-input settings-compteur-name"
      aria-label={`Nom du compteur ${nom}`}
      value={value}
      maxLength={NOM_COMPTEUR_MAX}
      onChange={(e) => setValue(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
        if (e.key === 'Escape') {
          cancelled.current = true;
          e.currentTarget.blur();
        }
      }}
    />
  );
}

function CompteurModeRow({
  nom,
  mode,
  hasData,
  onChange,
  onRename,
}: {
  nom: string;
  mode: CompteurMode;
  /** Le compteur contient déjà des relevés ou achats : le changement de type est confirmé. */
  hasData: boolean;
  onChange: (mode: CompteurMode) => void;
  onRename: (nom: string) => void;
}) {
  const [pending, setPending] = useState<CompteurMode | null>(null);

  const request = (next: CompteurMode) => {
    if (next === mode) return;
    if (hasData) setPending(next);
    else onChange(next);
  };

  return (
    <>
      <CompteurNameField nom={nom} onCommit={onRename} />
      <select
        className="objective-field-input settings-compteur-mode"
        aria-label={`Type de ${nom}`}
        value={pending ?? mode}
        onChange={(e) => request(e.target.value === 'postpaye' ? 'postpaye' : 'prepaye')}
      >
        <option value="prepaye">Prépayé</option>
        <option value="postpaye">Postpayé</option>
      </select>
      {pending && (
        <div className="settings-compteur-confirm" role="alertdialog" aria-label={`Changer le type de ${nom}`}>
          <p>
            {pending === 'postpaye'
              ? 'Passer en postpayé : les relevés seront lus comme un index qui monte, et la consommation sera « relevé courant − relevé précédent ».'
              : 'Passer en prépayé : les relevés seront lus comme un crédit qui baisse, et la consommation sera « relevé précédent − relevé courant ».'}{' '}
            Les données existantes ne sont pas modifiées.
          </p>
          <div className="settings-compteur-confirm-actions">
            <button
              type="button"
              className="btn btn-primary btn-sm"
              onClick={() => {
                onChange(pending);
                setPending(null);
              }}
            >
              Changer en {labelMode(pending).toLowerCase()}
            </button>
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPending(null)}>
              Annuler
            </button>
          </div>
        </div>
      )}
    </>
  );
}
