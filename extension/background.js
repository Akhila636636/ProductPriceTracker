// background.js
// Background service worker for the Amazon India Price Tracker.

// Load central utilities (loaded relative to the background service worker root)
importScripts('utils/selectors.js', 'utils/extractPrice.js');

const ALARM_NAME = "price_check_alarm";
const CHECK_INTERVAL_MINUTES = 240; // 4 hours

// Setup alarms on extension installation or startup
chrome.runtime.onInstalled.addListener(() => {
  setupAlarm();
  console.log("Price Tracker Extension installed. Alarm set up successfully.");
});

chrome.runtime.onStartup.addListener(() => {
  setupAlarm();
  console.log("Price Tracker Extension startup. Alarm set up successfully.");
});

function setupAlarm() {
  chrome.alarms.get(ALARM_NAME, (alarm) => {
    if (!alarm) {
      chrome.alarms.create(ALARM_NAME, {
        periodInMinutes: CHECK_INTERVAL_MINUTES
      });
      console.log(`Alarm "${ALARM_NAME}" created to run every ${CHECK_INTERVAL_MINUTES} minutes.`);
    }
  });
}

// Listen for the alarm to trigger
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM_NAME) {
    console.log("Checking price trackers via alarm trigger...");
    checkAllPrices();
  }
});

// Core function: iterate and re-verify tracked items
async function checkAllPrices() {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get({ trackedProducts: [] }, async (result) => {
      const products = result.trackedProducts;
      if (products.length === 0) {
        resolve({ checked: 0, updated: 0 });
        return;
      }

      let updatedProducts = [...products];
      let changesMade = false;
      let updatedCount = 0;

      for (let i = 0; i < products.length; i++) {
        const product = products[i];
        try {
          // Send request with headers matching a real browser to avoid blocks
          const response = await fetch(product.url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
              'Accept-Language': 'en-US,en;q=0.9',
              'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8'
            }
          });
          
          if (!response.ok) throw new Error(`HTTP status ${response.status}`);
          
          const html = await response.text();
          const newPrice = parsePriceFromHtml(html); // Imported from extractPrice.js

          if (newPrice !== null && newPrice > 0) {
            const oldPrice = product.currentPrice;
            
            // Log details
            console.log(`Product "${product.name.substring(0, 25)}..." Checked: Old: ₹${oldPrice} | New: ₹${newPrice}`);

            // Update price history array for charting
            const history = product.priceHistory || [];
            const dateStr = new Date().toLocaleDateString('en-IN', {
              day: 'numeric',
              month: 'short'
            });
            const lastRecord = history[history.length - 1];
            if (!lastRecord || lastRecord.price !== newPrice) {
              history.push({ date: dateStr, price: newPrice });
              // Limit history size to prevent bloating storage
              if (history.length > 20) history.shift();
              updatedProducts[i].priceHistory = history;
            }

            // Store update
            updatedProducts[i].currentPrice = newPrice;
            updatedProducts[i].lastChecked = Date.now();
            changesMade = true;

            // Trigger price-drop notification if price has decreased
            if (newPrice < oldPrice) {
              updatedCount++;
              triggerPriceDropNotification(product, oldPrice, newPrice);
            }

            // Trigger target price notification if target is set and has been reached
            const targetPrice = product.targetPrice;
            if (targetPrice !== null && targetPrice !== undefined && newPrice <= targetPrice) {
              // Only fire once — check if we already notified (flag on previous cycle)
              if (!product.targetReachedNotified || oldPrice > targetPrice) {
                triggerTargetReachedNotification(product, newPrice, targetPrice);
                updatedProducts[i].targetReachedNotified = true;
                changesMade = true;
              }
            } else if (newPrice > (targetPrice || Infinity)) {
              // Price went back up above target; reset flag so it can notify again
              updatedProducts[i].targetReachedNotified = false;
            }

          } else {
            console.warn(`Price extraction returned null/invalid for: ${product.name.substring(0, 25)}`);
          }
        } catch (error) {
          console.error(`Error checking price for product id ${product.id}:`, error);
        }
      }

      if (changesMade) {
        chrome.storage.local.set({ trackedProducts: updatedProducts }, () => {
          resolve({ checked: products.length, updated: updatedCount });
        });
      } else {
        resolve({ checked: products.length, updated: 0 });
      }
    });
  });
}

// Notification: General price drop
function triggerPriceDropNotification(product, oldPrice, newPrice) {
  const priceDiff = oldPrice - newPrice;
  const percentDrop = Math.round((priceDiff / oldPrice) * 100);
  const cleanName = product.name.length > 40 ? product.name.substring(0, 37) + "..." : product.name;

  chrome.notifications.create(`price_drop_${product.id}_${Date.now()}`, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: "Price Dropped! 📉",
    message: `₹${formatRupee(priceDiff)} saved! "${cleanName}" dropped ${percentDrop}% down to ₹${formatRupee(newPrice)}!`,
    contextMessage: "Amazon Price Tracker Alerts",
    priority: 2
  });
}

// Notification: Target price reached
function triggerTargetReachedNotification(product, newPrice, targetPrice) {
  const cleanName = product.name.length > 40 ? product.name.substring(0, 37) + "..." : product.name;

  chrome.notifications.create(`target_reached_${product.id}_${Date.now()}`, {
    type: "basic",
    iconUrl: "icons/icon128.png",
    title: "🎯 Target Price Reached!",
    message: `"${cleanName}" is now ₹${formatRupee(newPrice)} — at or below your target of ₹${formatRupee(targetPrice)}!`,
    contextMessage: "Amazon Price Tracker — Target Alert",
    priority: 2
  });
}

// Formatting helper for Rupee locale strings
function formatRupee(val) {
  return val.toLocaleString('en-IN', { maximumFractionDigits: 0 });
}

// Listen for messages from popup to trigger manual checks or set target price
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === "REFRESH_TRACKED_PRICES") {
    checkAllPrices()
      .then((status) => {
        sendResponse({ success: true, checked: status.checked, updated: status.updated });
      })
      .catch((err) => {
        sendResponse({ success: false, error: err.message });
      });
    return true; // Keep channel open for async promise
  }

  if (request.action === "SET_TARGET_PRICE") {
    const { productId, targetPrice } = request;
    chrome.storage.local.get({ trackedProducts: [] }, (result) => {
      const products = result.trackedProducts.map(p => {
        if (p.id === productId) {
          return {
            ...p,
            targetPrice: targetPrice,
            targetReachedNotified: false // Reset flag when target changes
          };
        }
        return p;
      });
      chrome.storage.local.set({ trackedProducts: products }, () => {
        sendResponse({ success: true });
      });
    });
    return true; // Keep channel open for async
  }
});
