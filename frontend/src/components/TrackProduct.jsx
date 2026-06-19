// src/components/TrackProduct.jsx
// Renders active scanner status, product card data if detected, and tracking controls.

import React, { useState } from 'react';
import { extensionAPI } from '../App.jsx';

export default function TrackProduct({ 
  scrapedProduct, 
  isScraping, 
  trackedProducts, 
  loadProducts,
  setTrackedProducts
}) {
  const [targetPriceInput, setTargetPriceInput] = useState('');

  // Clean price display for rupees
  const formatPrice = (val) => {
    if (typeof val === 'number') {
      return val.toLocaleString('en-IN', { maximumFractionDigits: 0 });
    }
    return val || '--';
  };

  const isTracked = scrapedProduct && trackedProducts.some(p => p.id === scrapedProduct.id);

  const handleTrack = () => {
    if (!scrapedProduct) return;

    const parsedTarget = targetPriceInput ? parseFloat(targetPriceInput) : null;

    extensionAPI.storage.local.get({ trackedProducts: [] }, (result) => {
      const products = result.trackedProducts;
      const exists = products.some(p => p.id === scrapedProduct.id);

      if (!exists) {
        // Initial price history record
        const dateStr = new Date(scrapedProduct.timestamp).toLocaleDateString('en-IN', {
          day: 'numeric',
          month: 'short'
        });
        
        const newProduct = {
          id: scrapedProduct.id,
          name: scrapedProduct.name,
          trackedPrice: scrapedProduct.price,
          currentPrice: scrapedProduct.price,
          url: scrapedProduct.url,
          imageUrl: scrapedProduct.imageUrl,
          marketplace: scrapedProduct.marketplace,
          timestamp: scrapedProduct.timestamp,
          targetPrice: (parsedTarget && parsedTarget > 0) ? parsedTarget : null,
          targetReachedNotified: false,
          priceHistory: [
            { date: dateStr, price: scrapedProduct.price }
          ]
        };

        products.push(newProduct);
        extensionAPI.storage.local.set({ trackedProducts: products }, () => {
          loadProducts();
          setTargetPriceInput('');
        });
      }
    });
  };

  if (isScraping) {
    return (
      <div className="glass-card">
        <div className="skeleton-loader">
          <div style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
            <div className="skeleton-line skeleton-image"></div>
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <div className="skeleton-line" style={{ width: '85%' }}></div>
              <div className="skeleton-line" style={{ width: '45%' }}></div>
            </div>
          </div>
          <div className="skeleton-line" style={{ height: '36px', borderRadius: '10px', marginTop: '4px' }}></div>
        </div>
      </div>
    );
  }

  if (!scrapedProduct) {
    return (
      <div className="glass-card">
        <div className="not-detected-container">
          <div className="info-icon">
            <svg viewBox="0 0 24 24">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z"/>
            </svg>
          </div>
          <span className="info-title">Not on a product page</span>
          <span className="info-desc">Please navigate to a product page on Amazon India to start tracking its price.</span>
        </div>
      </div>
    );
  }

  return (
    <div className="glass-card">
      <div className="detected-product">
        <div className="product-img-wrapper">
          {scrapedProduct.imageUrl ? (
            <img className="product-img" src={scrapedProduct.imageUrl} alt={scrapedProduct.name} />
          ) : (
            <div className="item-img-placeholder">🛒</div>
          )}
        </div>
        <div className="product-info">
          <span className="product-title" title={scrapedProduct.name}>{scrapedProduct.name}</span>
          <div className="product-price-row">
            <span className="price-tag">₹{formatPrice(scrapedProduct.price)}</span>
          </div>
        </div>
      </div>

      {/* Target Price Input — only shown when not yet tracked */}
      {!isTracked && (
        <div className="target-price-row">
          <span className="target-price-label">🎯 Alert me at</span>
          <input
            id="target-price-input"
            type="number"
            className="target-price-input"
            placeholder="₹ Target price"
            value={targetPriceInput}
            onChange={(e) => setTargetPriceInput(e.target.value)}
            min="1"
          />
        </div>
      )}

      {isTracked ? (
        <button className="btn btn-success" disabled style={{ marginTop: '12px' }}>
          <svg style={{ width: '16px', height: '16px', fill: 'currentColor' }} viewBox="0 0 24 24">
            <path d="M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41L9 16.17z"/>
          </svg>
          Product Tracked
        </button>
      ) : (
        <button className="btn btn-primary" onClick={handleTrack} style={{ marginTop: '12px' }}>
          <svg style={{ width: '16px', height: '16px', fill: 'currentColor' }} viewBox="0 0 24 24">
            <path d="M19 13h-6v6h-2v-6H5v-2h6V5h2v6h6v2z"/>
          </svg>
          Track Product
        </button>
      )}
    </div>
  );
}
