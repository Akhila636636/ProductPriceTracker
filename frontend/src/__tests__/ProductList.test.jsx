// src/__tests__/ProductList.test.jsx
// Vitest + React Testing Library tests for the ProductList component.

import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

// Mock the extensionAPI
vi.mock('../App.jsx', () => ({
  extensionAPI: {
    storage: {
      local: {
        get: vi.fn((keys, callback) => callback({ trackedProducts: [] })),
        set: vi.fn((items, callback) => { if (callback) callback(); })
      }
    },
    runtime: {
      sendMessage: vi.fn((msg, callback) => {
        if (callback) setTimeout(() => callback({ success: true, checked: 2, updated: 1 }), 0);
      }),
      lastError: null
    }
  }
}));

import ProductList from '../components/ProductList.jsx';
import { extensionAPI } from '../App.jsx';

// ─── Shared mock data ──────────────────────────────────────────────────────────
const makeProduct = (overrides = {}) => ({
  id: 'B0TEST001',
  name: 'Samsung Galaxy S24',
  trackedPrice: 80000,
  currentPrice: 75000,
  url: 'https://www.amazon.in/dp/B0TEST001',
  imageUrl: 'https://example.com/img.jpg',
  marketplace: 'Amazon India',
  timestamp: Date.now() - 1000 * 60 * 60 * 24 * 2, // 2 days ago
  priceHistory: [{ date: '17 Jun', price: 80000 }, { date: '18 Jun', price: 75000 }],
  ...overrides
});

const defaultProps = {
  trackedProducts: [],
  loadProducts: vi.fn(),
  onSelectProduct: vi.fn()
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── Tests ─────────────────────────────────────────────────────────────────────
describe('ProductList', () => {
  test('renders empty state when no products tracked', () => {
    render(<ProductList {...defaultProps} />);
    expect(screen.getByText(/No products tracked yet/i)).toBeInTheDocument();
  });

  test('renders product name in the list', () => {
    render(
      <ProductList {...defaultProps} trackedProducts={[makeProduct()]} />
    );
    expect(screen.getByText(/Samsung Galaxy S24/i)).toBeInTheDocument();
  });

  test('renders current price', () => {
    render(
      <ProductList {...defaultProps} trackedProducts={[makeProduct()]} />
    );
    expect(screen.getByText(/75,000/)).toBeInTheDocument();
  });

  test('shows price drop badge when price fell', () => {
    render(
      <ProductList
        {...defaultProps}
        trackedProducts={[makeProduct({ trackedPrice: 80000, currentPrice: 75000 })]}
      />
    );
    // Badge should show a downward % indicator
    expect(screen.getByText(/6\.3%/)).toBeInTheDocument();
  });

  test('shows price rise badge when price increased', () => {
    render(
      <ProductList
        {...defaultProps}
        trackedProducts={[makeProduct({ trackedPrice: 70000, currentPrice: 75000 })]}
      />
    );
    expect(screen.getByText(/7\.1%/)).toBeInTheDocument();
  });

  test('renders search input when products exist', () => {
    render(
      <ProductList {...defaultProps} trackedProducts={[makeProduct()]} />
    );
    expect(screen.getByPlaceholderText(/Search products/i)).toBeInTheDocument();
  });

  test('filters products by search query', () => {
    const products = [
      makeProduct({ id: 'A', name: 'Samsung Galaxy S24' }),
      makeProduct({ id: 'B', name: 'Apple iPhone 15 Pro' })
    ];
    render(<ProductList {...defaultProps} trackedProducts={products} />);

    fireEvent.change(screen.getByPlaceholderText(/Search products/i), {
      target: { value: 'Apple' }
    });

    expect(screen.getByText(/Apple iPhone 15 Pro/i)).toBeInTheDocument();
    expect(screen.queryByText(/Samsung Galaxy S24/i)).not.toBeInTheDocument();
  });

  test('shows "no match" state when search has no results', () => {
    render(
      <ProductList {...defaultProps} trackedProducts={[makeProduct()]} />
    );
    fireEvent.change(screen.getByPlaceholderText(/Search products/i), {
      target: { value: 'Macbook Air' }
    });
    expect(screen.getByText(/No products match/i)).toBeInTheDocument();
  });

  test('renders sort dropdown', () => {
    render(
      <ProductList {...defaultProps} trackedProducts={[makeProduct()]} />
    );
    expect(screen.getByRole('combobox')).toBeInTheDocument();
  });

  test('navigates to detail on item click', () => {
    const onSelect = vi.fn();
    render(
      <ProductList
        {...defaultProps}
        trackedProducts={[makeProduct()]}
        onSelectProduct={onSelect}
      />
    );
    fireEvent.click(screen.getByText(/Samsung Galaxy S24/i));
    expect(onSelect).toHaveBeenCalledWith('B0TEST001');
  });

  test('calls storage.set on delete button click', async () => {
    render(
      <ProductList {...defaultProps} trackedProducts={[makeProduct()]} />
    );
    const deleteBtn = screen.getByTitle(/Remove Tracking/i);
    fireEvent.click(deleteBtn);
    await waitFor(() => {
      expect(extensionAPI.storage.local.set).toHaveBeenCalled();
    });
  });

  test('sync button calls runtime.sendMessage', async () => {
    render(
      <ProductList {...defaultProps} trackedProducts={[makeProduct()]} />
    );
    fireEvent.click(screen.getByTitle(/Sync Price Updates/i));
    await waitFor(() => {
      expect(extensionAPI.runtime.sendMessage).toHaveBeenCalledWith(
        { action: 'REFRESH_TRACKED_PRICES' },
        expect.any(Function)
      );
    });
  });

  test('renders export CSV button when products exist', () => {
    render(
      <ProductList {...defaultProps} trackedProducts={[makeProduct()]} />
    );
    expect(screen.getByTitle(/Export to CSV/i)).toBeInTheDocument();
  });

  test('does not show search/sort/export when list is empty', () => {
    render(<ProductList {...defaultProps} trackedProducts={[]} />);
    expect(screen.queryByPlaceholderText(/Search/i)).not.toBeInTheDocument();
    expect(screen.queryByTitle(/Export/i)).not.toBeInTheDocument();
  });
});
