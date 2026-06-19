// src/App.jsx
// Root component managing navigation, Chrome extension page query, and mock structures for local dev.

import React, { useState, useEffect } from 'react';
import TrackProduct from './components/TrackProduct.jsx';
import ProductList from './components/ProductList.jsx';
import ProductDetail from './components/ProductDetail.jsx';

// Premium SVG Logo Icon
const LogoIcon = () => (
  <svg viewBox="0 0 24 24">
    <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H7c0-2.76 2.24-5 5-5s5 2.24 5 5c0 1.04-.42 1.99-1.07 2.75z"/>
  </svg>
);

// Chrome API Mock for running React dev server (npm run dev) outside the Chrome extension environment
const chromeMock = {
  tabs: {
    query: (queryInfo, callback) => {
      setTimeout(() => callback([{ id: 1, url: 'https://www.amazon.in/dp/B0CX9YL7B1' }]), 150);
    },
    sendMessage: (tabId, message, callback) => {
      setTimeout(() => callback({
        success: true,
        data: {
          name: 'OnePlus 12 (Flowy Emerald, 16GB RAM, 512GB Storage) with Hasselblad Camera',
          price: 69999,
          url: 'https://www.amazon.in/dp/B0CX9YL7B1',
          imageUrl: 'https://m.media-amazon.com/images/I/71XN5L+i+AL._SX679_.jpg',
          marketplace: 'Amazon India',
          timestamp: Date.now() - 3600000 * 24 * 3 // 3 days ago
        }
      }), 300);
    }
  },
  storage: {
    local: {
      get: (keys, callback) => {
        const data = localStorage.getItem('trackedProducts');
        callback({ trackedProducts: data ? JSON.parse(data) : getMockData() });
      },
      set: (items, callback) => {
        localStorage.setItem('trackedProducts', JSON.stringify(items.trackedProducts));
        if (callback) callback();
      }
    }
  },
  runtime: {
    sendMessage: (message, callback) => {
      setTimeout(() => callback({ success: true, checked: 3, updated: 1 }), 600);
    },
    lastError: null
  }
};

function getMockData() {
  return [
    {
      id: 'B0CX9YL7B1',
      name: 'OnePlus 12 (Flowy Emerald, 16GB RAM, 512GB Storage)',
      trackedPrice: 69999,
      currentPrice: 68499,
      url: 'https://www.amazon.in/dp/B0CX9YL7B1',
      imageUrl: 'https://m.media-amazon.com/images/I/71XN5L+i+AL._SX679_.jpg',
      marketplace: 'Amazon India',
      timestamp: Date.now() - 3600000 * 24 * 5, // 5 days ago
      priceHistory: [
        { date: '14 Jun', price: 69999 },
        { date: '15 Jun', price: 69999 },
        { date: '16 Jun', price: 69499 },
        { date: '17 Jun', price: 68999 },
        { date: '18 Jun', price: 68499 }
      ]
    },
    {
      id: 'B09G9FPHP6',
      name: 'Apple iPad (10.2-inch, Wi-Fi, 64GB) - Space Grey',
      trackedPrice: 32900,
      currentPrice: 29999,
      url: 'https://www.amazon.in/dp/B09G9FPHP6',
      imageUrl: 'https://m.media-amazon.com/images/I/61NGnpjoRDL._SX679_.jpg',
      marketplace: 'Amazon India',
      timestamp: Date.now() - 3600000 * 24 * 2, // 2 days ago
      priceHistory: [
        { date: '16 Jun', price: 32900 },
        { date: '17 Jun', price: 31900 },
        { date: '18 Jun', price: 29999 }
      ]
    }
  ];
}

export const extensionAPI = typeof chrome !== 'undefined' && chrome.runtime ? chrome : chromeMock;

