import {
  ComposedChart,
  Line,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  Legend,
  ReferenceLine,
  ReferenceArea,
} from 'recharts';
import { precisionParReleve } from '../lib/precision';
import { getDonneesGraphiqueSolde, getProjectionIndexFinDeMois } from '../lib/calculs';
import { useCompteurMode } from '../lib/compteurMode';
import type { Releve } from '../types';
import { usePrevision } from '../context/PrevisionContext';
import ChartShell, { useChartPeriodeJours } from './ChartShell';
import ChartPeriodEmpty from './ChartPeriodEmpty';
import { ChartTooltipContent } from './ChartTooltip';
import {
  CHART_HEIGHT,
  CHART_MARGIN_WITH_RIGHT_LABEL,
  GRID_PROPS,
  LEGEND_STYLE,
  TOOLTIP_STYLE,
  SERIE_REAL,
  SERIE_FORECAST,
  SERIE_BAND,
  SERIE_BAND_STROKE,
  formatDateLong,
  yAxisKwhProps,
  xAxisDateProps,
} from '../lib/chartTheme';
import './Charts.css';
import { formatNombre } from '../lib/format';
import { domaineAutour, valeursPourDomaine } from '../lib/chartDomain';

interface SoldeChartProps {
  releves: Releve[];
}

interface ChartPoint {
  date: string;
  solde?: number;
  prevision?: number;
  /** Bas de la fourchette : défini seulement à partir du dernier relevé (sinon la bande partirait de zéro). */
  previsionMin?: number;
  previsionMax?: number;
  bandHeight?: number;
  /** Postpayé : index du relevé envoyé à la JIRAMA (marqueur), avec la date d'envoi. */
  envoye?: number;
  envoyeLe?: string;
  /** Postpayé : index prévu à l'époque pour ce relevé (marqueur), avec l'écart réel − prévu. */
  prevu?: number;
  ecart?: number;
}

const CLES_DOMAINE = ['solde', 'prevision', 'previsionMin', 'previsionMax', 'prevu'] as const;

// Marqueurs : formes différentes (disque coché / losange creux), contrastés via les variables du thème.
const MARQUEUR_ENVOYE = 'var(--accent)';
const MARQUEUR_PREVU = 'var(--text)';

interface DotProps {
  cx?: number;
  cy?: number;
  value?: number | null;
}

function DotEnvoye({ cx, cy, value }: DotProps) {
  if (cx == null || cy == null || value == null) return <g />;
  return (
    <g aria-hidden>
      <circle cx={cx} cy={cy} r={8} fill={MARQUEUR_ENVOYE} stroke="var(--bg)" strokeWidth={2} />
      <circle cx={cx} cy={cy} r={10} fill="none" stroke={MARQUEUR_ENVOYE} strokeWidth={1.5} />
      <path
        d={`M${cx - 3.5} ${cy + 0.5} L${cx - 1} ${cy + 3} L${cx + 3.5} ${cy - 2.5}`}
        fill="none"
        stroke="var(--accent-fg)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </g>
  );
}

function DotPrevu({ cx, cy, value }: DotProps) {
  if (cx == null || cy == null || value == null) return <g />;
  const r = 6;
  return (
    <polygon
      points={`${cx},${cy - r} ${cx + r},${cy} ${cx},${cy + r} ${cx - r},${cy}`}
      fill="var(--bg)"
      stroke={MARQUEUR_PREVU}
      strokeWidth={2}
      aria-hidden
    />
  );
}

