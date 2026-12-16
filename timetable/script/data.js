import { t } from './i18n.js';
import { optionalKeys } from './organization.js';
export async function loadData() {
  const [csv, master, locations, translations, pairs, ja, en] = await Promise.all(
    [
      'programs.csv',
      'organizations.json',
      'platforms.json',
      'roles.json',
      'exceptions.json',
      'locales/ja.json',
      'locales/en.json',
    ].map(async (file) => {
      const response = await fetch('data/' + file);
      if (!response.ok) throw Error(file + ' HTTP ' + response.status);
      return file.endsWith('.csv') ? response.text() : response.json();
    }),
  );
  return { csv, master, locations, translations, pairs, ja, en };
}
const keys = [
  'id',
  'start',
  'end',
  'location',
  'capacity_calc',
  'capacity_display',
  'speaker',
  'speaker_role',
  'role_visibility',
  'title',
  'organization',
];
function parseCSV(text) {
  text = text.replace(/^\uFEFF/, '');
  const rows = [];
  let row = [],
    v = '',
    quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          v += '"';
          i++;
        } else quoted = false;
      } else v += c;
    } else if (c === '"' && v === '') {
      quoted = true;
    } else if (c === ',') {
      row.push(v);
      v = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(v);
      rows.push(row);
      row = [];
      v = '';
    } else v += c;
  }
  if (quoted) throw Error(t('csvQuotes'));
  if (row.length || v !== '') {
    row.push(v);
    rows.push(row);
  }
  const header = rows.shift() || [];
  if (keys.some((k) => !header.includes(k))) throw Error(t('csvHeader'));
  const out = rows
    .filter((r) => r.some(Boolean))
    .map((r, i) => {
      if (r.length !== header.length) throw Error(t('csvColumns').replace('{row}', i + 2));
      return Object.fromEntries(
        [...keys, ...optionalKeys].map((k) => [k, r[header.indexOf(k)] || '']),
      );
    });
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
  if (
    !out.length ||
    out.some(
      (r) =>
        !r.id ||
        !r.title ||
        !r.location ||
        !r.organization ||
        !time.test(r.start) ||
        !time.test(r.end),
    )
  )
    throw Error(t('csvFields'));
  if (new Set(out.map((r) => r.id)).size !== out.length) throw Error(t('csvDuplicate'));
  return out;
}
export { keys, parseCSV };
