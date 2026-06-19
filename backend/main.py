# main.py
# FastAPI application defining endpoints for the Chrome Price Tracker.

import logging
from typing import List
from fastapi import FastAPI, Depends, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import text

from db import get_db
from models import ProductTrackRequest, PriceUpdateRequest, SetTargetPriceRequest, TrackedProductResponse, PriceHistoryItem, PredictionResponse
from ml import predict_prices, invalidate_model_cache

# Configure logging
logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("price_tracker_backend")

app = FastAPI(
    title="Chrome Price Tracker Backend",
    description="Async FastAPI backend for tracking Amazon prices using Supabase PostgreSQL",
    version="1.0.0"
)

# Enable CORS (Cross-Origin Resource Sharing)
# Critical for Chrome Extensions executing fetch requests to external APIs
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, restrict to your specific chrome-extension://[ID] origin
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ==========================================
# ENDPOINT: POST /track
# ==========================================
@app.post("/track", response_model=TrackedProductResponse, status_code=status.HTTP_201_CREATED)
async def track_product(payload: ProductTrackRequest, db: AsyncSession = Depends(get_db)):
    """
    Tracks a new product page or updates/retrieves an existing one for a user.
    Saves product details and logs the initial price point.
    """
    try:
        # Check if this user is already tracking this product URL
        query_exist = text("""
            SELECT id, user_id, name, url, image_url, marketplace, tracked_price, current_price, target_price, created_at, last_checked_at
            FROM public.tracked_products 
            WHERE user_id = :user_id AND url = :url
        """)
        result = await db.execute(query_exist, {"user_id": payload.user_id, "url": payload.url})
        existing_product = result.fetchone()

        if existing_product:
            logger.info(f"Product already tracked for user: {payload.user_id}")
            return TrackedProductResponse(
                id=str(existing_product.id),
                user_id=str(existing_product.user_id),
                name=existing_product.name,
                url=existing_product.url,
                image_url=existing_product.image_url,
                marketplace=existing_product.marketplace,
                tracked_price=existing_product.tracked_price,
                current_price=existing_product.current_price,
                target_price=existing_product.target_price,
                created_at=existing_product.created_at,
                last_checked_at=existing_product.last_checked_at
            )

        # Ensure profile exists in Profiles table (Supabase handles it via triggers, but safe to verify)
        query_profile = text("SELECT id FROM public.profiles WHERE id = :user_id")
        profile_res = await db.execute(query_profile, {"user_id": payload.user_id})
        if not profile_res.fetchone():
            # Create a fallback profile record to satisfy foreign key constraints in test environments
            insert_profile = text("INSERT INTO public.profiles (id, email) VALUES (:user_id, :email)")
            await db.execute(insert_profile, {"user_id": payload.user_id, "email": "sync_user@example.com"})

        # Insert new tracked product
        insert_product = text("""
            INSERT INTO public.tracked_products 
            (user_id, name, url, image_url, marketplace, tracked_price, current_price, target_price) 
            VALUES (:user_id, :name, :url, :image_url, :marketplace, :price, :price, NULL)
            RETURNING id, user_id, name, url, image_url, marketplace, tracked_price, current_price, target_price, created_at, last_checked_at
        """)
        
        insert_res = await db.execute(insert_product, {
            "user_id": payload.user_id,
            "name": payload.name,
            "url": str(payload.url),  # AnyHttpUrl serialises to a Url object; coerce to str for DB
            "image_url": payload.image_url,
            "marketplace": payload.marketplace,
            "price": payload.price
        })
        new_prod = insert_res.fetchone()
        
        # Save initial price history entry
        insert_history = text("""
            INSERT INTO public.price_history (product_id, price)
            VALUES (:product_id, :price)
        """)
        await db.execute(insert_history, {"product_id": new_prod.id, "price": payload.price})
        
        # Commit transactional changes
        await db.commit()
        logger.info(f"Successfully tracked new product: {new_prod.id} for user {payload.user_id}")

        return TrackedProductResponse(
            id=str(new_prod.id),
            user_id=str(new_prod.user_id),
            name=new_prod.name,
            url=new_prod.url,
            image_url=new_prod.image_url,
            marketplace=new_prod.marketplace,
            tracked_price=new_prod.tracked_price,
            current_price=new_prod.current_price,
            target_price=new_prod.target_price,
            created_at=new_prod.created_at,
            last_checked_at=new_prod.last_checked_at
        )
        
    except Exception as e:
        await db.rollback()
        logger.error(f"Error tracking product: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to track product: {str(e)}"
        )

