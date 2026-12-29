export const WEEKDAYS = ['Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek'];
export const GRADE_CATEGORIES = ['Sprawdzian', 'Kartkówka', 'Odpowiedź ustna', 'Praca domowa', 'Aktywność', 'Projekt'];
export const GRADE_VALUES = [6, 5.75, 5.5, 5, 4.75, 4.5, 4, 3.75, 3.5, 3, 2.75, 2.5, 2, 1.75, 1.5, 1];
export const FINAL_GRADES = [
  [6, 'celujący'],
  [5, 'bardzo dobry'],
  [4, 'dobry'],
  [3, 'dostateczny'],
  [2, 'dopuszczający'],
  [1, 'niedostateczny'],
];
export const CONDUCT_GRADES = [
  [6, 'wzorowe'],
  [5, 'bardzo dobre'],
  [4, 'dobre'],
  [3, 'poprawne'],
  [2, 'nieodpowiednie'],
  [1, 'naganne'],
];
export const conductLabel = (value) => CONDUCT_GRADES.find(([v]) => v === value)?.[1] ?? '–';
export const ROLES = { admin: 'Administrator', teacher: 'Nauczyciel', student: 'Uczeń', parent: 'Rodzic' };
export const STATUSES = {
  present: { label: 'Obecny', short: 'Ob', tone: 'green' },
  absent: { label: 'Nieobecny', short: 'Nb', tone: 'red' },
  late: { label: 'Spóźniony', short: 'Sp', tone: 'amber' },
  excused: { label: 'Usprawiedliwiony', short: 'Us', tone: 'blue' },
};
export const EVENT_TYPES = {
  test: { label: 'Sprawdzian', tone: 'red' },
  quiz: { label: 'Kartkówka', tone: 'amber' },
  homework: { label: 'Zadanie domowe', tone: 'blue' },
  other: { label: 'Inne', tone: 'slate' },
};

export function gradeLabel(value) {
  const fraction = value % 1;
  if (fraction === 0.5) return `${Math.floor(value)}+`;
  if (fraction === 0.75) return `${Math.ceil(value)}-`;
  return String(value);
}

export const formatAverage = (value) => (value == null ? '–' : value.toFixed(2).replace('.', ','));

/** "2026-12-29" is a calendar day, so it is formatted without a time zone shift. */
export const formatDay = (day, options = { weekday: 'short', day: 'numeric', month: 'long' }) =>
  new Date(`${day}T00:00:00Z`).toLocaleDateString('pl-PL', { ...options, timeZone: 'UTC' });

/** Database timestamps are UTC, "YYYY-MM-DD HH:MM:SS". */
export const formatDateTime = (value) =>
  value ? new Date(`${value.replace(' ', 'T')}Z`).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' }) : '–';

/** 1 = Monday ... 7 = Sunday */
export const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay() || 7;

/** Both terms of the school year that contains the given term. */
export const termsOfYear = (term) => [1, 2].map((n) => ({ id: `${term.slice(0, 9)}-${n}`, label: `Semestr ${n}` }));

export const plural = (n, one, few, many) => {
  if (n === 1) return `${n} ${one}`;
  return n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? `${n} ${few}` : `${n} ${many}`;
};
