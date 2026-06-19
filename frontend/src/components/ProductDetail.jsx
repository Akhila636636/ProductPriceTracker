// src/components/ProductDetail.jsx
// Displays deep detail for a product, including price comparison (color-coded),
// savings summary, min/max/avg stats, target price editing, and a Recharts price trend chart.

import React, { useState } from 'react';
import { 
  ResponsiveContainer, 
  LineChart, 
  Line, 
  XAxis, 
  YAxis, 
  Tooltip 
} from 'recharts';
import { extensionAPI } from '../App.jsx';

export default function ProductDetail({ 
  productId, 
  trackedProducts, 
  loadProducts, 
  onBack 
}) {
  const product = trackedProducts.find(p => p.id === productId);

  // State for inline target price editing
  const [targetInput, setTargetInput] = useState(
    product?.targetPrice ? String(product.targetPrice) : ''
  );
  const [targetSaved, setTargetSaved] = useState(false);

  if (!product) {
    setTimeout(() => onBack(), 0);
    return null;
  }

  const formatPrice = (val) => {
    if (typeof val === 'number') {
      return val.toLocaleString('en-IN', { maximumFractionDigits: 0 });
    }
    return val || '--';
  };

  const formatDate = (timestamp) => {
    return new Date(timestamp).toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric'
    });
  };

  const handleDelete = () => {
    extensionAPI.storage.local.get({ trackedProducts: [] }, (result) => {
      const products = result.trackedProducts.filter(p => p.id !== product.id);
      extensionAPI.storage.local.set({ trackedProducts: products }, () => {
        loadProducts();
        onBack();
      });
    });
  };

  // Save or clear target price
  const handleSaveTarget = () => {
    const parsed = targetInput ? parseFloat(targetInput) : null;
    const newTarget = parsed && parsed > 0 ? parsed : null;

    extensionAPI.storage.local.get({ trackedProducts: [] }, (result) => {
      const products = result.trackedProducts.map(p => {
        if (p.id === product.id) {
          return { ...p, targetPrice: newTarget, targetReachedNotified: false };
        }
        return p;
      });
      extensionAPI.storage.local.set({ trackedProducts: products }, () => {
        loadProducts();
        setTargetSaved(true);
        setTimeout(() => setTargetSaved(false), 2000);
        // Also notify background service worker
        extensionAPI.runtime.sendMessage({
          action: 'SET_TARGET_PRICE',
          productId: product.id,
          targetPrice: newTarget
        }, () => {});
      });
    });
  };

  const fallbackSvg = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80" viewBox="0 0 24 24" fill="%234b5563"><rect width="24" height="24" fill="%231f2937"/><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H7c0-2.76 2.24-5 5-5s5 2.24 5 5c0 1.04-.42 1.99-1.07 2.75z"/></svg>`;

  // Chart data
  const chartData = product.priceHistory && product.priceHistory.length > 0
    ? product.priceHistory
    : [{ date: 'Tracked', price: product.trackedPrice }];

  // Price comparison metrics
  const priceDiff = product.currentPrice - product.trackedPrice;
  const priceFell = priceDiff < 0;
  const priceRose = priceDiff > 0;
  const absDiff = Math.abs(priceDiff);
  const pctChange = product.trackedPrice
    ? Math.abs((priceDiff / product.trackedPrice) * 100).toFixed(1)
    : null;

  // Min / Max / Avg from history
  const allPrices = (product.priceHistory || []).map(h => h.price).filter(Boolean);
  const minPrice = allPrices.length > 0 ? Math.min(...allPrices) : product.currentPrice;
  const maxPrice = allPrices.length > 0 ? Math.max(...allPrices) : product.currentPrice;
  const avgPrice = allPrices.length > 0
    ? Math.round(allPrices.reduce((a, b) => a + b, 0) / allPrices.length)
    : product.currentPrice;

  return (
    <>
      {/* Detail Header / Nav Bar */}
      <div className="detail-header-row">
        <button className="back-btn" onClick={onBack} id="back-btn">
          <svg viewBox="0 0 24 24">
            <path d="M20 11H7.83l5.59-5.59L12 4l-8 8 8 8 1.41-1.41L7.83 13H20v-2z"/>
          </svg>
          Back to list
        </button>
        
        <button className="delete-btn" onClick={handleDelete} title="Delete Tracking" id="detail-delete-btn">
          <svg viewBox="0 0 24 24">
            <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
          </svg>
        </button>
      </div>

      {/* Product Card */}
      <div className="detail-card">
        <div className="detail-product-row">
          <div className="detail-img-wrapper">
            <img 
              src={product.imageUrl || ''} 
              className="detail-img" 
              alt={product.name} 
              onError={(e) => { e.target.src = fallbackSvg; }}
            />
          </div>
          <div className="detail-info">
            <span className="detail-title" title={product.name}>
              {product.name}
            </span>
            <a 
              href={product.url} 
              target="_blank" 
              rel="noopener noreferrer" 
              className="detail-link"
              id="open-amazon-link"
            >
              Open on Amazon India ↗
            </a>
          </div>
        </div>

        {/* Pricing Comparison Boxes */}
        <div className="detail-prices-grid">
          <div className="detail-price-box">
            <span className="price-box-label">Tracked Price</span>
            <span className="price-box-val">₹{formatPrice(product.trackedPrice)}</span>
          </div>
          
          <div className="detail-price-box">
            <span className="price-box-label">Current Price</span>
            {/* Bug fix: color-code green if fell, red if rose, white if same */}
            <span className={`price-box-val ${priceFell ? 'price-fell' : priceRose ? 'price-rose' : ''}`}>
              ₹{formatPrice(product.currentPrice)}
            </span>
          </div>
        </div>

        {/* Savings / Rise Summary Pill */}
        {priceFell && pctChange && (
          <div className="savings-pill">
            📉 ₹{formatPrice(absDiff)} saved · {pctChange}% off
          </div>
        )}
        {priceRose && pctChange && (
          <div className="price-rose-pill">
            📈 ₹{formatPrice(absDiff)} increase · {pctChange}% up
          </div>
        )}

        {/* Target Price Row */}
        <div className="target-price-row">
          <span className="target-price-label">🎯 Alert at</span>
          <input
            id="detail-target-price-input"
            type="number"
            className="target-price-input"
            placeholder="Set target ₹"
            value={targetInput}
            onChange={(e) => setTargetInput(e.target.value)}
            min="1"
          />
          <button className="set-target-btn" onClick={handleSaveTarget} id="set-target-btn">
            {targetSaved ? '✓ Saved' : 'Set'}
          </button>
        </div>
      </div>

      {/* Min / Max / Avg Stats */}
      {allPrices.length > 1 && (
        <div className="detail-stats-row" style={{ marginBottom: '12px' }}>
          <div className="stat-box">
            <span className="stat-label">Lowest</span>
            <span className="stat-val min">₹{formatPrice(minPrice)}</span>
          </div>
          <div className="stat-box">
            <span className="stat-label">Average</span>
            <span className="stat-val">₹{formatPrice(avgPrice)}</span>
          </div>
          <div className="stat-box">
            <span className="stat-label">Highest</span>
            <span className="stat-val max">₹{formatPrice(maxPrice)}</span>
          </div>
        </div>
      )}

      {/* Recharts Price Trend Chart */}
      <span className="detail-chart-title">Price Trend (INR)</span>
      
      <div className="glass-card" style={{ padding: '12px 6px 4px 0px', height: '165px', flexShrink: 0 }}>
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={chartData}>
            <XAxis 
              dataKey="date" 
              stroke="#6B7280" 
              fontSize={9} 
              tickLine={false} 
              axisLine={false}
              dy={6}
            />
            <YAxis 
              stroke="#6B7280" 
              fontSize={9} 
              tickLine={false} 
              axisLine={false}
              width={35}
              domain={['auto', 'auto']}
              dx={-4}
            />
            <Tooltip 
              contentStyle={{ 
                background: '#111827', 
                borderColor: 'rgba(255, 255, 255, 0.08)', 
                borderRadius: '8px', 
                fontSize: '10px', 
                color: '#F3F4F6' 
              }}
              labelStyle={{ color: '#9CA3AF', marginBottom: '2px', fontWeight: 600 }}
              itemStyle={{ color: '#34D399', padding: '0px' }}
            />
            <Line 
              type="monotone" 
              dataKey="price" 
              stroke="#6366F1" 
              strokeWidth={2} 
              activeDot={{ r: 5, strokeWidth: 0, fill: '#6366F1' }} 
              dot={{ r: 2.5, strokeWidth: 0, fill: '#6366F1' }} 
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      <div style={{ fontSize: '9px', color: '#6B7280', textAlign: 'center', marginTop: 'auto', paddingTop: '8px' }}>
        Tracked since: {formatDate(product.timestamp)}
      </div>
    </>
  );
}
