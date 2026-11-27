const { parseListing } = require('./parser');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Downloads a page. Retries network errors, timeouts, 429 and 5xx with exponential backoff;
// other HTTP errors (404, 403...) fail immediately because retrying won't help.
async function fetchHtml(url, { retries = 3, timeoutMs = 15000 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'books-scraper-demo/1.0 (portfolio project)' },
        signal: AbortSignal.timeout(timeoutMs),
      });
      if (!response.ok) {
        const error = new Error(`HTTP ${response.status} for ${url}`);
        error.retryable = response.status === 429 || response.status >= 500;
        throw error;
      }
      return await response.text();
    } catch (error) {
      const retryable = error.retryable ?? true; // network errors and timeouts have no flag
      if (!retryable || attempt > retries) throw error;
      const wait = 500 * 2 ** (attempt - 1);
      console.warn(`  Attempt ${attempt} failed (${error.message}). Retrying in ${wait} ms…`);
      await sleep(wait);
    }
  }
}

// Follows "next page" links until there are none or maxPages is reached.
// `fetcher` can be replaced in tests so no real network is needed.
async function scrapeBooks({ startUrl, maxPages = 3, delayMs = 500, log = console.log, fetcher = fetchHtml }) {
  const books = [];
  let url = startUrl;
  let page = 0;

  while (url && page < maxPages) {
    page += 1;
    log(`Page ${page}: ${url}`);
    const html = await fetcher(url);
    const { books: found, nextUrl } = parseListing(html, url);
    log(`  found ${found.length} books`);
    books.push(...found);
    url = nextUrl;
    if (url && page < maxPages) await sleep(delayMs); // be polite to the server
  }
  return books;
}

module.exports = { fetchHtml, scrapeBooks };
