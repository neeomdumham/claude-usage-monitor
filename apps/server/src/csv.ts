export function encodeCsv(rows: unknown[][]): string {
  return rows.map((row) => row.map((value) => {
    let cell = value === null || value === undefined ? '' : typeof value === 'string' ? value : JSON.stringify(value);
    // Spreadsheets can evaluate formulas even in quoted CSV cells.
    if (typeof value === 'string' && (/^\s*[=+\-@]/.test(cell) || /^[\t\r\n]/.test(cell))) cell = `'${cell}`;
    return /[",\n\r]/.test(cell) ? `"${cell.replace(/"/g, '""')}"` : cell;
  }).join(',')).join('\n');
}
