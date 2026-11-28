import { useCallback, useEffect, useState } from 'react';
import {
  fetchAiConfig,
  fetchAiUsage,
  formatUsd,
  saveAiConfig,
  type AiConfig,
  type AiUsage,
} from '../../lib/ai/meterAi';

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Lecture de l'index par IA (Claude) : activation, clé API (chiffrée côté serveur), modèle, coût de chaque appel. */
export default function AiReadingSettings() {
  const [config, setConfig] = useState<AiConfig | null>(null);
  const [usage, setUsage] = useState<AiUsage | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [keyInput, setKeyInput] = useState('');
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
    if (await apply({ apiKey: keyInput.trim() })) setKeyInput('');
  };

  const model = config?.models.find((m) => m.id === config.model);

  return (
    <section className="settings-section settings-card" aria-labelledby="ai-reading-heading">
      <h3 id="ai-reading-heading" className="settings-card-title">
        Lecture du compteur par IA
      </h3>
      <p className="settings-hint settings-hint-inline">
        La photo est envoyée à votre serveur, qui la transmet à Claude (Anthropic) avec votre clé API, puis la jette. Chaque appel est facturé par
        Anthropic : son coût est tracé ci-dessous. Désactivée, l'app lit la photo sur l'appareil.
      </p>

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
        <div className="ai-settings-fields">
          <div className="ai-field-row ai-field-row-toggle">
            <label htmlFor="ai-read-enabled">Activer la lecture par IA</label>
            <input
              id="ai-read-enabled"
              type="checkbox"
              checked={config.enabled}
              disabled={busy || (!config.hasKey && !config.enabled)}
              onChange={(e) => void apply({ enabled: e.target.checked })}
            />
          </div>
          {!config.hasKey && <p className="settings-hint">Enregistrez d'abord une clé API pour pouvoir l'activer.</p>}

          <div className="ai-field-row">
            <label htmlFor="ai-read-key">Clé API Anthropic</label>
            {config.hasKey && (
              <p className="settings-hint" role="status">
                Clé enregistrée ({config.keyHint}), chiffrée en base. Elle n'est jamais réaffichée.
              </p>
            )}
            <input
              id="ai-read-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder={config.hasKey ? 'Remplacer la clé (sk-ant-…)' : 'sk-ant-…'}
              value={keyInput}
              onChange={(e) => setKeyInput(e.target.value)}
            />
            <div className="modal-actions">
              {config.hasKey && (
                <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => void apply({ apiKey: null })}>
                  Supprimer la clé
                </button>
              )}
              <button type="button" className="btn btn-primary btn-sm" disabled={busy || keyInput.trim().length < 20} onClick={() => void saveKey()}>
                Enregistrer la clé
              </button>
            </div>
          </div>

          <div className="ai-field-row">
            <label htmlFor="ai-read-model">Modèle</label>
            <select id="ai-read-model" value={config.model} disabled={busy} onChange={(e) => void apply({ model: e.target.value })}>
              {config.models.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>
          {model && (
            <p className="settings-hint">
              Tarif : {model.inputPerMTok} $ par million de jetons en entrée, {model.outputPerMTok} $ en sortie. Aujourd'hui : {config.usedToday} lecture
              {config.usedToday > 1 ? 's' : ''} sur {config.dailyLimit} autorisées.
            </p>
          )}

          {error && (
            <p className="settings-error" role="alert">
              {error}
            </p>
          )}
        </div>
      )}

      {usage && (
        <div className="ai-usage">
          <h4 className="ai-usage-title">Coût des appels</h4>
          <p className="settings-hint">
            Ce mois : <strong>{formatUsd(usage.totals.month.costUsd)}</strong> pour {usage.totals.month.calls} appel
            {usage.totals.month.calls > 1 ? 's' : ''}. Depuis le début : <strong>{formatUsd(usage.totals.all.costUsd)}</strong> ({usage.totals.all.calls}).
            Estimation d'après les jetons ; la facture Anthropic fait foi.
          </p>
          {usage.calls.length > 0 && (
            <div className="ai-usage-scroll">
              <table className="ai-usage-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Modèle</th>
                    <th>Jetons (entrée / sortie)</th>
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
                        {c.inputTokens} / {c.outputTokens}
                      </td>
                      <td className="mono">{formatUsd(c.costUsd)}</td>
                      <td>{c.status === 'ok' ? (c.resultValue ?? 'lu') : `échec (${c.errorCode})`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => void refreshUsage()}>
            Actualiser
          </button>
        </div>
      )}
    </section>
  );
}
