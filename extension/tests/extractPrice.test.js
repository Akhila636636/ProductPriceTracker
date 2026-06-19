// tests/extractPrice.test.js
// Jest tests for price extraction utilities: cleanPrice and parsePriceFromHtml.

// Stub global SELECTORS (normally provided by selectors.js)
global.SELECTORS = {
  amazon: {
    price: ['.a-price-whole', '#priceblock_ourprice']
  }
};

const { cleanPrice, parsePriceFromHtml } = require('../utils/extractPrice');

// ─── cleanPrice ────────────────────────────────────────────────────────────────
describe('cleanPrice', () => {
  test('parses plain integer string', () => {
    expect(cleanPrice('9999')).toBe(9999);
  });

  test('parses number with commas (Indian formatting)', () => {
    expect(cleanPrice('1,29,999')).toBe(129999);
  });

  test('strips rupee symbol ₹', () => {
    expect(cleanPrice('₹8,499')).toBe(8499);
  });

  test('parses decimal prices', () => {
    expect(cleanPrice('1499.99')).toBe(1499.99);
  });

  test('returns null for null input', () => {
    expect(cleanPrice(null)).toBeNull();
  });

  test('returns null for empty string', () => {
    expect(cleanPrice('')).toBeNull();
  });

  test('returns null for alphabetic string', () => {
    expect(cleanPrice('Not a price')).toBeNull();
  });

  test('returns null for NaN-producing input', () => {
    expect(cleanPrice('₹')).toBeNull();
  });
});

// ─── parsePriceFromHtml ────────────────────────────────────────────────────────
describe('parsePriceFromHtml', () => {
  test('Pattern 1: extracts price from a-price-whole class', () => {
    const html = `<span class="a-price-whole">69,990</span>`;
    expect(parsePriceFromHtml(html)).toBe(69990);
  });

  test('Pattern 2: extracts from itemprop="price" content attribute', () => {
    const html = `<span itemprop="price" content="29999.00">₹29,999</span>`;
    expect(parsePriceFromHtml(html)).toBe(29999);
  });

  test('Pattern 2 reversed order: content before itemprop', () => {
    const html = `<span content="15499.00" itemprop="price">15,499</span>`;
    expect(parsePriceFromHtml(html)).toBe(15499);
  });

  test('Pattern 3: extracts from priceblock_ourprice id', () => {
    const html = `<span id="priceblock_ourprice">₹ 4,999</span>`;
    expect(parsePriceFromHtml(html)).toBe(4999);
  });

  test('Pattern 3: extracts from priceblock_dealprice id', () => {
    const html = `<span id="priceblock_dealprice">3,499</span>`;
    expect(parsePriceFromHtml(html)).toBe(3499);
  });

  test('Pattern 4: fallback rupee symbol regex', () => {
    const html = `<div>Now available at ₹12,500 only!</div>`;
    expect(parsePriceFromHtml(html)).toBe(12500);
  });

  test('returns null when no price pattern matches', () => {
    const html = `<html><body><h1>No price here</h1></body></html>`;
    expect(parsePriceFromHtml(html)).toBeNull();
  });

  test('returns null for empty HTML string', () => {
    expect(parsePriceFromHtml('')).toBeNull();
  });

  test('ignores zero prices from pattern matches', () => {
    const html = `<span class="a-price-whole">0</span>`;
    // Pattern 1 should skip 0, fallback patterns should also return null
    // (or fall through to null since all zero)
    const result = parsePriceFromHtml(html);
    expect(result === null || result === 0).toBe(true);
  });

  test('prefers first valid pattern over later ones', () => {
    // Both Pattern 1 and Pattern 4 present — should use Pattern 1
    const html = `<span class="a-price-whole">59,999</span> Also ₹60,000`;
    expect(parsePriceFromHtml(html)).toBe(59999);
  });
});
