const cheerio = require('cheerio');

const RATINGS = { One: 1, Two: 2, Three: 3, Four: 4, Five: 5 };
const CURRENCIES = { '£': 'GBP', $: 'USD', '€': 'EUR' };

function parsePrice(text) {
  const amount = text.match(/\d+(?:\.\d+)?/);
  const symbol = Object.keys(CURRENCIES).find((s) => text.includes(s));
  return {
    price: amount ? Number(amount[0]) : null,
    currency: symbol ? CURRENCIES[symbol] : '',
  };
}

const absolute = (href, base) => (href ? new URL(href, base).href : '');

// Turns one listing page into plain objects and the link to the next page (or null).
function parseListing(html, pageUrl) {
  const $ = cheerio.load(html);

  const books = $('article.product_pod')
    .map((_, element) => {
      const card = $(element);
      const link = card.find('h3 a');
      const ratingWord = (card.find('p.star-rating').attr('class') || '')
        .split(/\s+/)
        .find((word) => word in RATINGS);

      return {
        title: link.attr('title') || link.text().trim(),
        ...parsePrice(card.find('.price_color').text()),
        rating: ratingWord ? RATINGS[ratingWord] : null,
        inStock: /in stock/i.test(card.find('.availability').text()),
        url: absolute(link.attr('href'), pageUrl),
        image: absolute(card.find('img').attr('src'), pageUrl),
      };
    })
    .get();

  return { books, nextUrl: absolute($('li.next a').attr('href'), pageUrl) || null };
}

module.exports = { parseListing, parsePrice };
