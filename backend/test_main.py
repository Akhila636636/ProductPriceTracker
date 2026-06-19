# test_main.py
# Integration tests for FastAPI endpoints using httpx.AsyncClient.
# Database sessions are fully mocked — no live Supabase connection needed.

import pytest
import uuid
from unittest.mock import AsyncMock, MagicMock, patch
from httpx import AsyncClient, ASGITransport
from decimal import Decimal
from datetime import datetime

from main import app
from db import get_db


# ─── Helper: Build a realistic fake DB row ─────────────────────────────────────
def make_fake_product(
    product_id=None,
    user_id=None,
    name="Test Product",
    url="https://www.amazon.in/dp/B0TEST00001",
    price=9999.00,
    target_price=None,
):
    product_id = product_id or str(uuid.uuid4())
    user_id = user_id or str(uuid.uuid4())
    row = MagicMock()
    row.id = product_id
    row.user_id = user_id
    row.name = name
    row.url = url
    row.image_url = "https://example.com/img.jpg"
    row.marketplace = "Amazon India"
    row.tracked_price = Decimal(str(price))
    row.current_price = Decimal(str(price))
    row.target_price = Decimal(str(target_price)) if target_price else None
    row.created_at = datetime(2026, 1, 1, 12, 0, 0)
    row.last_checked_at = datetime(2026, 1, 1, 12, 0, 0)
    return row


def make_fake_history_row(product_id, price=9999.00):
    row = MagicMock()
    row.id = str(uuid.uuid4())
    row.product_id = product_id
    row.price = Decimal(str(price))
    row.recorded_at = datetime(2026, 6, 1, 10, 0, 0)
    return row


# ─── Mock DB session fixture ────────────────────────────────────────────────────
@pytest.fixture
def mock_db():
    """Returns a fully-mocked AsyncSession with configurable return values."""
    db = AsyncMock()
    db.execute = AsyncMock()
    db.commit = AsyncMock()
    db.rollback = AsyncMock()
    return db


@pytest.fixture
def override_db(mock_db):
    """Overrides FastAPI get_db dependency with the mock."""
    async def _get_db_override():
        yield mock_db
    app.dependency_overrides[get_db] = _get_db_override
    yield mock_db
    app.dependency_overrides.clear()


@pytest.fixture
def async_client(override_db):
    return AsyncClient(transport=ASGITransport(app=app), base_url="http://testserver")


# ─── Test: GET /health ──────────────────────────────────────────────────────────
class TestHealth:
    @pytest.mark.asyncio
    async def test_health_returns_ok(self, async_client):
        async with async_client as client:
            resp = await client.get("/health")
        assert resp.status_code == 200
        data = resp.json()
        assert data["status"] == "ok"
        assert "version" in data


# ─── Test: POST /track ──────────────────────────────────────────────────────────
class TestTrackProduct:
    @pytest.mark.asyncio
    async def test_track_new_product_returns_201(self, async_client, override_db):
        fake = make_fake_product()
        # Simulate: no existing product, profile exists, insert returns new row, history insert
        override_db.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=None)),   # check exists
            MagicMock(fetchone=MagicMock(return_value=MagicMock())),  # check profile
            MagicMock(fetchone=MagicMock(return_value=fake)),   # insert product
            MagicMock(),                                         # insert history
        ]
        async with async_client as client:
            resp = await client.post("/track", json={
                "user_id": str(uuid.uuid4()),
                "name": "Test Product",
                "url": "https://www.amazon.in/dp/B0TEST00001",
                "price": "9999.00",
                "marketplace": "Amazon India"
            })
        assert resp.status_code == 201
        data = resp.json()
        assert data["name"] == "Test Product"
        assert "id" in data

    @pytest.mark.asyncio
    async def test_track_existing_product_returns_existing(self, async_client, override_db):
        """If a user tracks the same URL twice, the existing product should be returned."""
        fake = make_fake_product()
        override_db.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=fake)),  # exists!
        ]
        async with async_client as client:
            resp = await client.post("/track", json={
                "user_id": str(fake.user_id),
                "name": "Test Product",
                "url": "https://www.amazon.in/dp/B0TEST00001",
                "price": "9999.00"
            })
        assert resp.status_code == 201
        data = resp.json()
        assert data["id"] == str(fake.id)

    @pytest.mark.asyncio
    async def test_track_invalid_url_returns_422(self, async_client, override_db):
        async with async_client as client:
            resp = await client.post("/track", json={
                "user_id": str(uuid.uuid4()),
                "name": "Test",
                "url": "not-a-valid-url",
                "price": "100"
            })
        assert resp.status_code == 422  # Pydantic validation error


# ─── Test: POST /price ──────────────────────────────────────────────────────────
class TestUpdatePrice:
    @pytest.mark.asyncio
    async def test_update_price_success(self, async_client, override_db):
        product_id = str(uuid.uuid4())
        hist_row = MagicMock()
        hist_row.id = str(uuid.uuid4())
        hist_row.recorded_at = datetime(2026, 6, 10)

        override_db.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=MagicMock())),  # product exists
            MagicMock(fetchone=MagicMock(return_value=hist_row)),     # insert history
            MagicMock(),                                               # update product
        ]
        async with async_client as client:
            resp = await client.post("/price", json={
                "product_id": product_id,
                "price": "8500.00"
            })
        assert resp.status_code == 200
        data = resp.json()
        assert data["success"] is True

    @pytest.mark.asyncio
    async def test_update_price_product_not_found(self, async_client, override_db):
        override_db.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=None)),  # not found
        ]
        async with async_client as client:
            resp = await client.post("/price", json={
                "product_id": str(uuid.uuid4()),
                "price": "100.00"
            })
        assert resp.status_code == 404


