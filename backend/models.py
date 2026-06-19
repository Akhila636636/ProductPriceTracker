# models.py
# Pydantic schemas for the FastAPI Price Tracker backend.

from pydantic import BaseModel, AnyHttpUrl
from typing import Optional, List
from decimal import Decimal
from datetime import datetime

class ProductTrackRequest(BaseModel):
    user_id: str          # UUID of the user's public profile
    name: str
    url: AnyHttpUrl        # Validated URL — rejects malformed strings before DB insertion
    image_url: Optional[str] = None
    marketplace: Optional[str] = "Amazon India"
    price: Decimal         # Decimal prevents float rounding issues in transactions

class PriceUpdateRequest(BaseModel):
    product_id: str
    price: Decimal

class SetTargetPriceRequest(BaseModel):
    target_price: Optional[Decimal] = None  # None to clear the target price

class TrackedProductResponse(BaseModel):
    id: str
    user_id: str
    name: str
    url: str
    image_url: Optional[str]
    marketplace: str
    tracked_price: Decimal
    current_price: Decimal
    target_price: Optional[Decimal]
    created_at: datetime
    last_checked_at: datetime

    class Config:
        from_attributes = True # Compatibility with SQLAlchemy 2.x ORM models if used

class PriceHistoryItem(BaseModel):
    id: str
    product_id: str
    price: Decimal
    recorded_at: datetime

    class Config:
        from_attributes = True

class PredictionResponse(BaseModel):
    success: bool
    fallback: bool
    forecast: List[float]
    conf_lower: List[float]
    conf_upper: List[float]
    message: Optional[str] = None
    error: Optional[str] = None
