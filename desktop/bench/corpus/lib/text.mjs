/**
 * Fictional content for the corpus: people, companies, addresses, and a
 * prose generator that reads like real documents. Every name, number and
 * address is invented (555 phone numbers, example.com mail, test cards).
 */
import { rng } from './common.mjs';

export const PEOPLE = [
  'Avery Lindqvist',
  'Jordan Okafor',
  'Priya Raman',
  'Mateo Alvarez',
  'Hana Kobayashi',
  'Elias Brandt',
  'Sofia Marchetti',
  'Noah Castellanos',
  'Amara Nwosu',
  'Lucas Ferreira',
  'Ingrid Solberg',
  'Ravi Deshpande',
  'Chloé Fontaine',
  'Tomasz Wierzbicki',
  'Yara Haddad',
  'Daniel Mercer',
  'Meera Iyer',
  'Oskar Lindgren',
  'Grace Whitfield',
  'Kenji Watanabe',
];

export const COMPANIES = [
  'Bluepine Logistics LLC',
  'Harborview Analytics Inc.',
  'Quillstone Publishing Ltd.',
  'Copperleaf Health Partners',
  'Northgate Engineering GmbH',
  'Saffron & Sage Catering Co.',
  'Lumen Ridge Software Pty Ltd',
  'Tidewater Marine Supply',
];

export const STREETS = [
  '1420 Larkspur Avenue',
  '88 Old Mill Road, Suite 300',
  '2071 Juniper Court',
  '5 Kestrel Lane',
  '310 Waverly Street, Floor 4',
  '77 Quarry Hill Drive',
  '19 Beacon Row',
  '6400 Meridian Parkway',
];

export const CITIES = [
  'Springfield, IL 62704',
  'Riverton, WY 82501',
  'Fairview, OR 97024',
  'Lakewood, CO 80226',
  'Greenville, SC 29601',
  'Madison, WI 53703',
  'Salem, MA 01970',
  'Franklin, TN 37064',
];

/** person index -> contact details */
export function contact(i) {
  const name = PEOPLE[i % PEOPLE.length];
  const [first, last] = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .split(' ');
  const n = String(100 + ((i * 37) % 99)).padStart(4, '0');
  return {
    name,
    email: `${first}.${last}@example.com`,
    phone: `(555) 01${String(i % 10)}-${n}`,
    street: STREETS[i % STREETS.length],
    city: CITIES[(i * 3) % CITIES.length],
    company: COMPANIES[i % COMPANIES.length],
  };
}

const NOUNS = [
  'agreement',
  'schedule',
  'deliverable',
  'invoice',
  'shipment',
  'milestone',
  'budget',
  'forecast',
  'policy',
  'review',
  'proposal',
  'audit',
  'warehouse',
  'customer',
  'supplier',
  'contract',
  'report',
  'system',
  'region',
  'quarter',
  'team',
  'process',
  'platform',
  'project',
  'service',
  'document',
  'workflow',
  'committee',
  'estimate',
  'portfolio',
];
const ADJ = [
  'quarterly',
  'revised',
  'preliminary',
  'final',
  'regional',
  'internal',
  'external',
  'detailed',
  'annual',
  'operational',
  'confidential',
  'strategic',
  'updated',
  'standard',
  'additional',
  'independent',
  'substantial',
  'reasonable',
  'proposed',
  'current',
];
const VERBS = [
  'reviews',
  'approves',
  'summarises',
  'describes',
  'supports',
  'requires',
  'confirms',
  'tracks',
  'outlines',
  'reflects',
  'improves',
  'reduces',
  'extends',
  'replaces',
  'clarifies',
  'measures',
  'documents',
  'schedules',
  'records',
  'evaluates',
];
const ADV = [
  'carefully',
  'promptly',
  'annually',
  'in writing',
  'without delay',
  'where practical',
  'as agreed',
  'in good faith',
  'each month',
  'on request',
];
const OPENERS = [
  'In addition,',
  'As noted above,',
  'Where possible,',
  'For clarity,',
  'Subject to the terms herein,',
  'During the reporting period,',
  'In most cases,',
  'Following the review,',
  'Unless otherwise stated,',
  'At the same time,',
];

/** A prose generator seeded so the same seed gives the same text */
export function prose(seed) {
  const r = rng(seed);
  const np = () =>
    `the ${r() < 0.6 ? r.pick(ADJ) + ' ' : ''}${r.pick(NOUNS)}${r() < 0.2 ? ' team' : ''}`;
  const sentence = () => {
    let s = `${np()} ${r.pick(VERBS)} ${np()}`;
    if (r() < 0.45) s += ` ${r.pick(ADV)}`;
    if (r() < 0.3) s += ` and ${r.pick(VERBS)} ${np()}`;
    if (r() < 0.25) s = `${r.pick(OPENERS)} ${s}`;
    if (r() < 0.12)
      s += ` by ${r.pick(['March', 'June', 'September', 'December'])} ${r.int(2025, 2027)}`;
    if (r() < 0.1)
      s += ` for $${r.int(1, 99)},${String(r.int(0, 999)).padStart(3, '0')}`;
    return s.charAt(0).toUpperCase() + s.slice(1) + '.';
  };
  const paragraph = (min = 3, max = 6) => {
    const n = r.int(min, max);
    return Array.from({ length: n }, sentence).join(' ');
  };
  const title = () => {
    const w = `${r.pick(ADJ)} ${r.pick(NOUNS)}`;
    return w.replace(/\b\w/g, (c) => c.toUpperCase());
  };
  return { r, sentence, paragraph, title };
}

export const esc = (s) =>
  String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

/** Luhn check digit for a number string without its last digit */
export function luhnComplete(partial) {
  let sum = 0;
  const digits = partial.split('').reverse().map(Number);
  digits.forEach((d, i) => {
    let v = d;
    if (i % 2 === 0) {
      v *= 2;
      if (v > 9) v -= 9;
    }
    sum += v;
  });
  return partial + String((10 - (sum % 10)) % 10);
}

export function luhnValid(num) {
  const s = num.replace(/\D/g, '');
  return luhnComplete(s.slice(0, -1)) === s;
}
