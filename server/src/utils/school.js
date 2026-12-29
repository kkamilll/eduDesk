import { z } from 'zod';

const TIME_ZONE = 'Europe/Warsaw';

export const PERIODS = [
  ['08:00', '08:45'],
  ['08:55', '09:40'],
  ['09:50', '10:35'],
  ['10:55', '11:40'],
  ['11:50', '12:35'],
  ['12:45', '13:30'],
  ['13:40', '14:25'],
  ['14:35', '15:20'],
].map(([start, end], i) => ({ period: i + 1, start, end }));

/** Current date in Poland as YYYY-MM-DD, whatever the server's time zone. */
export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });

/** 1 = Monday ... 7 = Sunday */
export const weekdayOf = (date) => new Date(`${date}T00:00:00Z`).getUTCDay() || 7;

export function addDays(date, days) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const schoolYearStart = (date) => {
  const [year, month] = date.split('-').map(Number);
  return month >= 9 ? year : year - 1;
};

/** Term id such as "2026/2027-1": term 1 is September-January, term 2 is February-August. */
export function termOf(date = today()) {
  const month = Number(date.slice(5, 7));
  const start = schoolYearStart(date);
  return `${start}/${start + 1}-${month >= 9 || month === 1 ? 1 : 2}`;
}

/** Periods that get a final grade in the school year of the given term. A term opens for grading once it starts. */
export function gradingPeriods(term = termOf()) {
  const year = term.slice(0, 9);
  return [
    { id: `${year}-1`, label: 'Semestr 1' },
    { id: `${year}-2`, label: 'Semestr 2' },
    { id: year, label: 'Końcowa' }, // open all year: a student may leave school early
  ].map((p) => ({ ...p, open: year === termOf().slice(0, 9) && p.id <= termOf() }));
}

/** First and last day of a term or of a whole school year. */
export function periodRange(period) {
  const [start, end] = period.slice(0, 9).split('/');
  return {
    from: period.endsWith('-2') ? `${end}-02-01` : `${start}-09-01`,
    to: period.endsWith('-1') ? `${end}-01-31` : `${end}-08-31`,
  };
}

export const yearStartDate = (date = today()) => `${schoolYearStart(date)}-09-01`;

// Polish school scale: "+" adds 0.5 and "-" subtracts 0.25
export const GRADE_VALUES = [1, 1.5, 1.75, 2, 2.5, 2.75, 3, 3.5, 3.75, 4, 4.5, 4.75, 5, 5.5, 5.75, 6];

export function gradeLabel(value) {
  const fraction = value % 1;
  if (fraction === 0.5) return `${Math.floor(value)}+`;
  if (fraction === 0.75) return `${Math.ceil(value)}-`;
  return String(value);
}

export function weightedAverage(grades) {
  const weight = grades.reduce((sum, g) => sum + g.weight, 0);
  if (!weight) return null;
  return Math.round((grades.reduce((sum, g) => sum + g.value * g.weight, 0) / weight) * 100) / 100;
}

export const zId = z.coerce.number().int().positive();
export const zDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Podaj datę w formacie RRRR-MM-DD.')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
  }, 'Taka data nie istnieje.');
export const zTerm = z.string().regex(/^\d{4}\/\d{4}-[12]$/, 'Nieprawidłowy semestr.');
