// One place that defines the spreadsheet / CSV layout.
const HEADER = ['Title', 'Price', 'Currency', 'Rating', 'In stock', 'URL', 'Image', 'Scraped at'];
const URL_COLUMN_INDEX = HEADER.indexOf('URL'); // used to detect duplicates
const URL_COLUMN_LETTER = String.fromCharCode(65 + URL_COLUMN_INDEX); // 'F'

function toRow(book, scrapedAt = new Date().toISOString()) {
  return [
    book.title,
    book.price, // kept as a number so Sheets can sort and sum it
    book.currency,
    book.rating,
    book.inStock ? 'Yes' : 'No',
    book.url,
    book.image,
    scrapedAt,
  ];
}

module.exports = { HEADER, URL_COLUMN_INDEX, URL_COLUMN_LETTER, toRow };
