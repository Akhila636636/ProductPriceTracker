# db.py
# Database connection and session management for Supabase PostgreSQL.

import os
from sqlalchemy.ext.asyncio import create_async_engine, AsyncSession
from sqlalchemy.orm import sessionmaker
from dotenv import load_dotenv

# Load environment variables from .env file
load_dotenv()

# Retrieve database connection string
# Expected format: postgresql+asyncpg://[user]:[password]@[host]:[port]/[dbname]
DATABASE_URL = os.getenv("DATABASE_URL")

if not DATABASE_URL:
    # Fallback to a standard local PostgreSQL database for development
    DATABASE_URL = "postgresql+asyncpg://postgres:postgres@localhost:5432/postgres"

# Initialize the async engine with pooling configurations
engine = create_async_engine(
    DATABASE_URL,
    pool_pre_ping=True,      # Tests connection liveness on checkout to prevent stale socket errors
    pool_size=10,            # Standard connection pool limit
    max_overflow=10,         # Maximum overflow connections
    echo=False               # Set to True to debug database SQL executions
)

# Create session factory
async_session = sessionmaker(
    engine,
    class_=AsyncSession,
    expire_on_commit=False
)

# FastAPI Dependency to fetch DB session
async def get_db():
    async with async_session() as session:
        try:
            yield session
            # NOTE: Individual endpoints are responsible for calling db.commit().
            # Do NOT commit here to avoid double-commit errors.
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()