# ==========================================
# ENDPOINT: POST /price
# ==========================================
@app.post("/price", status_code=status.HTTP_200_OK)
async def update_product_price(payload: PriceUpdateRequest, db: AsyncSession = Depends(get_db)):
    """
    Records a new price reading for a tracked product and updates the parent product record.
    """
    try:
        # Check if the product exists
        query_prod = text("SELECT id FROM public.tracked_products WHERE id = :product_id")
        result = await db.execute(query_prod, {"product_id": payload.product_id})
        if not result.fetchone():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Tracked product with ID {payload.product_id} not found."
            )

        # 1. Log the new price history row
        query_log = text("""
            INSERT INTO public.price_history (product_id, price)
            VALUES (:product_id, :price)
            RETURNING id, recorded_at
        """)
        log_res = await db.execute(query_log, {"product_id": payload.product_id, "price": payload.price})
        history_row = log_res.fetchone()

        # 2. Update the tracked product current price
        query_update = text("""
            UPDATE public.tracked_products 
            SET current_price = :price, last_checked_at = now() 
            WHERE id = :product_id
        """)
        await db.execute(query_update, {"product_id": payload.product_id, "price": payload.price})

        # Invalidate the cached ML model for this product since a new price point was added
        invalidate_model_cache(payload.product_id)

        await db.commit()
        logger.info(f"Price updated successfully for product: {payload.product_id}")

        return {
            "success": True,
            "message": "Price history recorded and product updated.",
            "history_id": str(history_row.id),
            "recorded_at": history_row.recorded_at
        }

    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        logger.error(f"Error logging price update: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to record price update: {str(e)}"
        )

# ==========================================
# ENDPOINT: GET /history/{id}
# ==========================================
@app.get("/history/{id}", response_model=List[PriceHistoryItem])
async def get_price_history(id: str, db: AsyncSession = Depends(get_db)):
    """
    Fetches the chronological list of all price readings recorded for a specific product.
    """
    try:
        query = text("""
            SELECT id, product_id, price, recorded_at 
            FROM public.price_history 
            WHERE product_id = :product_id 
            ORDER BY recorded_at ASC
        """)
        result = await db.execute(query, {"product_id": id})
        rows = result.fetchall()

        history = []
        for r in rows:
            history.append(PriceHistoryItem(
                id=str(r.id),
                product_id=str(r.product_id),
                price=r.price,
                recorded_at=r.recorded_at
            ))

        return history

    except Exception as e:
        logger.error(f"Error fetching history: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch price history: {str(e)}"
        )

# ==========================================
# ENDPOINT: DELETE /track/{id}
# ==========================================
@app.delete("/track/{id}", status_code=status.HTTP_200_OK)
async def delete_tracked_product(id: str, db: AsyncSession = Depends(get_db)):
    """
    Stops tracking a product and deletes it from tracked_products.
    Cascading deletes automatically clear linked price history entries.
    """
    try:
        # Check if the product exists
        query_prod = text("SELECT id FROM public.tracked_products WHERE id = :id")
        result = await db.execute(query_prod, {"id": id})
        if not result.fetchone():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Tracked product with ID {id} not found."
            )

        # Perform deletion
        query_delete = text("DELETE FROM public.tracked_products WHERE id = :id")
        await db.execute(query_delete, {"id": id})
        await db.commit()
        
        logger.info(f"Product {id} and history deleted successfully.")
        return {
            "success": True,
            "message": f"Successfully deleted product {id} and all its tracking data."
        }

    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        logger.error(f"Error deleting product tracking: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to delete product tracking: {str(e)}"
        )

