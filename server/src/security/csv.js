/**
 * Safe CSV cell serializer with CSV Formula Injection (DDE) protection.
 * Prefixes cells starting with =, +, -, @, tab, or CR with a single quote
 * so spreadsheet apps (Excel, LibreOffice Calc) cannot execute formulas.
 */
export function escapeCsvCell(value) {
  let str = value == null ? '' : String(value);
  if (/^[=+\-@\t\r]/.test(str)) {
    str = `'${str}`;
  }
  if (/[",;\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildSafeCsv(headers, rows, delimiter = ',') {
  const lines = [headers.map(escapeCsvCell).join(delimiter)];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(delimiter));
  }
  // UTF-8 BOM for proper Polish diacritics in Excel
  return `\uFEFF${lines.join('\r\n')}`;
}
