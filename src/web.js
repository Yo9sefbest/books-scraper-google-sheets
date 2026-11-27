#!/usr/bin/env node
require('dotenv').config();
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { scrapeBooks } = require('./scraper');

const page = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'));

function createServer({ scraper = scrapeBooks } = {}) {
  return http.createServer(async (request, response) => {
    if (request.method === 'GET' && request.url === '/') {
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'X-Content-Type-Options': 'nosniff' });
      response.end(page);
      return;
    }

    if (request.method === 'POST' && request.url === '/api/scrape') {
      let body = '';
      try {
        for await (const chunk of request) {
          body += chunk;
          if (body.length > 4096) throw new Error('Request is too large.');
        }
        const { pages = 2 } = JSON.parse(body || '{}');
        if (!Number.isInteger(pages) || pages < 1 || pages > 10) {
          response.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
          response.end(JSON.stringify({ error: 'Choose between 1 and 10 pages.' }));
          return;
        }
        const books = await scraper({
          startUrl: process.env.START_URL || 'https://books.toscrape.com/',
          maxPages: pages,
          delayMs: 500,
          log: () => {},
        });
        response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(JSON.stringify({ books }));
      } catch (error) {
        response.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        response.end(JSON.stringify({ error: error.message || 'The scrape could not be completed.' }));
      }
      return;
    }

    response.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end('Not found');
  });
}

function openBrowser(url) {
  const command = process.platform === 'win32' ? 'rundll32.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['url.dll,FileProtocolHandler', url] : [url];
  const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', (error) => console.warn(`Could not open a browser automatically: ${error.message}`));
  child.unref();
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    console.error('PORT must be a whole number from 1 to 65535.');
    process.exitCode = 1;
  } else {
    const server = createServer();
    server.listen(port, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${port}`;
      console.log(`Books Scraper is ready at ${url}`);
      openBrowser(url);
      console.log('Press Ctrl+C to stop.');
    });
  }
}

module.exports = { createServer };
