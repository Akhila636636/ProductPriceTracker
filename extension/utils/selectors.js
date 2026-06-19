// selectors.js
// CSS Selectors for Price Scraper on Amazon India

const SELECTORS = {
  amazon: {
    title: '#productTitle',
    price: [
      '#corePriceDisplay_desktop_feature_div .a-price-whole',
      '#corePrice_feature_div .a-price-whole',
      '.a-price-whole',
      '#priceblock_ourprice',
      '#priceblock_dealprice',
      '#priceblock_saleprice',
      '.a-color-price'
    ],
    image: [
      '#landingImage',
      '#imgBlkFront',
      '#main-image'
    ],
    canonical: 'link[rel="canonical"]'
  }
};
