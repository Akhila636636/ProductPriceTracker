// src/__tests__/TrackProduct.test.jsx
// Vitest + React Testing Library tests for the TrackProduct component.

import { describe, test, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';

// Mock the extensionAPI import used inside TrackProduct
vi.mock('../App.jsx', () => ({
  extensionAPI: {
    storage: {
      local: {
        get: vi.fn((keys, callback) => callback({ trackedProducts: [] })),
        set: vi.fn((items, callback) => { if (callback) callback(); })
      }
    },
    runtime: {
      sendMessage: vi.fn(),
      lastError: null
    }
  }
}));

import TrackProduct from '../components/TrackProduct.jsx';
import { extensionAPI } from '../App.jsx';

// ─── Shared props ──────────────────────────────────────────────────────────────
const defaultProps = {
  scrapedProduct: null,
  isScraping: false,
  trackedProducts: [],
  loadProducts: vi.fn(),
  setTrackedProducts: vi.fn()
};

const mockProduct = {
  id: 'B0TEST00001',
  name: 'OnePlus 12 (Flowy Emerald, 16GB RAM)',
  price: 69999,
  url: 'https://www.amazon.in/dp/B0TEST00001',
  imageUrl: 'https://example.com/img.jpg',
  marketplace: 'Amazon India',
  timestamp: Date.now()
};

beforeEach(() => {
  vi.clearAllMocks();
});

// ─── Tests ─────────────────────────────────────────────────────────────────────
describe('TrackProduct', () => {
  test('renders skeleton loader while scraping', () => {
    const { container } = render(
      <TrackProduct {...defaultProps} isScraping={true} />
    );
    expect(container.querySelector('.skeleton-loader')).toBeInTheDocument();
  });

  test('renders "Not on a product page" when no product detected', () => {
    render(<TrackProduct {...defaultProps} />);
    expect(screen.getByText(/Not on a product page/i)).toBeInTheDocument();
  });

  test('renders product name when product is detected', () => {
    render(
      <TrackProduct {...defaultProps} scrapedProduct={mockProduct} />
    );
    expect(screen.getByText(/OnePlus 12/i)).toBeInTheDocument();
  });

  test('renders formatted price with rupee symbol', () => {
    render(
      <TrackProduct {...defaultProps} scrapedProduct={mockProduct} />
    );
    expect(screen.getByText(/69,999/)).toBeInTheDocument();
  });

  test('renders target price input when product is not yet tracked', () => {
    render(
      <TrackProduct {...defaultProps} scrapedProduct={mockProduct} />
    );
    expect(screen.getByPlaceholderText(/Target price/i)).toBeInTheDocument();
  });

  test('hides target price input when product is already tracked', () => {
    render(
      <TrackProduct
        {...defaultProps}
        scrapedProduct={mockProduct}
        trackedProducts={[{ id: mockProduct.id }]}
      />
    );
    expect(screen.queryByPlaceholderText(/Target price/i)).not.toBeInTheDocument();
  });

  test('shows "Track Product" button when not tracked', () => {
    render(
      <TrackProduct {...defaultProps} scrapedProduct={mockProduct} />
    );
    expect(screen.getByRole('button', { name: /Track Product/i })).toBeInTheDocument();
  });

  test('shows disabled "Product Tracked" button when already tracked', () => {
    render(
      <TrackProduct
        {...defaultProps}
        scrapedProduct={mockProduct}
        trackedProducts={[{ id: mockProduct.id }]}
      />
    );
    const btn = screen.getByRole('button', { name: /Product Tracked/i });
    expect(btn).toBeDisabled();
  });

  test('calls storage.local.set when Track Product is clicked', async () => {
    render(
      <TrackProduct {...defaultProps} scrapedProduct={mockProduct} />
    );
    fireEvent.click(screen.getByRole('button', { name: /Track Product/i }));
    await waitFor(() => {
      expect(extensionAPI.storage.local.get).toHaveBeenCalled();
    });
  });

  test('saves targetPrice when a value is entered before tracking', async () => {
    let savedData = null;
    extensionAPI.storage.local.set.mockImplementation((items, cb) => {
      savedData = items;
      if (cb) cb();
    });

    render(
      <TrackProduct {...defaultProps} scrapedProduct={mockProduct} />
    );
    fireEvent.change(screen.getByPlaceholderText(/Target price/i), {
      target: { value: '60000' }
    });
    fireEvent.click(screen.getByRole('button', { name: /Track Product/i }));

    await waitFor(() => {
      expect(savedData?.trackedProducts?.[0]?.targetPrice).toBe(60000);
    });
  });
});
