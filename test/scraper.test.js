const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseListing, parsePrice } = require('../src/parser');
const { scrapeBooks } = require('../src/scraper');
const { toCsv, writeCsv } = require('../src/csv');
const { appendNewRows } = require('../src/sheets');
const { createServer } = require('../src/web');
const { HEADER, URL_COLUMN_INDEX, toRow } = require('../src/format');

const read = (name) => fs.readFileSync(path.join(__dirname, 'fixtures', name), 'utf8');
const PAGE1_URL = 'https://books.toscrape.com/';
const PAGE2_URL = 'https://books.toscrape.com/catalogue/page-2.html';

test('parsePrice reads the amount and currency', () => {
  assert.deepEqual(parsePrice('£51.77'), { price: 51.77, currency: 'GBP' });
  assert.deepEqual(parsePrice('Â£12.00'), { price: 12, currency: 'GBP' }); // stray "Â" from bad decoding is ignored
  assert.deepEqual(parsePrice('$9'), { price: 9, currency: 'USD' });
  assert.deepEqual(parsePrice('n/a'), { price: null, currency: '' });
});

test('parseListing extracts every field and resolves relative URLs', () => {
  const { books, nextUrl } = parseListing(read('page1.html'), PAGE1_URL);
  assert.equal(books.length, 2);
  assert.deepEqual(books[0], {
    title: 'A Light in the Attic',
    price: 51.77,
    currency: 'GBP',
    rating: 3,
    inStock: true,
    url: 'https://books.toscrape.com/catalogue/a-light-in-the-attic_1000/index.html',
    image: 'https://books.toscrape.com/media/cache/2c/da/2cdad67c44b002e7ead0cc35693c0e8b.jpg',
  });
  assert.equal(books[1].title, 'Sapiens: A Brief History, "Revised"');
  assert.equal(books[1].rating, 1);
  assert.equal(books[1].inStock, false);
  assert.equal(nextUrl, PAGE2_URL);
});

test('parseListing resolves links relative to the current page and finds the last page', () => {
  const { books, nextUrl } = parseListing(read('page2.html'), PAGE2_URL);
  assert.equal(books[0].url, 'https://books.toscrape.com/catalogue/the-boys-in-the-boat_992/index.html');
  assert.equal(books[0].image, 'https://books.toscrape.com/media/cache/c6/a2/c6a2f5b0e4e3a1d3c4b5d6e7f8a9b0c1.jpg');
  assert.equal(nextUrl, null);
});

test('scrapeBooks follows pagination and stops on the last page', async () => {
  const pages = { [PAGE1_URL]: read('page1.html'), [PAGE2_URL]: read('page2.html') };
  const visited = [];
  const books = await scrapeBooks({
    startUrl: PAGE1_URL,
    maxPages: 10,
    delayMs: 0,
    log: () => {},
    fetcher: async (url) => {
      visited.push(url);
      return pages[url];
    },
  });
  assert.deepEqual(visited, [PAGE1_URL, PAGE2_URL]);
  assert.equal(books.length, 3);
});

test('scrapeBooks respects maxPages', async () => {
  const visited = [];
  await scrapeBooks({
    startUrl: PAGE1_URL,
    maxPages: 1,
    delayMs: 0,
    log: () => {},
    fetcher: async (url) => {
      visited.push(url);
      return read('page1.html');
    },
  });
  assert.deepEqual(visited, [PAGE1_URL]);
});

test('toCsv escapes commas, quotes and new lines', () => {
  const csv = toCsv(['a', 'b'], [['plain', 'has,comma'], ['say "hi"', 'two\nlines']]);
  assert.equal(csv, 'a,b\nplain,"has,comma"\n"say ""hi""","two\nlines"\n');
});

test('writeCsv creates folders and writes a UTF-8 BOM', () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'scraper-')), 'nested', 'out.csv');
  writeCsv(file, ['t'], [['£5']]);
  const content = fs.readFileSync(file, 'utf8');
  assert.ok(content.startsWith('\uFEFFt\n'));
  assert.ok(content.includes('£5'));
});

