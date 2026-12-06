import { useState, useEffect, useRef } from 'react';
import { getLastSaveTime } from '../lib/storage';
import { useSettings } from '../context/SettingsContext';
import {
  downloadBackup,
  parseImportFile,
  type ExportPayload,
} from '../lib/exportImport';
import { getStoredTheme, setStoredTheme, type Theme } from '../lib/theme';
import {
  loadReminderSettings,
  saveReminderSettings,
  requestNotificationPermission,
} from '../lib/reminders';
import { useApp } from '../context/AppContext';
import { validerReglagesJirama, texteChampSynchronise, texteUrlSynchronise, normaliserUrlJirama } from '../lib/jirama';

export type SettingsTabId = 'general' | 'compteurs' | 'alertes' | 'donnees' | 'avance' | 'abonnement';

export function useSettingsPage() {
  const { data, replaceData, mergeAndSetData } = useApp();
  const { settings: currentSettings, updateSettings } = useSettings();
  const [saved, setSaved] = useState(false);
  const [lastSave, setLastSave] = useState<string | null>(() => getLastSaveTime());
  const [importPayload, setImportPayload] = useState<ExportPayload | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [clipboardOk, setClipboardOk] = useState(false);
  const [theme, setTheme] = useState<Theme>(() => getStoredTheme() ?? 'auto');
  const [reminderEnabled, setReminderEnabled] = useState(false);
  const [reminderDaysBefore, setReminderDaysBefore] = useState(3);
  const [reminderByHabit, setReminderByHabit] = useState(false);
  const [budgetMensuelAr, setBudgetMensuelAr] = useState('');
  const [objectifKwhMois, setObjectifKwhMois] = useState('');
  const [uniteAffichage, setUniteAffichage] = useState<'ar' | 'kar'>('ar');
  const [arrondiMontant, setArrondiMontant] = useState<'entier' | 'decimales'>('entier');
  const [periodeGraphiques, setPeriodeGraphiques] = useState<'7' | '30' | '90' | 'tout'>('30');
  const [noteDuMois, setNoteDuMois] = useState('');
  const [jiramaUrl, setJiramaUrl] = useState('');
  const [jiramaJourDebut, setJiramaJourDebut] = useState('');
  const [jiramaJourFin, setJiramaJourFin] = useState('');
  const [jiramaUrlErreur, setJiramaUrlErreur] = useState<string | null>(null);
  const [jiramaJoursErreur, setJiramaJoursErreur] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const currentMonthKey = (() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  })();

  useEffect(() => {
    setLastSave(getLastSaveTime());
  }, [data]);

  useEffect(() => {
    const s = loadReminderSettings();
    setReminderEnabled(s.enabled);
    setReminderDaysBefore(s.daysBefore);
    setReminderByHabit(s.reminderByHabit ?? false);
  }, []);

  useEffect(() => {
    setBudgetMensuelAr(currentSettings.budgetMensuelAr != null ? String(currentSettings.budgetMensuelAr) : '');
    setObjectifKwhMois(currentSettings.objectifKwhMois != null ? String(currentSettings.objectifKwhMois) : '');
    setUniteAffichage(currentSettings.uniteAffichage ?? 'ar');
    setArrondiMontant(currentSettings.arrondiMontant ?? 'entier');
    setPeriodeGraphiques(currentSettings.periodeGraphiques ?? '30');
    setNoteDuMois(currentSettings.evenementsParMois?.[currentMonthKey] ?? '');
  }, [currentMonthKey, currentSettings]);

  const { jiramaUrl: urlSaved, jiramaJourDebut: debutSaved, jiramaJourFin: finSaved } = currentSettings;
  useEffect(() => {
    setJiramaUrl((prev) => texteUrlSynchronise(prev, urlSaved ?? ''));
  }, [urlSaved]);
  useEffect(() => {
    setJiramaJourDebut((prev) => texteChampSynchronise(prev, debutSaved != null ? String(debutSaved) : ''));
  }, [debutSaved]);
  useEffect(() => {
    setJiramaJourFin((prev) => texteChampSynchronise(prev, finSaved != null ? String(finSaved) : ''));
  }, [finSaved]);

  const handleJiramaUrlChange = (value: string) => {
    setJiramaUrl(value);
    const { erreurUrl } = validerReglagesJirama({ url: value, debut: '', fin: '' });
    setJiramaUrlErreur(erreurUrl);
    if (erreurUrl) return;
    updateSettings({ jiramaUrl: normaliserUrlJirama(value) ?? undefined });
  };

  const handleJiramaJoursChange = (debut: string, fin: string) => {
    setJiramaJourDebut(debut);
    setJiramaJourFin(fin);
    const { erreurJours } = validerReglagesJirama({ url: '', debut, fin });
    setJiramaJoursErreur(erreurJours);
    if (erreurJours) return;
    updateSettings({
      jiramaJourDebut: debut.trim() ? Number(debut) : undefined,
      jiramaJourFin: fin.trim() ? Number(fin) : undefined,
    });
  };

  const handleReminderToggle = async (checked: boolean) => {
    if (checked) {
      const perm = await requestNotificationPermission();
      if (perm === 'granted') {
        setReminderEnabled(true);
        saveReminderSettings({ enabled: true, daysBefore: reminderDaysBefore, reminderByHabit });
      }
    } else {
      setReminderEnabled(false);
      saveReminderSettings({ enabled: false, daysBefore: reminderDaysBefore, reminderByHabit });
    }
  };

  const handleReminderDaysChange = (value: number) => {
    const days = Math.max(0, Math.min(30, value));
    setReminderDaysBefore(days);
    saveReminderSettings({ enabled: reminderEnabled, daysBefore: days, reminderByHabit });
  };

  const handleReminderByHabitChange = (checked: boolean) => {
    setReminderByHabit(checked);
    saveReminderSettings({
      enabled: reminderEnabled,
      daysBefore: reminderDaysBefore,
      reminderByHabit: checked,
    });
  };

  const handleThemeChange = (next: Theme) => {
    setStoredTheme(next);
    setTheme(next);
  };

  const handleBudgetChange = (value: string) => {
    setBudgetMensuelAr(value);
    const n = parseFloat(value.replace(',', '.'));
    updateSettings({ budgetMensuelAr: Number.isFinite(n) && n >= 0 ? n : undefined });
  };

  const handleObjectifKwhChange = (value: string) => {
    setObjectifKwhMois(value);
    const n = parseFloat(value.replace(',', '.'));
    updateSettings({ objectifKwhMois: Number.isFinite(n) && n >= 0 ? n : undefined });
  };

  const handleUniteAffichageChange = (value: 'ar' | 'kar') => {
    setUniteAffichage(value);
    updateSettings({ uniteAffichage: value });
  };

  const handleArrondiMontantChange = (value: 'entier' | 'decimales') => {
    setArrondiMontant(value);
    updateSettings({ arrondiMontant: value });
  };

  const handlePeriodeGraphiquesChange = (value: '7' | '30' | '90' | 'tout') => {
    setPeriodeGraphiques(value);
    updateSettings({ periodeGraphiques: value });
  };

  const handleNoteDuMoisChange = (value: string) => {
    setNoteDuMois(value);
    const evenements = { ...(currentSettings.evenementsParMois ?? {}) };
    if (value.trim()) {
      evenements[currentMonthKey] = value;
    } else {
      delete evenements[currentMonthKey];
    }
    updateSettings({ evenementsParMois: Object.keys(evenements).length > 0 ? evenements : undefined });
  };

  const switchCompteur = (compteurActifId: string | undefined) => {
    updateSettings({ compteurActifId });
    window.location.reload();
  };

  const handleExport = () => downloadBackup(data);

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    setImportError(null);
    setImportPayload(null);
    if (!file) return;
    try {
      const payload = await parseImportFile(file);
      setImportPayload(payload);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'Import impossible.');
    }
  };

  const handleImportReplace = () => {
    if (!importPayload) return;
    replaceData(importPayload.data);
    setImportPayload(null);
  };

  const handleImportMerge = () => {
    if (!importPayload) return;
    mergeAndSetData(importPayload.data);
    setImportPayload(null);
  };

  const handleImportCancel = () => {
    setImportPayload(null);
    setImportError(null);
  };

  return {
    data,
    currentSettings,
    updateSettings,
    saved,
    setSaved,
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
    handleJiramaUrlChange,
    handleJiramaJoursChange,
    switchCompteur,
    handleExport,
    handleImportFile,
    handleImportReplace,
    handleImportMerge,
    handleImportCancel,
  };
}

export function formatLastSave(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '—';
  }
}
