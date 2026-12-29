import { HttpError } from './http.js';

const MAX_ROWS = 500;

/** Splits CSV into records with the line each one starts on. Supports quoted fields. */
function parseCsv(text, delimiter) {
  const records = [];
  let fields = [];
  let field = '';
  let quoted = false;
  let line = 1;
  let startLine = 1;
  const endRecord = () => {
    fields.push(field.trim());
    if (fields.some(Boolean)) records.push({ line: startLine, fields });
    fields = [];
    field = '';
  };

  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\n') line++;
    if (quoted) {
      if (char !== '"') field += char;
      else if (text[i + 1] === '"') field += text[++i];
      else quoted = false;
    } else if (char === '"' && !field.trim()) {
      quoted = true;
      field = '';
    } else if (char === delimiter) {
      fields.push(field.trim());
      field = '';
    } else if (char === '\n') {
      endRecord();
      startLine = line;
    } else field += char;
  }
  if (quoted) throw new HttpError(400, `Niezamknięty cudzysłów w wierszu ${startLine}.`);
  endRecord();
  return records;
}

/** "E-mail" -> "email", "Imię i nazwisko" -> "imieinazwisko" */
const normalize = (header) =>
  header.toLowerCase().replace(/ł/g, 'l').normalize('NFD').replace(/[^a-z]/g, '');

const COLUMNS = {
  firstName: ['imie'],
  lastName: ['nazwisko'],
  fullName: ['imieinazwisko', 'uczen'],
  email: ['email', 'adresemail', 'mail'],
  className: ['klasa'],
};

/** Reads { line, fullName, email, className } from CSV with a header row; values are not validated here. */
export function readStudentRows(csv) {
  const text = csv.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const firstLine = text.trimStart().split('\n', 1)[0];
  const delimiter = [';', '\t', ','].find((d) => firstLine.includes(d)) ?? ';';
  const [header, ...records] = parseCsv(text, delimiter);

  const names = header?.fields.map(normalize) ?? [];
  const index = Object.fromEntries(Object.entries(COLUMNS).map(([key, aliases]) => [key, names.findIndex((n) => aliases.includes(n))]));
  const missing = [
    index.fullName < 0 && (index.firstName < 0 || index.lastName < 0) && 'Imię i Nazwisko',
    index.email < 0 && 'E-mail',
    index.className < 0 && 'Klasa',
  ].filter(Boolean);
  if (missing.length) throw new HttpError(400, `Brak kolumn w pierwszym wierszu: ${missing.join(', ')}.`);
  if (records.length === 0) throw new HttpError(400, 'W pliku nie ma uczniów.');
  if (records.length > MAX_ROWS) throw new HttpError(400, `Plik ma ${records.length} wierszy, a limit to ${MAX_ROWS}. Podziel go na części.`);

  return records.map(({ line, fields }) => {
    const get = (key) => fields[index[key]] ?? '';
    const fullName = index.fullName >= 0 ? get('fullName') : [get('firstName'), get('lastName')].every(Boolean) ? `${get('firstName')} ${get('lastName')}` : '';
    return { line, fullName: fullName.replace(/\s+/g, ' '), email: get('email'), className: get('className') };
  });
}
