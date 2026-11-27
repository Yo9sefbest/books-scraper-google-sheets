const { google } = require('googleapis');
const { URL_COLUMN_INDEX, URL_COLUMN_LETTER } = require('./format');

const SCOPES = ['https://www.googleapis.com/auth/spreadsheets'];

function createClient(keyFile) {
  const auth = new google.auth.GoogleAuth({ keyFile, scopes: SCOPES });
  return google.sheets({ version: 'v4', auth });
}

// Quote the tab name for A1 notation; a single quote inside the name is doubled.
const quoteTab = (name) => `'${name.replace(/'/g, "''")}'`;

async function ensureTab(client, spreadsheetId, title) {
  const { data } = await client.spreadsheets.get({ spreadsheetId, fields: 'sheets.properties.title' });
  if (data.sheets.some((sheet) => sheet.properties.title === title)) return;
  await client.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: { requests: [{ addSheet: { properties: { title } } }] },
  });
}

// Adds only the rows whose URL isn't already in the sheet, so running the scraper
// again (or on a schedule) never creates duplicates. Returns how many were added/skipped.
async function appendNewRows({ spreadsheetId, sheetName, header, rows, client, keyFile }) {
  const sheets = client ?? createClient(keyFile);
  await ensureTab(sheets, spreadsheetId, sheetName);
  const tab = quoteTab(sheetName);

  const { data } = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: `${tab}!${URL_COLUMN_LETTER}:${URL_COLUMN_LETTER}`,
  });
  const existing = data.values ?? [];

  if (existing.length === 0) {
    await sheets.spreadsheets.values.update({
      spreadsheetId,
      range: `${tab}!A1`,
      valueInputOption: 'RAW',
      requestBody: { values: [header] },
    });
  }

  const known = new Set(existing.slice(1).map((cell) => cell[0]));
  const fresh = rows.filter((row) => {
    const url = row[URL_COLUMN_INDEX];
    if (!url || known.has(url)) return false;
    // Also deduplicate within this scrape batch, not only against prior sheet rows.
    known.add(url);
    return true;
  });

  if (fresh.length > 0) {
    await sheets.spreadsheets.values.append({
      spreadsheetId,
      range: `${tab}!A1`,
      // RAW stores text as text. USER_ENTERED could turn scraped text like "=SUM(...)" into a formula.
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: fresh },
    });
  }
  return { added: fresh.length, skipped: rows.length - fresh.length };
}

module.exports = { appendNewRows, createClient };
