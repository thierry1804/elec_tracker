/**
 * Échelle verticale resserrée autour des valeurs : un index de compteur ne descend jamais à 0 et ne varie que de
 * quelques kWh sur des dizaines de milliers, donc un axe qui part de 0 écrase la courbe en ligne droite.
 */
export function domaineAutour(values: readonly number[], marge = 0.15, ecartMin = 5): [number, number] | undefined {
  const finis = values.filter((v) => Number.isFinite(v));
  if (finis.length === 0) return undefined;
  const lo = Math.min(...finis);
  const hi = Math.max(...finis);
  const centre = (lo + hi) / 2;
  const ecart = Math.max(hi - lo, ecartMin);
  const pad = ecart * marge;
  return [Math.floor(centre - ecart / 2 - pad), Math.ceil(centre + ecart / 2 + pad)];
}