# ==========================================
# ENDPOINT: GET /predict/{id}
# ==========================================
@app.get("/predict/{id}", response_model=PredictionResponse)
async def predict_product_price(id: str, db: AsyncSession = Depends(get_db)):
    """
    Retrieves chronological price history for a product and forecasts the next 7 days using ARIMA.
    """
    try:
        # 1. Check if the product exists
        query_prod = text("SELECT id FROM public.tracked_products WHERE id = :id")
        result = await db.execute(query_prod, {"id": id})
        if not result.fetchone():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Tracked product with ID {id} not found."
            )

        # 2. Fetch the price history ordered by recorded_at ASC
        query_history = text("""
            SELECT price 
            FROM public.price_history 
            WHERE product_id = :product_id 
            ORDER BY recorded_at ASC
        """)
        history_res = await db.execute(query_history, {"product_id": id})
        rows = history_res.fetchall()

        # Convert Decimal values from database to standard python floats for NumPy/ARIMA processing
        prices = [float(row.price) for row in rows]

        # 3. Fit ARIMA / retrieve forecast
        forecast_data = predict_prices(id, prices)
        
        # If execution fails internal to the ML module, return a 500
        if not forecast_data["success"] and forecast_data.get("error"):
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail=forecast_data["error"]
            )

        return PredictionResponse(
            success=forecast_data["success"],
            fallback=forecast_data["fallback"],
            forecast=forecast_data["forecast"],
            conf_lower=forecast_data["conf_lower"],
            conf_upper=forecast_data["conf_upper"],
            message=forecast_data.get("message")
        )

    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error executing price forecasting for product {id}: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate price prediction: {str(e)}"
        )

# ==========================================
# ENDPOINT: GET /health
# ==========================================
@app.get("/health", status_code=status.HTTP_200_OK)
async def health_check():
    """
    Lightweight health check endpoint for uptime monitoring / load balancers.
    """
    return {"status": "ok", "service": "price_tracker_backend", "version": app.version}


# ==========================================
# ENDPOINT: GET /products/{user_id}
# ==========================================
@app.get("/products/{user_id}", response_model=List[TrackedProductResponse])
async def get_user_products(user_id: str, db: AsyncSession = Depends(get_db)):
    """
    Fetches all tracked products belonging to a specific user, ordered by most recently created.
    """
    try:
        query = text("""
            SELECT id, user_id, name, url, image_url, marketplace,
                   tracked_price, current_price, target_price, created_at, last_checked_at
            FROM public.tracked_products
            WHERE user_id = :user_id
            ORDER BY created_at DESC
        """)
        result = await db.execute(query, {"user_id": user_id})
        rows = result.fetchall()

        return [
            TrackedProductResponse(
                id=str(r.id),
                user_id=str(r.user_id),
                name=r.name,
                url=r.url,
                image_url=r.image_url,
                marketplace=r.marketplace,
                tracked_price=r.tracked_price,
                current_price=r.current_price,
                target_price=r.target_price,
                created_at=r.created_at,
                last_checked_at=r.last_checked_at
            )
            for r in rows
        ]

    except Exception as e:
        logger.error(f"Error fetching products for user {user_id}: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to fetch products: {str(e)}"
        )


# ==========================================
# ENDPOINT: PATCH /track/{id}/target
# ==========================================
@app.patch("/track/{id}/target", status_code=status.HTTP_200_OK)
async def set_target_price(id: str, payload: SetTargetPriceRequest, db: AsyncSession = Depends(get_db)):
    """
    Sets or clears the target price for a tracked product.
    When the current price falls at or below the target price, the extension will fire an alert notification.
    Pass target_price: null to clear the target.
    """
    try:
        # Verify the product exists
        query_prod = text("SELECT id FROM public.tracked_products WHERE id = :id")
        result = await db.execute(query_prod, {"id": id})
        if not result.fetchone():
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Tracked product with ID {id} not found."
            )

        query_update = text("""
            UPDATE public.tracked_products
            SET target_price = :target_price
            WHERE id = :id
        """)
        await db.execute(query_update, {"id": id, "target_price": payload.target_price})
        await db.commit()

        logger.info(f"Target price updated for product {id}: {payload.target_price}")
        return {
            "success": True,
            "message": f"Target price set to {payload.target_price}" if payload.target_price else "Target price cleared.",
            "product_id": id,
            "target_price": str(payload.target_price) if payload.target_price else None
        }

    except HTTPException:
        raise
    except Exception as e:
        await db.rollback()
        logger.error(f"Error setting target price for product {id}: {str(e)}")
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to set target price: {str(e)}"
        )
