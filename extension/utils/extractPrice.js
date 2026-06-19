// extractPrice.js
// Price string cleaning, DOM scraping, and HTML regex parsing utilities.

// Clean price strings, stripping currency symbols and commas
function cleanPrice(priceStr) {
  if (!priceStr) return null;
  const cleaned = priceStr.replace(/[^\d.]/g, '');
  const parsed = parseFloat(cleaned);
  return isNaN(parsed) ? null : parsed;
}

// Regex-based price parser for raw HTML (used in service worker fetches)
function parsePriceFromHtml(html) {
  // Pattern 1: a-price-whole (Used on modern Amazon desktop pages)
  let match = html.match(/class="[^"]*a-price-whole[^"]*"[^>]*>([^<]+)/);
  if (match) {
    const priceVal = cleanPrice(match[1]);
    if (priceVal && priceVal > 0) return priceVal;
  }
  
  // Pattern 2: itemprop="price" content="XXX" (Schema metadata markup)
  match = html.match(/itemprop="price"\s+content="([^"]+)"/) || html.match(/content="([^"]+)"\s+itemprop="price"/);
  if (match) {
    const priceVal = cleanPrice(match[1]);
    if (priceVal && priceVal > 0) return priceVal;
  }

  // Pattern 3: Legacy priceblock selectors (ourprice or dealprice)
  match = html.match(/id="priceblock_(?:ourprice|dealprice)"[^>]*>([^<]+)/);
  if (match) {
    const priceVal = cleanPrice(match[1]);
    if (priceVal && priceVal > 0) return priceVal;
  }

  // Pattern 4: Fallback standard currency shape
  match = html.match(/₹\s?([0-9,]+(?:\.[0-9]+)?)/);
  if (match) {
    const priceVal = cleanPrice(match[1]);
    if (priceVal && priceVal > 0) return priceVal;
  }

  return null;
}

// DOM-based price scraper (used inside content script context)
function extractPriceFromDom() {
  const selectors = SELECTORS.amazon.price;
  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (el) {
      const priceVal = cleanPrice(el.textContent.trim());
      if (priceVal !== null && priceVal > 0) {
        return priceVal;
      }
    }
  }

  // Fallback: itemprop
  const priceRangeEl = document.querySelector('[itemprop="price"]');
  if (priceRangeEl) {
    const priceVal = cleanPrice(priceRangeEl.getAttribute('content') || priceRangeEl.textContent);
    if (priceVal !== null) return priceVal;
  }

  return null;
}

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    cleanPrice,
    parsePriceFromHtml,
    extractPriceFromDom
  };
}
