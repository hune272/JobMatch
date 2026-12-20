import type { JobLocation, JobSeniority, JobWorkMode } from './jobs';

/** Lower-case, accents stripped, punctuation turned into single spaces. */
export function flatText(s: string): string {
  return s
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, ' ')
    .trim();
}

/** "(m/w/d)", "(f/m/x)", "(all genders)" and similar suffixes that differ between reposts. */
const GENDER_TAG = /\((?:[mwfdx]\s*\/\s*){1,3}[mwfdx]\)|\((?:all genders|gn)\)/gi;

export function cleanJobTitle(title: string): string {
  return title.replace(GENDER_TAG, '').replace(/\s+/g, ' ').trim();
}

/**
 * Same company + title + city → same fingerprint, whatever the source. Used to spot the same job
 * posted on two sources (the second one is kept as a duplicate, hidden from the list).
 */
export function jobFingerprint(company: string, title: string, city?: string): string {
  const co = flatText(company)
    .replace(/\b(srl|sa|gmbh|ag|ltd|limited|inc|llc|bv|sas|s r l)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return [co, flatText(cleanJobTitle(title)), flatText(city ?? '')].join('|');
}

const SENIORITY_RULES: Array<[JobSeniority, RegExp]> = [
  [
    'internship',
    /\b(intern|internship|interns|trainee|stagiar|stagiu|praktikum|werkstudent|working student)\b/,
  ],
  ['junior', /\b(junior|jr|entry level|entry|graduate|absolvent)\b/],
  ['lead', /\b(lead|head|principal|staff|director|vp|chief)\b/],
  ['senior', /\b(senior|sr|expert)\b/],
  ['mid', /\b(mid|medior|intermediate|mid level)\b/],
];

/** Best guess from the job title; undefined when the title gives no hint. */
export function detectSeniority(title: string): JobSeniority | undefined {
  const t = flatText(title);
  for (const [level, re] of SENIORITY_RULES) if (re.test(t)) return level;
  return undefined;
}

export function detectWorkMode(...texts: Array<string | undefined>): JobWorkMode {
  const t = flatText(texts.filter(Boolean).join(' '));
  if (/\b(hybrid|hibrid)\b/.test(t)) return 'hybrid';
  if (/\b(remote|anywhere|work from home|wfh|la distanta)\b/.test(t)) return 'remote';
  return 'unknown';
}

const COUNTRY_ALIASES: Record<string, string> = {
  ro: 'Romania',
  romania: 'Romania',
  românia: 'Romania',
  de: 'Germany',
  germany: 'Germany',
  deutschland: 'Germany',
  uk: 'United Kingdom',
  'united kingdom': 'United Kingdom',
  gb: 'United Kingdom',
  us: 'United States',
  usa: 'United States',
  'united states': 'United States',
  nl: 'Netherlands',
  netherlands: 'Netherlands',
  fr: 'France',
  france: 'France',
  pl: 'Poland',
  poland: 'Poland',
  es: 'Spain',
  spain: 'Spain',
  pt: 'Portugal',
  portugal: 'Portugal',
  at: 'Austria',
  austria: 'Austria',
  hu: 'Hungary',
  hungary: 'Hungary',
};

const ROMANIAN_CITIES = new Set([
  'cluj napoca',
  'cluj',
  'bucuresti',
  'bucharest',
  'iasi',
  'timisoara',
  'brasov',
  'sibiu',
  'oradea',
  'constanta',
  'targu mures',
]);

/** Splits "Cluj-Napoca, Romania" / "Remote - Europe" / "Berlin" into city, country and mode. */
export function parseLocation(
  raw: string,
  hints: { remote?: boolean; mode?: JobWorkMode } = {},
): JobLocation {
  const text = raw.trim();
  let mode: JobWorkMode = hints.mode ?? detectWorkMode(text);
  if (mode === 'unknown' && hints.remote === true) mode = 'remote';
  const parts = text
    .split(/[,;/|·]|\s[-–]\s/)
    .map((p) => p.trim())
    .filter(
      (p) => p && !/^(remote|hybrid|hibrid|on-?site|anywhere|worldwide|full remote)$/i.test(p),
    );
  let city: string | undefined;
  let country: string | undefined;
  for (const p of parts) {
    const known = COUNTRY_ALIASES[p.toLowerCase()];
    if (known) {
      country ??= known;
      continue;
    }
    if (!city && !/\b(europe|emea|eu|americas|apac|latam|cet|timezone|time zone)\b/i.test(p))
      city = p;
  }
  if (city && !country && ROMANIAN_CITIES.has(flatText(city))) country = 'Romania';
  if (city && /^cluj$/i.test(city)) city = 'Cluj-Napoca';
  return { raw: text, ...(city ? { city } : {}), ...(country ? { country } : {}), mode };
}