// A fake Google Sheets client that records calls and returns a chosen set of existing URLs.
function fakeSheets({ existingColumn = [], tabs = ['Books'] } = {}) {
  const calls = { batchUpdate: [], update: [], append: [] };
  const client = {
    spreadsheets: {
      get: async () => ({ data: { sheets: tabs.map((title) => ({ properties: { title } })) } }),
      batchUpdate: async (request) => calls.batchUpdate.push(request),
      values: {
        get: async () => ({ data: { values: existingColumn } }),
        update: async (request) => calls.update.push(request),
        append: async (request) => calls.append.push(request),
      },
    },
  };
  return { client, calls };
}

const sampleRows = () => {
  const { books } = parseListing(read('page1.html'), PAGE1_URL);
  return books.map((book) => toRow(book, '2026-01-01T00:00:00.000Z'));
};

test('web page serves and scrape API returns books for the selected page count', async (t) => {
  let requestedPages;
  const server = createServer({ scraper: async (options) => {
    requestedPages = options.maxPages;
    return [{ title: 'A test book' }];
  } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const base = `http://127.0.0.1:${server.address().port}`;

  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Good books/);

  const response = await fetch(`${base}/api/scrape`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pages: 3 }),
  });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { books: [{ title: 'A test book' }] });
  assert.equal(requestedPages, 3);
});

test('web scrape API rejects page counts outside its allowed range', async (t) => {
  const server = createServer({ scraper: async () => { throw new Error('should not scrape'); } });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve())));
  const response = await fetch(`http://127.0.0.1:${server.address().port}/api/scrape`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ pages: 11 }),
  });
  assert.equal(response.status, 400);
  assert.deepEqual(await response.json(), { error: 'Choose between 1 and 10 pages.' });
});

test('appendNewRows creates the tab and header on a brand-new sheet', async () => {
  const { client, calls } = fakeSheets({ tabs: [], existingColumn: [] });
  const rows = sampleRows();
  const result = await appendNewRows({ spreadsheetId: 'S1', sheetName: 'Books', header: HEADER, rows, client });

  assert.deepEqual(result, { added: 2, skipped: 0 });
  assert.equal(calls.batchUpdate[0].requestBody.requests[0].addSheet.properties.title, 'Books');
  assert.deepEqual(calls.update[0].requestBody.values, [HEADER]);
  assert.equal(calls.append[0].requestBody.values.length, 2);
  assert.equal(calls.append[0].valueInputOption, 'RAW');
});

test('appendNewRows skips URLs that are already in the sheet', async () => {
  const rows = sampleRows();
  const alreadyThere = [['URL'], [rows[0][URL_COLUMN_INDEX]]];
  const { client, calls } = fakeSheets({ existingColumn: alreadyThere });

  const result = await appendNewRows({ spreadsheetId: 'S1', sheetName: 'Books', header: HEADER, rows, client });
  assert.deepEqual(result, { added: 1, skipped: 1 });
  assert.equal(calls.update.length, 0); // header already exists
  assert.equal(calls.append[0].requestBody.values[0][URL_COLUMN_INDEX], rows[1][URL_COLUMN_INDEX]);
});

test('appendNewRows does not append anything when everything is a duplicate', async () => {
  const rows = sampleRows();
  const existing = [['URL'], ...rows.map((row) => [row[URL_COLUMN_INDEX]])];
  const { client, calls } = fakeSheets({ existingColumn: existing });

  const result = await appendNewRows({ spreadsheetId: 'S1', sheetName: "Bob's Books", header: HEADER, rows, client });
  assert.deepEqual(result, { added: 0, skipped: 2 });
  assert.equal(calls.append.length, 0);
});

test('appendNewRows deduplicates repeated URLs in the same scrape batch', async () => {
  const rows = sampleRows();
  const { client, calls } = fakeSheets({ existingColumn: [['URL']] });

  const result = await appendNewRows({
    spreadsheetId: 'S1', sheetName: 'Books', header: HEADER,
    rows: [rows[0], rows[0], rows[1]], client,
  });
  assert.deepEqual(result, { added: 2, skipped: 1 });
  assert.equal(calls.append[0].requestBody.values.length, 2);
});

test('sheet names with apostrophes are quoted correctly in A1 ranges', async () => {
  const { client, calls } = fakeSheets({ existingColumn: [], tabs: ["Bob's Books"] });
  await appendNewRows({ spreadsheetId: 'S1', sheetName: "Bob's Books", header: HEADER, rows: sampleRows(), client });
  assert.equal(calls.append[0].range, "'Bob''s Books'!A1");
});
