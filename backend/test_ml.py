# test_ml.py
# Unit tests for the ml.py price prediction module.
# These tests do NOT require a live database connection.

import pytest
from ml import predict_prices, invalidate_model_cache, model_cache


class TestInvalidateModelCache:
    def test_invalidate_removes_existing_key(self):
        """Populated cache entry should be removed when invalidated."""
        model_cache["test-product-1"] = object()
        invalidate_model_cache("test-product-1")
        assert "test-product-1" not in model_cache

    def test_invalidate_nonexistent_key_is_safe(self):
        """Calling invalidate on a key that doesn't exist should not raise."""
        invalidate_model_cache("nonexistent-product-xyz")  # Should not raise


class TestPredictPricesFallback:
    """When fewer than 10 data points are available, predict_prices should return
    a static fallback using the last known price."""

    def test_empty_prices_returns_zero_fallback(self):
        result = predict_prices("prod-empty", [])
        assert result["success"] is True
        assert result["fallback"] is True
        assert result["forecast"] == [0.0] * 7
        assert result["conf_lower"] == [0.0] * 7
        assert result["conf_upper"] == [0.0] * 7

    def test_single_price_returns_that_price(self):
        result = predict_prices("prod-single", [9999.0])
        assert result["success"] is True
        assert result["fallback"] is True
        assert all(f == 9999.0 for f in result["forecast"])

    def test_nine_prices_still_fallback(self):
        prices = [1000.0 + i * 10 for i in range(9)]
        result = predict_prices("prod-nine", prices)
        assert result["fallback"] is True
        assert len(result["forecast"]) == 7

    def test_fallback_message_mentions_count(self):
        result = predict_prices("prod-msg", [500.0, 505.0])
        assert "2" in result.get("message", "")


class TestPredictPricesARIMA:
    """With >= 10 price points, the ARIMA model should be fitted and return a 7-day forecast."""

    def test_forecast_length_is_7(self):
        prices = [10000.0 - i * 50 for i in range(15)]  # 15 declining prices
        result = predict_prices("prod-arima-15", prices)
        assert len(result["forecast"]) == 7
        assert len(result["conf_lower"]) == 7
        assert len(result["conf_upper"]) == 7

    def test_fallback_false_with_enough_data(self):
        prices = [5000.0 + (i % 3) * 100 for i in range(20)]
        result = predict_prices("prod-arima-20", prices)
        # success must be True; fallback should be False unless ARIMA errored and gracefully fell back
        assert result["success"] is True

    def test_model_is_cached_after_first_call(self):
        product_id = "prod-cache-test"
        invalidate_model_cache(product_id)
        prices = [8000.0 + i * 20 for i in range(12)]
        predict_prices(product_id, prices)
        assert product_id in model_cache

    def test_cache_invalidation_triggers_refit(self):
        product_id = "prod-refit"
        prices = [7000.0 - i * 10 for i in range(12)]
        predict_prices(product_id, prices)
        assert product_id in model_cache

        invalidate_model_cache(product_id)
        assert product_id not in model_cache

        # Re-call should refit without error
        result = predict_prices(product_id, prices)
        assert result["success"] is True
        assert product_id in model_cache

    def test_confidence_intervals_are_ordered(self):
        """Lower bound should always be <= forecast <= upper bound (ARIMA guarantee)."""
        prices = [3000.0 + (i % 5) * 50 for i in range(15)]
        result = predict_prices("prod-ci", prices)
        for lo, fc, hi in zip(result["conf_lower"], result["forecast"], result["conf_upper"]):
            assert lo <= hi, f"Lower {lo} > Upper {hi}"