function formatDateJour(dateStr: string): string {
  const d = new Date(dateStr.includes('T') ? dateStr : `${dateStr}T12:00:00`);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function formatEcart(v: number): string {
  return `${v >= 0 ? '+' : '−'}${formatNombre(Math.abs(v), 1)}`;
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;
const TOOLTIP_HIDDEN = ['previsionMin', 'bandHeight', 'intervalle'];

function parseReleveDayMs(dateStr: string): number {
  const d = dateStr.includes('T') ? dateStr : `${dateStr}T12:00:00`;
  return new Date(d).getTime();
}

export default function SoldeChart({ releves }: SoldeChartProps) {
  const periodeJours = useChartPeriodeJours();
  const postpaye = useCompteurMode() === 'postpaye';
  const titre = postpaye ? "Évolution de l'index" : 'Évolution du solde';
  const libelleDernier = postpaye ? 'Dernier index' : 'Dernier solde';
  const toutesLesDonnees = getDonneesGraphiqueSolde(releves);
  let actualData = toutesLesDonnees;
  if (periodeJours != null && periodeJours > 0) {
    const limit = Date.now() - periodeJours * MS_PER_DAY;
    actualData = actualData.filter((p) => parseReleveDayMs(p.date) >= limit);
  }
  const prevision = usePrevision();
  // Prépayé : épuisement du crédit. Postpayé : index attendu jusqu'à la fin du mois courant.
  const projectionMois =
    postpaye && prevision.tauxJournalier != null
      ? getProjectionIndexFinDeMois(releves, prevision.tauxJournalier)
      : null;
  const forecastWithInterval = postpaye
    ? (projectionMois?.points ?? [])
    : prevision.donneesPrevision.length > 0
      ? prevision.donneesPrevision
      : [];

  if (actualData.length === 0 && toutesLesDonnees.length > 0 && periodeJours != null) {
    return <ChartPeriodEmpty title={titre} periodeJours={periodeJours} derniereDate={toutesLesDonnees[toutesLesDonnees.length - 1].date} />;
  }

  if (actualData.length === 0) {
    return (
      <div className="chart-container">
        <div className="chart-header">
          <h3 className="chart-title">{titre}</h3>
        </div>
        <div className="chart-empty">
          <p className="chart-empty-text">Ajoutez des relevés pour voir l'évolution</p>
        </div>
      </div>
    );
  }

  const lastActual = actualData[actualData.length - 1];
  const firstActual = actualData[0];
  const delta =
    actualData.length >= 2 ? lastActual.solde - firstActual.solde : null;
  const deltaStr =
    delta != null
      ? `${delta >= 0 ? '+' : ''}${formatNombre(delta, 1)} kWh sur la période`
      : null;

  const summary = (
    <>
      <span className="chart-summary-item">
        {libelleDernier} <strong className="mono">{formatNombre(lastActual.solde, 1)} kWh</strong>
      </span>
      {deltaStr && <span className="chart-summary-item">{deltaStr}</span>}
    </>
  );

  const precisions = postpaye ? precisionParReleve(releves) : null;
  const dataWithPrevision: ChartPoint[] = actualData.map((p, i) => ({
    date: p.date,
    solde: p.solde,
    ...(postpaye
      ? {
          envoye: p.envoyeJiramaLe ? p.solde : undefined,
          envoyeLe: p.envoyeJiramaLe,
          prevu: p.releveId ? precisions?.get(p.releveId)?.prevu : undefined,
          ecart: p.releveId ? precisions?.get(p.releveId)?.ecart : undefined,
        }
      : {}),
    prevision: i === actualData.length - 1 ? p.solde : undefined,
    // La fourchette démarre au dernier relevé, avec une hauteur nulle.
    previsionMin: i === actualData.length - 1 ? p.solde : undefined,
    previsionMax: i === actualData.length - 1 ? p.solde : undefined,
    bandHeight: i === actualData.length - 1 ? 0 : undefined,
  }));

  forecastWithInterval.forEach(({ date, solde, soldeMin, soldeMax }) => {
    dataWithPrevision.push({
      date,
      prevision: solde,
      previsionMin: soldeMin,
      previsionMax: soldeMax,
      bandHeight: Math.max(0, soldeMax - soldeMin),
    });
  });

  // Postpayé : l'index ne descend jamais à 0, l'échelle suit donc les valeurs (relevés, projection et fourchette).
  // `allowDataOverflow` : la fourchette est une aire empilée dont la base part de 0, sans cela l'axe serait élargi jusqu'à 0.
  const domaine = postpaye
    ? domaineAutour(
        valeursPourDomaine(dataWithPrevision, CLES_DOMAINE),
      )
    : undefined;

  const hasEnvoye = dataWithPrevision.some((p) => p.envoye != null);
  const hasPrevu = dataWithPrevision.some((p) => p.prevu != null);
  const hasBand = forecastWithInterval.some((r) => r.soldeMax - r.soldeMin > 0.5);
  const hasForecast = forecastWithInterval.length > 0;
  const lastReleveDate = lastActual.date;
  const forecastEndDate = hasForecast
    ? forecastWithInterval[forecastWithInterval.length - 1].date
    : null;

  const tableRows = [
    ...actualData.map((p) => {
      const prevuReleve = p.releveId ? precisions?.get(p.releveId)?.prevu : undefined;
      return {
        date: formatDateLong(p.date),
        solde: `${formatNombre(p.solde, 2)} kWh`,
        type: 'Relevé',
        jirama: p.envoyeJiramaLe ? formatDateJour(p.envoyeJiramaLe) : '—',
        prevu: prevuReleve != null ? `${formatNombre(prevuReleve, 2)} kWh` : '—',
      };
    }),
    ...forecastWithInterval.slice(0, 14).map((p) => ({
      date: formatDateLong(p.date),
      solde: `${formatNombre(p.solde, 2)} kWh`,
      type: postpaye ? 'Projection' : 'Prévision',
      jirama: '—',
      prevu: '—',
    })),
  ].slice(-20);

  return (
    <ChartShell
      title={titre}
      summary={summary}
      showPeriod
      ariaSummary={`${postpaye ? 'Index' : 'Solde'} électrique, dernier relevé ${formatNombre(lastActual.solde, 1)} kilowattheures`}
      tableColumns={[
        { key: 'date', header: 'Date' },
        { key: 'solde', header: postpaye ? 'Index' : 'Solde', align: 'right' },
        { key: 'type', header: 'Type' },
        ...(postpaye
          ? [
              { key: 'jirama', header: 'JIRAMA' },
              { key: 'prevu', header: 'Prévu', align: 'right' as const },
            ]
          : []),
      ]}
      tableRows={tableRows}
    >
      <ResponsiveContainer width="100%" height={CHART_HEIGHT}>
        <ComposedChart data={dataWithPrevision} margin={CHART_MARGIN_WITH_RIGHT_LABEL}>
          <CartesianGrid {...GRID_PROPS} />
          <XAxis dataKey="date" {...xAxisDateProps(dataWithPrevision.length)} />
          <YAxis {...yAxisKwhProps(postpaye ? { domain: domaine ?? ['auto', 'auto'], allowDataOverflow: domaine != null, allowDecimals: false } : undefined)} />
          <Tooltip
            content={
              <ChartTooltipContent
                hiddenKeys={TOOLTIP_HIDDEN}
                labelFormatter={(l) => formatDateLong(l)}
                rowFormatter={(key, val, _name, point) => {
                  const pt = point as ChartPoint | undefined;
                  if (key === 'envoye') {
                    return {
                      label: pt?.envoyeLe ? `Envoyé le ${formatDateJour(pt.envoyeLe)}` : 'Envoyé à la JIRAMA',
                      value: `${formatNombre(val, 2)} kWh`,
                      color: MARQUEUR_ENVOYE,
                    };
                  }
                  if (key === 'prevu') {
                    return {
                      label: 'Prévu',
                      value: `${formatNombre(val, 2)}${pt?.ecart != null ? ` · écart ${formatEcart(pt.ecart)}` : ''} kWh`,
                      color: MARQUEUR_PREVU,
                    };
                  }
                  const labels: Record<string, string> = {
                    solde: postpaye ? 'Index' : 'Solde réel',
                    prevision: postpaye ? 'Projection' : 'Prévision',
                  };
                  return {
                    label: labels[key] ?? key,
                    value: `${formatNombre(val, 2)} kWh`,
                    color: key === 'solde' ? SERIE_REAL : SERIE_FORECAST,
                  };
                }}
              />
            }
            contentStyle={TOOLTIP_STYLE}
          />
          {(hasForecast || hasBand || hasEnvoye || hasPrevu) && (
            <Legend
              {...LEGEND_STYLE}
              formatter={(value) =>
                value === 'solde'
                  ? 'Réel'
                  : value === 'prevision'
                    ? postpaye
                      ? 'Projection fin de mois'
                      : 'Prévision'
                    : value === 'intervalle'
                      ? 'Fourchette'
                      : value === 'envoye'
                        ? 'Envoyé à la JIRAMA'
                        : value === 'prevu'
                          ? "Prévu à l'époque"
                          : value
              }
            />
          )}
          {hasForecast && forecastEndDate && (
            <ReferenceArea
              x1={lastReleveDate}
              x2={forecastEndDate}
              fill="oklch(from var(--amber) l c h / 0.06)"
              strokeOpacity={0}
            />
          )}
          <ReferenceLine
            x={lastReleveDate}
            stroke="var(--border)"
            strokeDasharray="4 4"
            label={{
              value: 'Dernier relevé',
              position: 'insideTopRight',
              fill: 'var(--muted)',
              fontSize: 12,
            }}
          />
          {hasBand && (
            <>
              <Area
                type="monotone"
                dataKey="previsionMin"
                stackId="band"
                fill="var(--bg)"
                stroke="none"
                legendType="none"
              />
              <Area
                type="monotone"
                dataKey="bandHeight"
                stackId="band"
                fill={SERIE_BAND}
                stroke="none"
                name="intervalle"
              />
              <Line
                type="monotone"
                dataKey="previsionMin"
                stroke={SERIE_BAND_STROKE}
                strokeWidth={1}
                strokeDasharray="4 4"
                dot={false}
                connectNulls
                legendType="none"
              />
            </>
          )}
          <Line
            type="monotone"
            dataKey="solde"
            name="solde"
            stroke={SERIE_REAL}
            strokeWidth={2}
            dot={{ r: 3, fill: SERIE_REAL, strokeWidth: 0 }}
            activeDot={{ r: 5, fill: SERIE_REAL }}
            connectNulls={false}
          />
          {hasForecast && (
            <Line
              type="monotone"
              dataKey="prevision"
              name="prevision"
              stroke={SERIE_FORECAST}
              strokeWidth={2}
              strokeDasharray="6 4"
              dot={false}
              connectNulls
            />
          )}
          {postpaye && hasPrevu && (
            <Line
              dataKey="prevu"
              name="prevu"
              stroke={MARQUEUR_PREVU}
              strokeWidth={0}
              legendType="diamond"
              dot={<DotPrevu />}
              activeDot={false}
              isAnimationActive={false}
              connectNulls={false}
            />
          )}
          {postpaye && hasEnvoye && (
            <Line
              dataKey="envoye"
              name="envoye"
              stroke={MARQUEUR_ENVOYE}
              strokeWidth={0}
              legendType="circle"
              dot={<DotEnvoye />}
              activeDot={false}
              isAnimationActive={false}
              connectNulls={false}
            />
          )}
        </ComposedChart>
      </ResponsiveContainer>
    </ChartShell>
  );
}
