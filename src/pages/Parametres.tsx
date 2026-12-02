import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import PageHeader from '../components/PageHeader';
import SettingsTabs from '../components/settings/SettingsTabs';
import SettingsPageContent from '../components/settings/SettingsPageContent';
import type { SettingsTabId } from '../hooks/useSettingsPage';
import '../components/settings/Settings.css';

const TAB_LEADS: Record<SettingsTabId, string> = {
  general: 'Thème, unités et affichage des graphiques.',
  compteurs: 'Gérez plusieurs compteurs, prépayés ou postpayés.',
  alertes: 'Rappels, objectifs et notes du mois.',
  donnees: 'Export, import et sauvegarde de vos données.',
  avance: 'Lecture du compteur par IA et assistant local.',
  abonnement: 'Votre plan, ses limites et le passage au premium.',
};

const TAB_IDS = Object.keys(TAB_LEADS) as SettingsTabId[];

export default function Parametres() {
  const [params] = useSearchParams();
  const requested = params.get('onglet');
  const [activeTab, setActiveTab] = useState<SettingsTabId>(
    TAB_IDS.includes(requested as SettingsTabId) ? (requested as SettingsTabId) : 'general',
  );

  return (
    <div className="page parametres">
      <PageHeader title="Paramètres" lead={TAB_LEADS[activeTab]} />
      <div className="settings-shell">
        <aside className="settings-sidebar">
          <SettingsTabs activeTab={activeTab} onTabChange={setActiveTab} />
        </aside>
        <SettingsPageContent activeTab={activeTab} onOpenTab={setActiveTab} />
      </div>
    </div>
  );
}

