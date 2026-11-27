# books-scraper-google-sheets

A Node.js web scraper that collects product data (title, price, rating, stock status, links) from a paginated catalogue and saves it to **Google Sheets** and **CSV**. It retries failed requests, pauses politely between pages, and never adds the same product twice, so you can run it again or schedule it.

The demo targets [books.toscrape.com](https://books.toscrape.com), a practice site built for scraping. Pointing it at a different shop means changing the selectors in `src/parser.js`.

## Features

- Follows "next page" links automatically (set how many pages with `--pages`)
- Retries timeouts, `429` and `5xx` errors with exponential backoff; fails fast on `404`/`403`
- Polite delay between pages and a clear User-Agent
- **Google Sheets output** via a service account: creates the tab and header if missing
- **No duplicates**: rows whose URL is already in the sheet are skipped
- Always saves a CSV copy (UTF-8 with BOM)
- Safe writes: values are stored as plain data, so scraped text can never become a spreadsheet formula
- Works without Google: use `--csv-only`d
- Offline test suite (`npm test`) using saved HTML pages and a fake Sheets client

## Quick start (CSV only, no setup)

```bash
git clone https://github.com/<your-username>/books-scraper-google-sheets.git
cd books-scraper-google-sheets
npm install
node src/index.js --csv-only --pages 2
```

The file is saved to `output/books.csv`.

## Try the web page

Start the local demo server. It opens the page in your default browser automatically:

```bash
npm run web
```

By default the page is at `http://127.0.0.1:3000`. If it does not open automatically, paste that address into your browser. Select how many pages to scrape and click **Gather books** to see book covers, prices, ratings, and stock status. The web demo displays results in your browser; use `npm start -- --csv-only` when you want a CSV file or `npm start` after configuring Google Sheets. Set `PORT` to use a different local port.

## Send the data to Google Sheets

1. Open the [Google Cloud Console](https://console.cloud.google.com/), create a project, and enable the **Google Sheets API**.
2. Go to **IAM & Admin > Service Accounts**, create a service account, then **Keys > Add key > JSON**. Save the downloaded file as `credentials.json` in this folder. It is already in `.gitignore`, so never commit it.
3. Create a Google Sheet and click **Share**. Add the service account's email (it looks like `name@project.iam.gserviceaccount.com`) as an **Editor**.
4. Copy `.env.example` to `.env` and set `SPREADSHEET_ID` (the long ID in the sheet's URL).
5. Run `npm start`.

## Options

| Option | Default | Description |
| --- | --- | --- |
| `--pages <n>` | `3` | How many listing pages to scrape (1 to 50) |
| `--delay <ms>` | `500` | Pause between pages |
| `--start-url <url>` | `books.toscrape.com` | First page to scrape |
| `--out <file>` | `./output/books.csv` | CSV file location |
| `--csv-only` | off | Skip Google Sheets |

## Run it on a schedule

Because duplicates are skipped, a cron job is enough. For example, every day at 08:00:

```
0 8 * * * cd /path/to/books-scraper-google-sheets && /usr/bin/node src/index.js --pages 5
```

## Project structure

```
src/
  index.js     command-line entry point
  web.js       local web server and scrape API
  scraper.js   downloading pages (retries) and following pagination
  parser.js    HTML to data (Cheerio), no network, easy to test
  sheets.js    Google Sheets writer with duplicate detection
  csv.js       CSV export
  format.js    column layout shared by Sheets and CSV
public/
  index.html   browser interface for the local demo
test/          offline tests with saved HTML fixtures
```

## Scrape responsibly

Check a website's terms of service and `robots.txt` before scraping it, keep the delay reasonable, and don't collect personal data.

## License

MIT
