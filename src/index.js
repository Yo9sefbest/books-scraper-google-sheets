#!/usr/bin/env node
require('dotenv').config();
const path = require('node:path');
const { parseArgs } = require('node:util');
const { scrapeBooks } = require('./scraper');
const { appendNewRows } = require('./sheets');
const { writeCsv } = require('./csv');
const { HEADER, toRow } = require('./format');

const HELP = `Usage: node src/index.js [options]

Options:
  --pages <n>        Number of listing pages to scrape (default 3, max 50)
  --delay <ms>       Pause between pages in milliseconds (default 500)
  --start-url <url>  First page to scrape (default: START_URL or books.toscrape.com)
  --out <file>       CSV file to write (default ./output/books.csv)
  --csv-only         Skip Google Sheets and only write the CSV file
  -h, --help         Show this message`;

function readOptions() {
  const { values } = parseArgs({
    options: {
      pages: { type: 'string', default: '3' },
      delay: { type: 'string', default: '500' },
      'start-url': { type: 'string' },
      out: { type: 'string', default: './output/books.csv' },
      'csv-only': { type: 'boolean', default: false },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });

  const pages = Number(values.pages);
  const delay = Number(values.delay);
  if (!Number.isInteger(pages) || pages < 1 || pages > 50) throw new Error('--pages must be a whole number from 1 to 50');
  if (!Number.isInteger(delay) || delay < 0) throw new Error('--delay must be a number of milliseconds (0 or more)');

  return {
    help: values.help,
    pages,
    delay,
    out: values.out,
    csvOnly: values['csv-only'],
    startUrl: values['start-url'] || process.env.START_URL || 'https://books.toscrape.com/',
  };
}

async function main() {
  const options = readOptions();
  if (options.help) {
    console.log(HELP);
    return;
  }

  const books = await scrapeBooks({ startUrl: options.startUrl, maxPages: options.pages, delayMs: options.delay });
  if (books.length === 0) throw new Error('No books were found. Has the page layout changed?');
  console.log(`Scraped ${books.length} books.`);

  const scrapedAt = new Date().toISOString();
  const rows = books.map((book) => toRow(book, scrapedAt));

  writeCsv(options.out, HEADER, rows); // always keep a local copy
  console.log(`Saved CSV: ${path.resolve(options.out)}`);

  const { SPREADSHEET_ID, SHEET_NAME = 'Books', GOOGLE_SERVICE_ACCOUNT_FILE = './credentials.json' } = process.env;
  if (options.csvOnly || !SPREADSHEET_ID) {
    console.log(options.csvOnly ? 'Skipped Google Sheets (--csv-only).' : 'Skipped Google Sheets: SPREADSHEET_ID is not set.');
    return;
  }

  const { added, skipped } = await appendNewRows({
    spreadsheetId: SPREADSHEET_ID,
    sheetName: SHEET_NAME,
    keyFile: GOOGLE_SERVICE_ACCOUNT_FILE,
    header: HEADER,
    rows,
  });
  console.log(`Google Sheets updated: ${added} new rows added, ${skipped} duplicates skipped.`);
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