export default function App() {
  const [screen, setScreen] = useState('track'); // 'track', 'list', 'detail'
  const [selectedProductId, setSelectedProductId] = useState(null);
  const [trackedProducts, setTrackedProducts] = useState([]);
  
  const [activeTabUrl, setActiveTabUrl] = useState('');
  const [scanStatus, setScanStatus] = useState('Scanning...');
  const [isActivePage, setIsActivePage] = useState(false);
  const [scrapedProduct, setScrapedProduct] = useState(null);
  const [isScraping, setIsScraping] = useState(true);

  // Load tracked products from Storage
  const loadProducts = () => {
    extensionAPI.storage.local.get({ trackedProducts: [] }, (result) => {
      setTrackedProducts(result.trackedProducts || []);
    });
  };

  useEffect(() => {
    loadProducts();
    queryActiveTab();
  }, []);

  // Queries the currently active browser tab
  const queryActiveTab = () => {
    setIsScraping(true);
    extensionAPI.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (extensionAPI.runtime.lastError || !tabs || tabs.length === 0) {
        setScanStatus('Inactive');
        setIsActivePage(false);
        setIsScraping(false);
        return;
      }

      const activeTab = tabs[0];
      const url = activeTab.url || '';
      setActiveTabUrl(url);

      const isAmazon = /amazon\.in/i.test(url);
      if (!isAmazon) {
        setScanStatus('Not Amazon.in');
        setIsActivePage(false);
        setIsScraping(false);
        return;
      }

      setScanStatus('Amazon.in Detected');
      setIsActivePage(true);

      // Send message to content script running in tab
      extensionAPI.tabs.sendMessage(activeTab.id, { action: 'GET_PRODUCT_DETAILS' }, (response) => {
        if (extensionAPI.runtime.lastError || !response || !response.success) {
          setScanStatus('No Product Detected');
          setIsActivePage(false);
          setIsScraping(false);
          return;
        }

        const details = response.data;
        if (!details || !details.name || details.price === null) {
          setScanStatus('No Product Detected');
          setIsActivePage(false);
        } else {
          // Add default empty priceHistory array if not existing
          details.id = getProductId(details.url) || `prod_${Date.now()}`;
          details.priceHistory = details.priceHistory || [
            { date: formatDate(details.timestamp), price: details.price }
          ];
          setScrapedProduct(details);
        }
        setIsScraping(false);
      });
    });
  };

  const getProductId = (url) => {
    if (!url) return null;
    const match = url.match(/\/dp\/([A-Z0-9]{10})/i) || url.match(/\/gp\/product\/([A-Z0-9]{10})/i);
    return match ? match[1].toUpperCase() : null;
  };

  const formatDate = (timestamp) => {
    return new Date(timestamp).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short'
    });
  };

  // Navigates to a specific product's detail page
  const navigateToDetail = (productId) => {
    setSelectedProductId(productId);
    setScreen('detail');
  };

  return (
    <div className="popup-container">
      {/* Header */}
      <header>
        <div className="logo-container">
          <div className="logo-icon">
            <LogoIcon />
          </div>
          <h1>PriceTracker</h1>
        </div>
        <div className="status-badge">
          <span className={`status-dot ${isActivePage ? 'active' : ''}`}></span>
          <span>{scanStatus}</span>
        </div>
      </header>

      {/* Tabs (Hidden on detail screen) */}
      {screen !== 'detail' && (
        <div className="tab-nav">
          <button 
            className={`tab-btn ${screen === 'track' ? 'active' : ''}`}
            onClick={() => setScreen('track')}
          >
            Scanner
          </button>
          <button 
            className={`tab-btn ${screen === 'list' ? 'active' : ''}`}
            onClick={() => setScreen('list')}
          >
            Tracked Items ({trackedProducts.length})
          </button>
        </div>
      )}

      {/* Main Switchboard */}
      <div className="screen-content">
        {screen === 'track' && (
          <TrackProduct 
            scrapedProduct={scrapedProduct}
            isScraping={isScraping}
            trackedProducts={trackedProducts}
            loadProducts={loadProducts}
            setTrackedProducts={setTrackedProducts}
          />
        )}
        
        {screen === 'list' && (
          <ProductList 
            trackedProducts={trackedProducts}
            loadProducts={loadProducts}
            onSelectProduct={navigateToDetail}
          />
        )}

        {screen === 'detail' && (
          <ProductDetail 
            productId={selectedProductId}
            trackedProducts={trackedProducts}
            loadProducts={loadProducts}
            onBack={() => setScreen('list')}
          />
        )}
      </div>
    </div>
  );
}
