// Formatting helpers shared by tombstones and the info panel.
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function fmtUsd(n) {
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}

export function lifespanDays(g) {
  return Math.max(1, Math.round((new Date(g.died) - new Date(g.born)) / 86400000));
}

export function fmtLifespan(g) {
  const d = lifespanDays(g);
  return d === 1 ? '1 day' : `${d} days`;
}

export function fmtDates(g) {
  const a = new Date(g.born), b = new Date(g.died);
  const da = `${MONTHS[a.getUTCMonth()]} ${a.getUTCDate()}`, db = `${MONTHS[b.getUTCMonth()]} ${b.getUTCDate()}`;
  return a.getUTCFullYear() === b.getUTCFullYear()
    ? `${da} – ${db}, ${b.getUTCFullYear()}`
    : `${da}, ${a.getUTCFullYear()} – ${db}, ${b.getUTCFullYear()}`;
}
