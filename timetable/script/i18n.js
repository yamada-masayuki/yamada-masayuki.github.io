let exceptions, platforms, roles, ui;
let lang = 'ja';
export function selectLanguage(next) {
  lang = next;
}
export function configureLocale({ locations, translations, pairs, ja, en }) {
  for (const key of new Set([...Object.keys(ja), ...Object.keys(en)])) {
    if (typeof ja[key] !== 'string' || typeof en[key] !== 'string')
      throw Error('Invalid translation: ' + key);
  }
  ui = { ja, en };
  platforms = new Map(Object.entries(locations));
  roles = new Map(Object.entries(translations));
  exceptions = pairs;
}
const t = (k) => ui[lang][k],
  jp = (s) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(s),
  latin = (s) => /[A-Za-z]/.test(s);
// Detect language boundaries rather than blindly splitting every slash. Exact exceptions handle irregular source entries.
function splitLanguage(value) {
  const s = String(value || '').trim();
  if (Object.hasOwn(exceptions, s)) return exceptions[s];
  if (!jp(s) || !latin(s)) return [s, s];
  for (const m of s.matchAll(/[/／]/g)) {
    const a = s.slice(0, m.index).trim(),
      b = s.slice(m.index + 1).trim();
    if (jp(a) && !jp(b) && latin(b)) return [a, b];
  }
  const par = s.match(
    /^(.*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}].*?)[（(]([^（）()]+)[）)]$/u,
  );
  if (par && latin(par[2]) && !jp(par[2]) && /\s/.test(par[2]))
    return [par[1].trim(), par[2].trim()];
  // Conservative fallback for future CSVs: explicit dash, line break or whitespace followed by an English phrase.
  for (const m of s.matchAll(/(?:[―—–]\s*|[\r\n]+|\s+)(?=[A-Z])/g)) {
    const a = s.slice(0, m.index).trim(),
      b = s.slice(m.index + m[0].length).trim();
    if (jp(a) && !jp(b) && /[A-Za-z]{2,}\s+[A-Za-z]{2,}/.test(b)) return [a, b];
  }
  return [s, s];
}
const local = (s) => splitLanguage(s)[lang === 'ja' ? 0 : 1];
const locLabel = (value) => platforms.get(value)?.[lang] || value;
const cls = (value) => platforms.get(value)?.className || 'other';
const role = (r) => (r.role_visibility.startsWith('2') ? '' : r.speaker_role);
const roleLabel = (r) => (lang === 'en' ? roles.get(role(r)) || role(r) : role(r));
export {
  lang,
  t,
  jp,
  local,
  splitLanguage,
  locLabel,
  cls,
  role,
  roleLabel,
  ui,
  platforms,
  exceptions,
};
