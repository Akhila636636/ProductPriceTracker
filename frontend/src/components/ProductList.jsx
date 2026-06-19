// src/components/ProductList.jsx
// Displays a list of tracked items with price badges, search/sort/filter, CSV export,
// and background check sync controls.

import React, { useState, useMemo } from 'react';
import { extensionAPI } from '../App.jsx';

export default function ProductList({ 
  trackedProducts, 
  loadProducts, 
  onSelectProduct 
}) {
  const [isSyncing, setIsSyncing] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [sortMode, setSortMode] = useState('recent'); // 'recent' | 'biggest_drop' | 'az'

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

  // Compute price change % for each product
  const getPriceDelta = (product) => {
    const { trackedPrice, currentPrice } = product;
    if (!trackedPrice || trackedPrice === 0) return null;
    return ((currentPrice - trackedPrice) / trackedPrice) * 100;
  };

  // Filtered + sorted list derived from props
  const displayedProducts = useMemo(() => {
    let list = [...trackedProducts];

    // Search filter
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(p => p.name.toLowerCase().includes(q));
    }

    // Sort
    if (sortMode === 'az') {
      list.sort((a, b) => a.name.localeCompare(b.name));
    } else if (sortMode === 'biggest_drop') {
      list.sort((a, b) => {
        const da = getPriceDelta(a) ?? 0;
        const db = getPriceDelta(b) ?? 0;
        return da - db; // most negative (biggest drop) first
      });
    } else {
      // 'recent' — newest timestamp first
      list.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
    }

    return list;
  }, [trackedProducts, searchQuery, sortMode]);

  const handleDelete = (e, id) => {
    e.stopPropagation();
    extensionAPI.storage.local.get({ trackedProducts: [] }, (result) => {
      const products = result.trackedProducts.filter(p => p.id !== id);
      extensionAPI.storage.local.set({ trackedProducts: products }, () => {
        loadProducts();
      });
    });
  };

  const handleLoadDemo = () => {
    const demoData = [
      {
        id: 'B0CX9YL7B1',
        name: 'OnePlus 12 (Flowy Emerald, 16GB RAM, 512GB Storage)',
        trackedPrice: 69999,
        currentPrice: 65999,
        targetPrice: 66000,
        url: 'https://www.amazon.in/dp/B0CX9YL7B1',
        imageUrl: 'https://m.media-amazon.com/images/I/71XN5L+i+AL._SX679_.jpg',
        marketplace: 'Amazon India',
        timestamp: Date.now() - 3600000 * 24 * 14,
        priceHistory: [
          { date: '5 Jun', price: 69999 },
          { date: '7 Jun', price: 69999 },
          { date: '9 Jun', price: 69499 },
          { date: '11 Jun', price: 68999 },
          { date: '13 Jun', price: 67999 },
          { date: '15 Jun', price: 66999 },
          { date: '17 Jun', price: 65999 },
          { date: '19 Jun', price: 65999 }
        ]
      },
      {
        id: 'B09G9FPHP6',
        name: 'Apple iPad (10.2-inch, Wi-Fi, 64GB) - Space Grey',
        trackedPrice: 32900,
        currentPrice: 28900,
        targetPrice: 29000,
        url: 'https://www.amazon.in/dp/B09G9FPHP6',
        imageUrl: 'https://m.media-amazon.com/images/I/61NGnpjoRDL._SX679_.jpg',
        marketplace: 'Amazon India',
        timestamp: Date.now() - 3600000 * 24 * 14,
        priceHistory: [
          { date: '5 Jun', price: 32900 },
          { date: '7 Jun', price: 32400 },
          { date: '9 Jun', price: 31900 },
          { date: '11 Jun', price: 30900 },
          { date: '13 Jun', price: 29900 },
          { date: '15 Jun', price: 28900 },
          { date: '17 Jun', price: 28900 }
        ]
      },
      {
        id: 'B08C56G2Y8',
        name: 'Sony WH-1000XM4 Noise Cancelling Wireless Headphones',
        trackedPrice: 24990,
        currentPrice: 19990,
        targetPrice: 20000,
        url: 'https://www.amazon.in/dp/B08C56G2Y8',
        imageUrl: 'https://m.media-amazon.com/images/I/71o8Q5h5VUL._SX522_.jpg',
        marketplace: 'Amazon India',
        timestamp: Date.now() - 3600000 * 24 * 14,
        priceHistory: [
          { date: '5 Jun', price: 24990 },
          { date: '8 Jun', price: 23990 },
          { date: '11 Jun', price: 22490 },
          { date: '14 Jun', price: 20990 },
          { date: '17 Jun', price: 19990 }
        ]
      }
    ];

    extensionAPI.storage.local.set({ trackedProducts: demoData }, () => {
      loadProducts();
    });
  };

  const handleSync = () => {
    setIsSyncing(true);
    extensionAPI.runtime.sendMessage({ action: 'REFRESH_TRACKED_PRICES' }, (response) => {
      setIsSyncing(false);
      if (extensionAPI.runtime.lastError || !response || !response.success) {
        console.error('Manual sync failed:', extensionAPI.runtime.lastError || response?.error);
        return;
      }
      loadProducts();
    });
  };

  // Export tracked products to a CSV file
  const handleExportCSV = () => {
    const headers = ['Name', 'Marketplace', 'Tracked Price (INR)', 'Current Price (INR)', 'Change (%)', 'Target Price', 'Tracked Since', 'URL'];
    const rows = trackedProducts.map(p => {
      const delta = getPriceDelta(p);
      return [
        `"${p.name.replace(/"/g, '""')}"`,
        p.marketplace || 'Amazon India',
        p.trackedPrice,
        p.currentPrice,
        delta !== null ? delta.toFixed(2) : '',
        p.targetPrice || '',
        formatDate(p.timestamp),
        p.url
      ].join(',');
    });

    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `price_tracker_export_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const fallbackSvg = `data:image/svg+xml;utf8,<svg xmlns="http://www.w3.org/2000/svg" width="44" height="44" viewBox="0 0 24 24" fill="%234b5563"><rect width="24" height="24" fill="%231f2937"/><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-1 17h-2v-2h2v2zm2.07-7.75l-.9.92C13.45 12.9 13 13.5 13 15h-2v-.5c0-1.1.45-2.1 1.17-2.83l1.24-1.26c.37-.36.59-.86.59-1.41 0-1.1-.9-2-2-2s-2 .9-2 2H7c0-2.76 2.24-5 5-5s5 2.24 5 5c0 1.04-.42 1.99-1.07 2.75z"/></svg>`;

  return (
    <>
      {/* Section Header */}
      <div className="section-title-row">
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span className="section-title">Tracked Items</span>
          <span className="badge-count">{trackedProducts.length}</span>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
          {/* Export CSV button */}
          {trackedProducts.length > 0 && (
            <button
              className="export-btn"
              onClick={handleExportCSV}
              title="Export to CSV"
              id="export-csv-btn"
            >
              <svg viewBox="0 0 24 24">
                <path d="M19 9h-4V3H9v6H5l7 7 7-7zm-8 2V5h2v6h1.17L12 13.17 9.83 11H11zm-6 7h14v2H5z"/>
              </svg>
              CSV
            </button>
          )}
          {/* Sync button */}
          <button 
            className={`sync-btn ${isSyncing ? 'spinning' : ''}`}
            onClick={handleSync}
            title="Sync Price Updates"
            disabled={trackedProducts.length === 0}
            id="sync-btn"
          >
            <svg viewBox="0 0 24 24">
              <path d="M17.65 6.35C16.2 4.9 14.21 4 12 4c-4.42 0-7.99 3.58-7.99 8s3.57 8 7.99 8c3.73 0 6.84-2.55 7.73-6h-2.08c-.82 2.33-3.04 4-5.65 4-3.31 0-6-2.69-6-6s2.69-6 6-6c1.66 0 3.14.69 4.22 1.78L13 11h7V4l-2.35 2.35z"/>
            </svg>
          </button>
        </div>
      </div>

      {/* Search + Sort Row */}
      {trackedProducts.length > 0 && (
        <div className="search-sort-row">
          <input
            id="product-search-input"
            type="text"
            className="search-input"
            placeholder="Search products..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
          <select
            id="sort-select"
            className="sort-select"
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value)}
          >
            <option value="recent">Recent</option>
            <option value="biggest_drop">Biggest Drop</option>
            <option value="az">A → Z</option>
          </select>
        </div>
      )}

      {/* Product List */}
      <div className="tracked-list">
        {trackedProducts.length === 0 ? (
          <div className="empty-state" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
            <span>No products tracked yet.</span>
            <button 
              className="set-target-btn" 
              onClick={handleLoadDemo} 
              id="load-demo-btn"
              style={{ width: 'auto', padding: '6px 14px', fontSize: '11px', marginTop: '4px' }}
            >
              🚀 Load Demo Products
            </button>
          </div>
        ) : displayedProducts.length === 0 ? (
          <div className="empty-state">No products match "{searchQuery}".</div>
        ) : (
          displayedProducts.map((product) => {
            const dateStr = formatDate(product.timestamp);
            const delta = getPriceDelta(product);
            const deltaPct = delta !== null ? Math.abs(delta).toFixed(1) : null;
            const priceDropped = delta !== null && delta < -0.01;
            const priceRose = delta !== null && delta > 0.01;

            return (
              <div 
                key={product.id} 
                className="tracked-item"
                onClick={() => onSelectProduct(product.id)}
              >
                <img 
                  src={product.imageUrl || ''} 
                  className="item-img" 
                  alt={product.name} 
                  onError={(e) => { e.target.src = fallbackSvg; }}
                />
                <div className="item-info">
                  <span className="item-title" title={product.name}>
                    {product.name}
                  </span>
                  <div className="item-prices">
                    <span className="item-price-current">₹{formatPrice(product.currentPrice)}</span>
                    {product.trackedPrice !== product.currentPrice && (
                      <span className="item-price-original">₹{formatPrice(product.trackedPrice)}</span>
                    )}
                    {/* Price drop % badge */}
                    {priceDropped && deltaPct && (
                      <span className="price-drop-badge">▼ {deltaPct}%</span>
                    )}
                    {priceRose && deltaPct && (
                      <span className="price-rose-badge">▲ {deltaPct}%</span>
                    )}
                  </div>
                  <div className="item-date">Tracked: {dateStr}</div>
                </div>
                <button 
                  className="delete-btn" 
                  onClick={(e) => handleDelete(e, product.id)}
                  title="Remove Tracking"
                  id={`delete-btn-${product.id}`}
                >
                  <svg viewBox="0 0 24 24">
                    <path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/>
                  </svg>
                </button>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}
