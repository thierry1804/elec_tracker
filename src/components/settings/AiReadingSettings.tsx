import { useCallback, useEffect, useState } from 'react';
import {
  fetchAiConfig,
  fetchAiUsage,
  formatUsd,
  saveAiConfig,
  type AiConfig,
  type AiModelInfo,
  type AiUsage,
} from '../../lib/ai/meterAi';
import './AiReadingSettings.css';

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Photo réduite à 1280 px (~1 600 jetons) + consigne : ordre de grandeur d'une lecture, pour comparer les modèles. */
const EST_INPUT = 2000;
const EST_OUTPUT = 300;

const estimate = (m: AiModelInfo) => (EST_INPUT * m.inputPerMTok + EST_OUTPUT * m.outputPerMTok) / 1_000_000;

const splitLabel = (label: string): [string, string] => {
  const i = label.indexOf(' (');
  return i < 0 ? [label, ''] : [label.slice(0, i), label.slice(i + 2, -1)];
};

/** Lecture de l'index par IA (Claude) : activation, clé API (chiffrée côté serveur), modèle, coût de chaque appel. */
export default function AiReadingSettings() {
  const [config, setConfig] = useState<AiConfig | null>(null);
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [keyInput, setKeyInput] = useState('');
  const [replacing, setReplacing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refreshUsage = useCallback(async () => setUsage(await fetchAiUsage(15)), []);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [c, u] = await Promise.all([fetchAiConfig(), fetchAiUsage(15)]);
      if (!alive) return;
      setConfig(c);
      setUsage(u);
      setLoaded(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  const apply = async (patch: Parameters<typeof saveAiConfig>[0]) => {
    setBusy(true);
    setError(null);
    try {
      setConfig(await saveAiConfig(patch));
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Enregistrement impossible.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  const saveKey = async () => {
    if (await apply({ apiKey: keyInput.trim() })) {
      setKeyInput('');
      setReplacing(false);
    }
  };

  const removeKey = async () => {
    if (await apply({ apiKey: null })) setConfirmDelete(false);
  };

  const status = !config ? null : config.enabled ? 'on' : config.hasKey ? 'off' : 'nokey';
  const statusText = { on: 'Activée', off: 'Désactivée', nokey: 'Clé manquante' };
  const showKeyForm = !!config && (!config.hasKey || replacing);
  const quotaPct = config ? Math.min(100, Math.round((config.usedToday / Math.max(1, config.dailyLimit)) * 100)) : 0;

  return (
    <section className="settings-section settings-card ai-read" aria-labelledby="ai-reading-heading">
      <header className="ai-read-head">
        <div>
          <h3 id="ai-reading-heading" className="settings-card-title">
            Lecture du compteur par IA
          </h3>
          <p className="settings-hint settings-hint-inline">
            Photographiez le compteur : Claude lit l&apos;index à votre place. La photo transite par votre serveur et n&apos;est jamais conservée. Désactivée, la
            lecture se fait sur l&apos;appareil.
          </p>
        </div>
        {config && (
          <label className="ai-switch" htmlFor="ai-read-enabled">
            <span className={`ai-pill ai-pill--${status}`}>{statusText[status!]}</span>
            <input
              id="ai-read-enabled"
              type="checkbox"
              role="switch"
              className="ai-switch-input"
              checked={config.enabled}
              disabled={busy || (!config.hasKey && !config.enabled)}
              onChange={(e) => void apply({ enabled: e.target.checked })}
              aria-label="Activer la lecture par IA"
            />
            <span className="ai-switch-track" aria-hidden />
          </label>
        )}
      </header>

      {!loaded && (
        <p className="settings-hint" role="status">
          Chargement…
        </p>
      )}
      {loaded && !config && (
        <p className="settings-hint settings-hint-warning" role="status">
          Serveur injoignable : ces réglages sont disponibles en ligne.
        </p>
      )}

      {config && (
        <>
          <div className="ai-block">
            <h4 className="ai-block-title">1. Clé API Anthropic</h4>
            {config.hasKey && !replacing && (
              <div className="ai-key-row">
                <span className="ai-key-mask mono" aria-label={`Clé enregistrée se terminant par ${config.keyHint}`}>
                  sk-ant-••••{config.keyHint}
                </span>
                <span className="settings-hint">Chiffrée en base, jamais réaffichée.</span>
                <div className="ai-key-actions">
                  <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setReplacing(true)}>
                    Remplacer
                  </button>
                  {confirmDelete ? (
                    <>
                      <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setConfirmDelete(false)}>
                        Annuler
                      </button>
                      <button type="button" className="btn btn-primary btn-sm ai-danger" disabled={busy} onClick={() => void removeKey()}>
                        Supprimer, et désactiver
                      </button>
                    </>
                  ) : (
                    <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => setConfirmDelete(true)}>
                      Supprimer
                    </button>
                  )}
                </div>
              </div>
            )}
            {showKeyForm && (
              <div className="ai-key-form">
                <label htmlFor="ai-read-key" className="ai-sr">
                  Clé API Anthropic
                </label>
                <input
                  id="ai-read-key"
                  type="password"
                  className="ai-key-input mono"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder="sk-ant-api03-…"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && keyInput.trim().length >= 20 && !busy) void saveKey();
                  }}
                />
                <button type="button" className="btn btn-primary btn-sm" disabled={busy || keyInput.trim().length < 20} onClick={() => void saveKey()}>
                  Enregistrer
                </button>
                {replacing && (
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => {
                      setReplacing(false);
                      setKeyInput('');
                    }}
                  >
                    Annuler
                  </button>
                )}
              </div>
            )}
            {!config.hasKey && (
              <p className="settings-hint">
                Créez une clé dans la console Anthropic (console.anthropic.com, rubrique « API keys »). Les appels sont facturés sur ce compte.
              </p>
            )}
          </div>

          <div className="ai-block">
            <h4 className="ai-block-title">2. Modèle</h4>
            <div className="ai-models" role="radiogroup" aria-label="Modèle utilisé">
              {config.models.map((m) => {
                const [name, desc] = splitLabel(m.label);
                const selected = m.id === config.model;
                return (
                  <label key={m.id} className={`ai-model${selected ? ' is-selected' : ''}`}>
                    <input
                      type="radio"
                      name="ai-read-model"
                      className="ai-sr"
                      checked={selected}
                      disabled={busy}
                      onChange={() => void apply({ model: m.id })}
                    />
                    <span className="ai-model-name">{name.replace('Claude ', '')}</span>
                    <span className="ai-model-desc">{desc}</span>
                    <span className="ai-model-cost mono">≈ {formatUsd(estimate(m))} / lecture</span>
                    <span className="ai-model-rate">
                      {m.inputPerMTok.toLocaleString('fr-FR')} $ / {m.outputPerMTok.toLocaleString('fr-FR')} $ par million de jetons
                    </span>
                  </label>
                );
              })}
            </div>
            <p className="settings-hint">Estimation pour une photo type ; le coût réel de chaque lecture est affiché après l&apos;appel et tracé ci-dessous.</p>
          </div>

          {error && (
            <p className="settings-error" role="alert">
              {error}
            </p>
          )}

          <div className="ai-block">
            <h4 className="ai-block-title">3. Consommation et coûts</h4>
            {usage ? (
              <>
                <dl className="ai-figures">
                  <div>
                    <dt>Ce mois</dt>
                    <dd className="mono">{formatUsd(usage.totals.month.costUsd)}</dd>
                    <span>
                      {usage.totals.month.calls} lecture{usage.totals.month.calls > 1 ? 's' : ''}
                    </span>
                  </div>
                  <div>
                    <dt>Depuis le début</dt>
                    <dd className="mono">{formatUsd(usage.totals.all.costUsd)}</dd>
                    <span>
                      {usage.totals.all.calls} lecture{usage.totals.all.calls > 1 ? 's' : ''}
                    </span>
                  </div>
                  <div>
                    <dt>Aujourd&apos;hui</dt>
                    <dd className="mono">
                      {config.usedToday} / {config.dailyLimit}
                    </dd>
                    <div className="ai-quota" role="progressbar" aria-valuemin={0} aria-valuemax={config.dailyLimit} aria-valuenow={config.usedToday} aria-label="Lectures du jour">
                      <span style={{ width: `${quotaPct}%` }} />
                    </div>
                  </div>
                </dl>
                {config.monthlyLimit != null && (
                  <p className="settings-hint" role="status">
                    Plan gratuit : {config.usedThisMonth ?? 0} / {config.monthlyLimit} lectures ce mois-ci. Le premium les rend illimitées.
                  </p>
                )}
                <p className="settings-hint">Estimation d&apos;après les jetons facturés ; la facture Anthropic fait foi.</p>
                {usage.calls.length > 0 ? (
                  <details className="ai-calls">
                    <summary>Derniers appels ({usage.calls.length})</summary>
                    <div className="ai-usage-scroll">
                      <table className="ai-usage-table">
                        <thead>
                          <tr>
                            <th>Date</th>
                            <th>Modèle</th>
                            <th>Jetons</th>
                            <th>Coût</th>
                            <th>Résultat</th>
                          </tr>
                        </thead>
                        <tbody>
                          {usage.calls.map((c) => (
                            <tr key={c.id}>
                              <td>{dateFmt.format(new Date(c.date))}</td>
                              <td>{c.model.replace('claude-', '')}</td>
                              <td className="mono">
                                {c.inputTokens} + {c.outputTokens}
                              </td>
                              <td className="mono">{formatUsd(c.costUsd)}</td>
                              <td className={c.status === 'ok' ? '' : 'ai-fail'}>
                                {c.status === 'ok' ? `${c.resultValue ?? 'lu'} kWh` : `échec (${c.errorCode})`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => void refreshUsage()}>
                      Actualiser
                    </button>
                  </details>
                ) : (
                  <p className="settings-hint">Aucune lecture pour l&apos;instant.</p>
                )}
              </>
            ) : (
              <p className="settings-hint">Coûts indisponibles pour le moment.</p>
            )}
          </div>
        </>
      )}
    </section>
  );
}
