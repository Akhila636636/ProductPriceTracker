// content.js
// Content script to extract product information from Amazon India product pages.
// Relies on globals loaded via manifest: selectors.js and extractPrice.js

function extractTitle() {
  const titleEl = document.querySelector(SELECTORS.amazon.title);
  if (titleEl) {
    return titleEl.textContent.trim();
  }
  
  // Fallback: Open Graph title
  const ogTitle = document.querySelector('meta[property="og:title"]');
  if (ogTitle) {
    return ogTitle.content.trim();
  }
  
  return document.title.replace(': Amazon.in', '').trim();
}

function extractImageUrl() {
  // Check image selectors in order from selectors.js configuration
  const images = SELECTORS.amazon.image;
  for (const selector of images) {
    const img = document.querySelector(selector);
    if (img) {
      const dynamicImageStr = img.getAttribute('data-a-dynamic-image');
      if (dynamicImageStr) {
        try {
          const urls = Object.keys(JSON.parse(dynamicImageStr));
          if (urls.length > 0) return urls[urls.length - 1]; // Return largest size
        } catch (e) {
          // Fallback to simple src
        }
      }
      if (img.src) return img.src;
    }
  }

  // Meta tag og:image fallback
  const ogImg = document.querySelector('meta[property="og:image"]');
  if (ogImg) return ogImg.content;

  return null;
}

function extractCleanUrl() {
  // Use canonical URL selector from selectors.js
  const canonicalEl = document.querySelector(SELECTORS.amazon.canonical);
  if (canonicalEl && canonicalEl.href) {
    return canonicalEl.href;
  }
  
  // Manual cleaning of Amazon URL structure
  const href = window.location.href;
  const match = href.match(/^(https?:\/\/(?:www\.)?amazon\.in.*?\/dp\/[A-Z0-9]{10})/i) ||
                href.match(/^(https?:\/\/(?:www\.)?amazon\.in.*?\/gp\/product\/[A-Z0-9]{10})/i);
  if (match) {
    return match[1];
  }
  
  return href;
}

function getProductDetails() {
  const name = extractTitle();
  const price = extractPriceFromDom(); // Defined globally in extractPrice.js utility
  const url = extractCleanUrl();
  const imageUrl = extractImageUrl();
  
  return {
    name,
    price,
    url,
    imageUrl,
    marketplace: "Amazon India",
    timestamp: Date.now()
  };
}

// Listen for messages from the popup extension UI
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "GET_PRODUCT_DETAILS") {
    try {
      const details = getProductDetails();
      sendResponse({ success: true, data: details });
    } catch (error) {
      sendResponse({ success: false, error: error.message });
    }
  }
  return true; // Keep connection open for async response
});
