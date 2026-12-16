import { lang, t, local, splitLanguage } from './i18n.js';
const optionalKeys = ['organization_short_ja', 'organization_short_en'];
const org = (r) =>
    organizationFor(r.organization || '')?.canonical || r.organization || t('untitled'),
  orgLabel = (s) => organizationFor(s)?.name[lang] || local(s);
const normalizeOrg = (value) => value.normalize('NFKC').trim().replace(/\s+/g, ' ').toLowerCase();
let organizations = new Map();

function buildOrganizations(records) {
  const index = new Map();
  for (const { name, shortName, category, order } of records) {
    if (
      !['faculty', 'other'].includes(category) ||
      !Number.isFinite(order) ||
      !['ja', 'en'].every(
        (key) =>
          typeof name?.[key] === 'string' &&
          name[key].trim() &&
          typeof shortName?.[key] === 'string' &&
          shortName[key].trim() &&
          Array.from(shortName[key]).length <= 3 &&
          !/[\r\n\t]/.test(shortName[key]),
      )
    ) {
      throw Error('Invalid organization: ' + JSON.stringify(name));
    }
    const canonical = name.ja === name.en ? name.ja : name.ja + '/' + name.en;
    const record = { name, shortName, category, order, canonical };
    for (const alias of [canonical, name.ja, name.en]) {
      const key = normalizeOrg(alias);
      if (index.has(key) && index.get(key) !== record)
        throw Error('Duplicate organization: ' + alias);
      index.set(key, record);
    }
  }
  return index;
}

function organizationFor(value) {
  return (
    organizations.get(normalizeOrg(value)) ??
    organizations.get(normalizeOrg(splitLanguage(value)[0]))
  );
}
const isFaculty = (name) => organizationFor(name)?.category === 'faculty';
function orgOrder(a, b) {
  const left = organizationFor(a),
    right = organizationFor(b);
  return (
    Number(isFaculty(b)) - Number(isFaculty(a)) ||
    (left?.order ?? Infinity) - (right?.order ?? Infinity) ||
    a.localeCompare(b, 'ja')
  );
}
// CSV overrides are organization-wide, independent of the search or group.
// A blank is allowed; one nonblank abbreviation anywhere is sufficient.
// Validate conflicts rather than silently choosing an arbitrary abbreviation.
let orgShortIndex = new Map();
function buildOrgShortIndex(rows) {
  const index = new Map();
  for (const r of rows) {
    const key = org(r);
    if (!index.has(key)) index.set(key, ['', '']);
    const pair = index.get(key);
    for (const [i, k] of optionalKeys.entries()) {
      const value = String(r[k] || '').trim();
      if (!value) continue;
      if (Array.from(value).length > 3 || /[\r\n\t]/.test(value))
        throw Error(t('shortLength') + key + ' / ' + k);
      if (pair[i] && pair[i] !== value) throw Error(t('shortConflict') + key + ' / ' + k);
      pair[i] = value;
    }
  }
  return index;
}
function shortOrgFor(name, language) {
  const i = language === 'ja' ? 0 : 1,
    [ja, en] = splitLanguage(name);
  return (
    orgShortIndex.get(organizationFor(name)?.canonical ?? name)?.[i] ||
    organizationFor(name)?.shortName[language] ||
    Array.from(language === 'ja' ? ja : en)
      .slice(0, 3)
      .join('')
  );
}
function shortOrg(name) {
  return shortOrgFor(name, lang);
}

export function configureOrganizations(master) {
  organizations = buildOrganizations(master);
}
export function setOrgShortIndex(index) {
  orgShortIndex = index;
}
export {
  org,
  orgLabel,
  orgOrder,
  isFaculty,
  buildOrgShortIndex,
  shortOrgFor,
  shortOrg,
  optionalKeys,
  organizations,
  organizationFor,
  buildOrganizations,
};
