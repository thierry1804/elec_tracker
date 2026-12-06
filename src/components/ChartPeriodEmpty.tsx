import { useSettings } from '../context/SettingsContext';
import { formatDateLong } from '../lib/chartTheme';
import './Charts.css';

/**
 * Des relevés existent, mais aucun dans la période affichée (30 jours par défaut, comptés depuis aujourd'hui) :
 * on le dit, avec la date du dernier relevé, au lieu de demander d'en ajouter.
 */
export default function ChartPeriodEmpty({ title, periodeJours, derniereDate }: { title: string; periodeJours: number; derniereDate: string }) {
  const { updateSettings } = useSettings();
  return (
    <div className="chart-container">
      <div className="chart-header">
        <h3 className="chart-title">{title}</h3>
      </div>
      <div className="chart-empty chart-empty--period">
        <p className="chart-empty-text">
          Aucun relevé sur les {periodeJours} derniers jours. Votre dernier relevé date du {formatDateLong(derniereDate)}.
        </p>
        <button type="button" className="btn btn-secondary btn-sm" onClick={() => updateSettings({ periodeGraphiques: 'tout' })}>
          Afficher tout l’historique
        </button>
      </div>
    </div>
  );
}
