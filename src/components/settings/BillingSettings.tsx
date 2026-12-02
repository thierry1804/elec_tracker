import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  DURATIONS,
  daysLeft,
  fetchBilling,
  initialMonths,
  METHOD_LABELS,
  priceFor,
  requestPremium,
  type Billing,
  type PaymentMethod,
  type PaymentRequestRow,
} from '../../lib/billing';
import { formatMontant } from '../../lib/format';
import './BillingSettings.css';

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });

const STATUS_LABEL: Record<PaymentRequestRow['status'], string> = {
  pending: 'En attente de validation',
  approved: 'Validée',
  rejected: 'Refusée',
};

const FREE_FEATURES = [
  '1 compteur, prépayé ou postpayé',
  'Relevés, achats, alertes et prévisions',
  'Lecture du compteur par photo sur l’appareil',
  '5 lectures par IA par mois',
  'Synchronisation et export de vos données',
];
const PREMIUM_FEATURES = [
  'Tout le plan gratuit',
  'Compteurs illimités (maison, bureau, local loué)',
  'Lectures par IA illimitées',
];

/** Abonnement : plan en cours, limites, et demande d'activation du premium (paiement Mobile Money validé à la main). */
export default function BillingSettings() {
  const [billing, setBilling] = useState<Billing | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [params] = useSearchParams();
  const [months, setMonths] = useState<number>(() => initialMonths(params.get('duree')));
  const [method, setMethod] = useState<PaymentMethod>('mvola');
  const [reference, setReference] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setBilling(await fetchBilling());
    setLoaded(true);
  };
  useEffect(() => {
    let alive = true;
    void fetchBilling().then((b) => {
      if (!alive) return;
      setBilling(b);
      setLoaded(true);
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!loaded) return <p className="settings-hint" role="status">Chargement de votre abonnement…</p>;
  if (!billing) {
    return (
      <section className="settings-section settings-card">
        <h3 className="settings-card-title">Abonnement</h3>
        <p className="settings-hint">Serveur injoignable. Reconnectez-vous à Internet pour consulter ou modifier votre abonnement.</p>
      </section>
    );
  }

  const premium = billing.plan === 'premium';
  const pending = billing.requests.find((r) => r.status === 'pending');
  const left = daysLeft(billing);
  const amount = priceFor(months, billing.prices);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await requestPremium({ months, method, reference: reference.trim() });
      setReference('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demande impossible.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="billing">
      <section className="settings-section settings-card" aria-labelledby="billing-plan">
        <h3 id="billing-plan" className="settings-card-title">
          Votre plan : {premium ? 'Premium' : 'Gratuit'}
        </h3>
        {premium ? (
          <p className="settings-hint settings-hint-inline">
            {billing.planUntil
              ? `Actif jusqu’au ${dateFmt.format(new Date(billing.planUntil))}${left != null && left <= 14 ? ` (plus que ${left} jour${left > 1 ? 's' : ''})` : ''}.`
              : 'Actif, sans date de fin.'}
          </p>
        ) : (
          <>
            <dl className="billing-usage">
              <div>
                <dt>Compteurs</dt>
                <dd>
                  {billing.usage.compteurs} <span>sur {billing.limits.maxCompteurs ?? '∞'} inclus</span>
                </dd>
              </div>
              <div>
                <dt>Lectures IA ce mois-ci</dt>
                <dd>
                  {billing.usage.aiThisMonth} <span>sur {billing.limits.aiPerMonth ?? '∞'}</span>
                </dd>
              </div>
            </dl>
            {billing.limits.maxCompteurs != null && billing.usage.compteurs > billing.limits.maxCompteurs && (
              <p className="settings-hint">Vos compteurs existants restent accessibles ; seul l’ajout est bloqué en gratuit.</p>
            )}
          </>
        )}
        <div className="billing-plans">
          <div className={`billing-plan${premium ? '' : ' billing-plan--current'}`}>
            <h4>Gratuit</h4>
            <ul>{FREE_FEATURES.map((f) => <li key={f}>{f}</li>)}</ul>
          </div>
          <div className={`billing-plan${premium ? ' billing-plan--current' : ''}`}>
            <h4>
              Premium <span className="billing-price">{formatMontant(billing.prices.monthAr)}/mois</span>
            </h4>
            <ul>{PREMIUM_FEATURES.map((f) => <li key={f}>{f}</li>)}</ul>
            <p className="settings-hint">{formatMontant(billing.prices.yearAr)} pour 12 mois.</p>
          </div>
        </div>
      </section>

      <section className="settings-section settings-card" aria-labelledby="billing-pay">
        <h3 id="billing-pay" className="settings-card-title">{premium ? 'Prolonger le premium' : 'Passer au premium'}</h3>
        {pending ? (
          <p className="billing-pending" role="status">
            Votre demande de {pending.months} mois ({formatMontant(pending.amountAr)}, référence {pending.reference}) est en
            attente de validation. Le premium s’active dès que votre paiement est confirmé.
          </p>
        ) : (
          <form className="billing-form" onSubmit={(e) => void submit(e)}>
            <ol className="billing-steps">
              <li>
                Choisissez la durée : <strong>{formatMontant(amount)}</strong> à payer.
              </li>
              <li>
                Envoyez le montant par Mobile Money :
                <ul className="billing-numbers">
                  {billing.instructions.split('·').map((line) => (
                    <li key={line}>{line.trim()}</li>
                  ))}
                </ul>
              </li>
              <li>Saisissez ci-dessous la référence de la transaction reçue par SMS.</li>
            </ol>
            <div className="ai-settings-fields">
              <div className="ai-field-row">
                <label htmlFor="billing-months">Durée</label>
                <select id="billing-months" className="objective-field-input settings-field-medium" value={months} onChange={(e) => setMonths(Number(e.target.value))}>
                  {DURATIONS.map((m) => (
                    <option key={m} value={m}>
                      {m === 12 ? '12 mois (1 an)' : `${m} mois`} — {formatMontant(priceFor(m, billing.prices))}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ai-field-row">
                <label htmlFor="billing-method">Moyen de paiement</label>
                <select id="billing-method" className="objective-field-input settings-field-medium" value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
                  {billing.methods.map((m) => (
                    <option key={m} value={m}>{METHOD_LABELS[m]}</option>
                  ))}
                </select>
              </div>
              <div className="ai-field-row">
                <label htmlFor="billing-ref">Référence de la transaction</label>
                <input id="billing-ref" className="objective-field-input" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="ex. MP2611.1234.A56789" autoComplete="off" required minLength={4} maxLength={64} />
              </div>
            </div>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button type="submit" className="btn btn-primary" disabled={busy || reference.trim().length < 4}>
              {busy ? 'Envoi…' : 'Envoyer ma demande'}
            </button>
          </form>
        )}
      </section>

      {billing.requests.length > 0 && (
        <section className="settings-section settings-card" aria-labelledby="billing-history">
          <h3 id="billing-history" className="settings-card-title">Mes demandes</h3>
          <ul className="billing-history">
            {billing.requests.map((r) => (
              <li key={r.id}>
                <span>{dateFmt.format(new Date(r.createdAt))} · {r.months} mois · {formatMontant(r.amountAr)}</span>
                <span className={`billing-status billing-status--${r.status}`}>{STATUS_LABEL[r.status]}</span>
                {r.status === 'rejected' && r.note && <span className="settings-hint">{r.note}</span>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
