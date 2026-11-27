const fs = require('node:fs');
const path = require('node:path');

function escapeCell(value) {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function toCsv(header, rows) {
  return `${[header, ...rows].map((row) => row.map(escapeCell).join(',')).join('\n')}\n`;
}

function writeCsv(file, header, rows) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  // The BOM makes Excel open the file as UTF-8 (needed for £ and Arabic text).
  fs.writeFileSync(file, `\uFEFF${toCsv(header, rows)}`, 'utf8');
}

module.exports = { toCsv, writeCsv };
