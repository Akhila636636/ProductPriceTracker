# ml.py
# Price prediction module using ARIMA (pmdarima) for time-series forecasting.

import logging
from typing import List, Dict, Any
import numpy as np
import pmdarima as pm

# Configure logging
logger = logging.getLogger("price_tracker_ml")

# In-memory cache to store trained auto_arima model objects
# Keys are product_ids (UUID strings) and values are pmdarima model objects
model_cache: Dict[str, Any] = {}

def invalidate_model_cache(product_id: str) -> None:
    """
    Clears the trained model cache for a product.
    Should be called when a new price point is recorded for the product.
    """
    if product_id in model_cache:
        del model_cache[product_id]
        logger.info(f"Invalidated ML model cache for product: {product_id}")

def predict_prices(product_id: str, prices: List[float]) -> Dict[str, Any]:
    """
    Fits an ARIMA model on historical prices and forecasts the next 7 days.
    
    Requirements:
    - Minimum 10 data points. If less, returns the last known price as fallback.
    - Uses auto_arima to select order (p, d, q).
    - Returns forecast and 95% confidence intervals.
    """
    # Fallback condition: require at least 10 data points for statistical relevance
    if len(prices) < 10:
        last_price = prices[-1] if len(prices) > 0 else 0.0
        # Return static predictions representing the last known price
        forecast = [last_price] * 7
        conf_lower = [last_price] * 7
        conf_upper = [last_price] * 7
        return {
            "success": True,
            "fallback": True,
            "forecast": forecast,
            "conf_lower": conf_lower,
            "conf_upper": conf_upper,
            "message": f"Fewer than 10 price points (count: {len(prices)}). Returned last known price as fallback."
        }

    try:
        # Check if model is already cached
        if product_id in model_cache:
            logger.info(f"Retrieving cached ARIMA model for product: {product_id}")
            model = model_cache[product_id]
        else:
            logger.info(f"Fitting new ARIMA model for product: {product_id} with {len(prices)} price points.")
            # Convert decimal or strings to raw numpy float array
            y = np.array(prices, dtype=float)
            
            # auto_arima automatically searches (p, d, q) parameters by minimizing AIC
            model = pm.auto_arima(
                y,
                start_p=0, max_p=3,
                start_q=0, max_q=3,
                d=None,           # auto-detect differencing order (stationarity)
                seasonal=False,   # standard retail prices do not exhibit calendar seasonality
                stepwise=True,    # fast stepwise selection algorithm
                error_action="ignore",
                suppress_warnings=True
            )
            model_cache[product_id] = model

        # Forecast the next 7 periods (days) with 95% confidence interval (alpha=0.05)
        forecast, conf_int = model.predict(n_periods=7, return_conf_int=True, alpha=0.05)
        
        # Format the arrays into lists of floats for JSON serialization
        return {
            "success": True,
            "fallback": False,
            "forecast": [float(f) for f in forecast],
            "conf_lower": [float(c) for c in conf_int[:, 0]],
            "conf_upper": [float(c) for c in conf_int[:, 1]],
            "message": f"Forecast generated successfully using ARIMA model order {model.order}."
        }

    except Exception as e:
        logger.error(f"ARIMA training failed for product {product_id}: {str(e)}")
        last_price = prices[-1] if len(prices) > 0 else 0.0
        return {
            "success": False,
            "fallback": True,
            "forecast": [last_price] * 7,
            "conf_lower": [last_price] * 7,
            "conf_upper": [last_price] * 7,
            "error": f"Model fitting failed: {str(e)}"
        }