# ─── Test: GET /history/{id} ────────────────────────────────────────────────────
class TestPriceHistory:
    @pytest.mark.asyncio
    async def test_history_returns_list(self, async_client, override_db):
        product_id = str(uuid.uuid4())
        rows = [make_fake_history_row(product_id, price=p) for p in [10000, 9500, 9000]]
        override_db.execute.return_value = MagicMock(fetchall=MagicMock(return_value=rows))

        async with async_client as client:
            resp = await client.get(f"/history/{product_id}")
        assert resp.status_code == 200
        data = resp.json()
        assert len(data) == 3
        assert data[0]["price"] == "10000"

    @pytest.mark.asyncio
    async def test_history_empty_returns_empty_list(self, async_client, override_db):
        override_db.execute.return_value = MagicMock(fetchall=MagicMock(return_value=[]))
        async with async_client as client:
            resp = await client.get(f"/history/{uuid.uuid4()}")
        assert resp.status_code == 200
        assert resp.json() == []


# ─── Test: DELETE /track/{id} ───────────────────────────────────────────────────
class TestDeleteProduct:
    @pytest.mark.asyncio
    async def test_delete_existing_product(self, async_client, override_db):
        product_id = str(uuid.uuid4())
        override_db.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=MagicMock())),  # exists
            MagicMock(),  # delete
        ]
        async with async_client as client:
            resp = await client.delete(f"/track/{product_id}")
        assert resp.status_code == 200
        assert resp.json()["success"] is True

    @pytest.mark.asyncio
    async def test_delete_nonexistent_product_returns_404(self, async_client, override_db):
        override_db.execute.return_value = MagicMock(fetchone=MagicMock(return_value=None))
        async with async_client as client:
            resp = await client.delete(f"/track/{uuid.uuid4()}")
        assert resp.status_code == 404


# ─── Test: GET /predict/{id} ────────────────────────────────────────────────────
class TestPredict:
    @pytest.mark.asyncio
    async def test_predict_fallback_when_insufficient_history(self, async_client, override_db):
        product_id = str(uuid.uuid4())
        rows = [make_fake_history_row(product_id, price=5000.0)]
        override_db.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=MagicMock())),   # exists
            MagicMock(fetchall=MagicMock(return_value=rows)),           # history (1 point)
        ]
        async with async_client as client:
            resp = await client.get(f"/predict/{product_id}")
        assert resp.status_code == 200
        data = resp.json()
        assert data["success"] is True
        assert data["fallback"] is True

    @pytest.mark.asyncio
    async def test_predict_product_not_found(self, async_client, override_db):
        override_db.execute.return_value = MagicMock(fetchone=MagicMock(return_value=None))
        async with async_client as client:
            resp = await client.get(f"/predict/{uuid.uuid4()}")
        assert resp.status_code == 404


# ─── Test: GET /products/{user_id} ──────────────────────────────────────────────
class TestGetUserProducts:
    @pytest.mark.asyncio
    async def test_returns_products_list(self, async_client, override_db):
        user_id = str(uuid.uuid4())
        fakes = [make_fake_product(user_id=user_id) for _ in range(3)]
        override_db.execute.return_value = MagicMock(fetchall=MagicMock(return_value=fakes))

        async with async_client as client:
            resp = await client.get(f"/products/{user_id}")
        assert resp.status_code == 200
        data = resp.json()
        assert len(data) == 3

    @pytest.mark.asyncio
    async def test_returns_empty_list_for_new_user(self, async_client, override_db):
        override_db.execute.return_value = MagicMock(fetchall=MagicMock(return_value=[]))
        async with async_client as client:
            resp = await client.get(f"/products/{uuid.uuid4()}")
        assert resp.status_code == 200
        assert resp.json() == []


# ─── Test: PATCH /track/{id}/target ─────────────────────────────────────────────
class TestSetTargetPrice:
    @pytest.mark.asyncio
    async def test_set_target_price(self, async_client, override_db):
        product_id = str(uuid.uuid4())
        override_db.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=MagicMock())),  # exists
            MagicMock(),  # update
        ]
        async with async_client as client:
            resp = await client.patch(f"/track/{product_id}/target", json={"target_price": "8000.00"})
        assert resp.status_code == 200
        data = resp.json()
        assert data["success"] is True
        assert data["target_price"] == "8000.00"

    @pytest.mark.asyncio
    async def test_clear_target_price(self, async_client, override_db):
        product_id = str(uuid.uuid4())
        override_db.execute.side_effect = [
            MagicMock(fetchone=MagicMock(return_value=MagicMock())),
            MagicMock(),
        ]
        async with async_client as client:
            resp = await client.patch(f"/track/{product_id}/target", json={"target_price": None})
        assert resp.status_code == 200
        data = resp.json()
        assert data["target_price"] is None

    @pytest.mark.asyncio
    async def test_target_price_product_not_found(self, async_client, override_db):
        override_db.execute.return_value = MagicMock(fetchone=MagicMock(return_value=None))
        async with async_client as client:
            resp = await client.patch(f"/track/{uuid.uuid4()}/target", json={"target_price": "5000"})
        assert resp.status_code == 404
