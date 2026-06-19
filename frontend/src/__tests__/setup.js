// src/__tests__/setup.js
// Global test setup: import jest-dom matchers and mock Chrome extension APIs.

import '@testing-library/jest-dom';

// Mock the Chrome Extension API globally for all component tests
// (window.chrome is not available in jsdom)
global.chrome = {
  tabs: {
    query: vi.fn((queryInfo, callback) => {
      setTimeout(() => callback([{ id: 1, url: 'https://www.amazon.in/dp/B0TEST00001' }]), 0);
    }),
    sendMessage: vi.fn((tabId, message, callback) => {
      setTimeout(() => callback({
        success: true,
        data: {
          name: 'Test Product',
          price: 9999,
          url: 'https://www.amazon.in/dp/B0TEST00001',
          imageUrl: 'https://example.com/img.jpg',
          marketplace: 'Amazon India',
          timestamp: Date.now()
        }
      }), 0);
    })
  },
  storage: {
    local: {
      get: vi.fn((keys, callback) => callback({ trackedProducts: [] })),
      set: vi.fn((items, callback) => { if (callback) callback(); })
    }
  },
  runtime: {
    sendMessage: vi.fn((msg, callback) => {
      if (callback) setTimeout(() => callback({ success: true, checked: 0, updated: 0 }), 0);
    }),
    lastError: null
  },
  notifications: {
    create: vi.fn()
  }
};
