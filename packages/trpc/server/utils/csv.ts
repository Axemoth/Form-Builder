/** Escape CSV syntax and prevent spreadsheet applications from executing cell content. */
export function csvCell(value: string): string {
  const safeValue = /^[\s\u0000-\u001f]*[=+\-@]/.test(value) ? `'${value}` : value;
  return `"${safeValue.replace(/"/g, '""')}"`;
}
