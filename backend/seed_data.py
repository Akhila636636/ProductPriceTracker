# seed_data.py
# Script to execute supabase_schema.sql and seed the Supabase database with realistic demo data.

import asyncio
import os
import sys
import re
from datetime import datetime, timedelta
from decimal import Decimal
from sqlalchemy.ext.asyncio import create_async_engine
from sqlalchemy import text
from dotenv import load_dotenv

# Load .env variables
load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL")
if not DATABASE_URL:
    print("Error: DATABASE_URL not found in .env file.")
    sys.exit(1)

# Ensure the database URL uses the asyncpg driver
if DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+asyncpg://", 1)

# Clean brackets if the user left placeholder brackets around the password
if ":[" in DATABASE_URL and "]" in DATABASE_URL:
    start_idx = DATABASE_URL.find(":[")
    end_idx = DATABASE_URL.find("]")
    raw_password = DATABASE_URL[start_idx+2:end_idx]
    encoded_password = raw_password.replace("@", "%40")
    DATABASE_URL = DATABASE_URL[:start_idx+1] + encoded_password + DATABASE_URL[end_idx+1:]
elif "@" in DATABASE_URL.split("://")[1].split("@")[0]:
    parts = DATABASE_URL.split("://")
    auth_host = parts[1].split("@")
    auth = auth_host[0]
    host = "@".join(auth_host[1:])
    if ":" in auth:
        user, pwd = auth.split(":", 1)
        encoded_pwd = pwd.replace("@", "%40")
        DATABASE_URL = f"{parts[0]}://{user}:{encoded_pwd}@{host}"

# Setup async engine
engine = create_async_engine(DATABASE_URL, echo=False)

DEMO_PRODUCTS = [
    {
        "name": "OnePlus 12 (Flowy Emerald, 16GB RAM, 512GB Storage)",
        "url": "https://www.amazon.in/dp/B0CX9YL7B1",
        "image_url": "https://m.media-amazon.com/images/I/71XN5L+i+AL._SX679_.jpg",
        "marketplace": "Amazon India",
        "tracked_price": 69999.00,
        "current_price": 65999.00,
        "target_price": 66000.00,
        "history": [
            (14, 69999.00), (13, 69999.00), (12, 69499.00), (11, 69499.00),
            (10, 68999.00), (9, 68999.00), (8, 68499.00), (7, 67999.00),
            (6, 67999.00), (5, 67499.00), (4, 66999.00), (3, 66499.00),
            (2, 65999.00), (1, 65999.00), (0, 65999.00)
        ]
    },
    {
        "name": "Apple iPad (10.2-inch, Wi-Fi, 64GB) - Space Grey",
        "url": "https://www.amazon.in/dp/B09G9FPHP6",
        "image_url": "https://m.media-amazon.com/images/I/61NGnpjoRDL._SX679_.jpg",
        "marketplace": "Amazon India",
        "tracked_price": 32900.00,
        "current_price": 28900.00,
        "target_price": 29000.00,
        "history": [
            (14, 32900.00), (13, 32900.00), (12, 32400.00), (11, 31900.00),
            (10, 31900.00), (9, 30900.00), (8, 30900.00), (7, 29900.00),
            (6, 29900.00), (5, 29400.00), (4, 28900.00), (3, 28900.00),
            (2, 28900.00), (1, 28900.00), (0, 28900.00)
        ]
    },
    {
        "name": "Sony WH-1000XM4 Noise Cancelling Wireless Headphones",
        "url": "https://www.amazon.in/dp/B08C56G2Y8",
        "image_url": "https://m.media-amazon.com/images/I/71o8Q5h5VUL._SX522_.jpg",
        "marketplace": "Amazon India",
        "tracked_price": 24990.00,
        "current_price": 19990.00,
        "target_price": 20000.00,
        "history": [
            (14, 24990.00), (12, 23990.00), (10, 22990.00), (8, 22490.00),
            (6, 21990.00), (4, 20990.00), (2, 19990.00), (0, 19990.00)
        ]
    }
]

def parse_sql_file(filepath):
    """
    Parses a SQL file into individual statements, handling PostgreSQL dollar-quoted functions.
    """
    with open(filepath, 'r', encoding='utf-8') as f:
        content = f.read()
    
    # Remove single line SQL comments
    content = re.sub(r'--.*', '', content)
    
    # We want to split statements by semicolon, but NOT when inside $$ function definitions.
    # A simple way is to match statements using regex or parse dollar-quotes.
    statements = []
    current_stmt = []
    in_dollar_quote = False
    
    lines = content.split('\n')
    for line in lines:
        stripped = line.strip()
        if not stripped:
            continue
        
        # Check for dollar quotes (e.g., $$)
        if '$$' in line:
            # Simple toggle for basic function blocks
            in_dollar_quote = not in_dollar_quote
            
        current_stmt.append(line)
        
        # If we see a semicolon and are not in a function block, end statement
        if ';' in line and not in_dollar_quote:
            # Check if semicolon is at end of line (ignoring spaces)
            if stripped.endswith(';'):
                statements.append('\n'.join(current_stmt))
                current_stmt = []
                
    if current_stmt and ''.join(current_stmt).strip():
        statements.append('\n'.join(current_stmt))
        
    return [s.strip() for s in statements if s.strip()]

async def seed():
    # Constant UUID for demo user
    demo_user_id = "00000000-0000-0000-0000-000000000001"
    demo_email = "demo_user@example.com"
    
    # 1. Execute supabase_schema.sql
    schema_path = os.path.join(os.path.dirname(os.path.dirname(__file__)), "supabase_schema.sql")
    if not os.path.exists(schema_path):
        print(f"Error: Schema file not found at {schema_path}")
        sys.exit(1)
        
    print(f"Parsing schema from {schema_path}...")
    sql_statements = parse_sql_file(schema_path)
    print(f"Found {len(sql_statements)} statements to execute.")
    
    async with engine.begin() as conn:
        print("Executing SQL schema to build tables...")
        for stmt in sql_statements:
            try:
                # We skip CREATE TRIGGER or similar blocks if they already exist, but standard practice is execute.
                # If statements have IF NOT EXISTS or OR REPLACE, they will be safe.
                # If a statement fails, print warning and continue.
                await conn.execute(text(stmt))
            except Exception as e:
                # Some policies/triggers might already exist and error if not using OR REPLACE
                print(f"Warning/Info: Skipping or errored statement: {str(e)[:120]}...")

    # 2. Seed data
    async with engine.begin() as conn:
        print("Checking if demo user and profile exist...")
        
        # Add record to auth.users if not exists
        try:
            check_user = await conn.execute(
                text("SELECT id FROM auth.users WHERE id = :id"),
                {"id": demo_user_id}
            )
            if not check_user.fetchone():
                print("Seeding dummy auth user...")
                await conn.execute(
                    text("""
                        INSERT INTO auth.users (id, email, raw_app_meta_data, raw_user_meta_data, aud, role)
                        VALUES (:id, :email, '{}', '{}', 'authenticated', 'authenticated')
                    """),
                    {"id": demo_user_id, "email": demo_email}
                )
        except Exception as ex:
            print(f"Note: Could not insert directly into auth.users (likely due to permission/schemas): {ex}")
            print("Attempting to insert into public.profiles directly.")

        # Add profile record
        check_profile = await conn.execute(
            text("SELECT id FROM public.profiles WHERE id = :id"),
            {"id": demo_user_id}
        )
        if not check_profile.fetchone():
            print("Seeding profile...")
            try:
                await conn.execute(
                    text("INSERT INTO public.profiles (id, email) VALUES (:id, :email) ON CONFLICT DO NOTHING"),
                    {"id": demo_user_id, "email": demo_email}
                )
            except Exception as e:
                print(f"Profile insert error/warning: {e}")

        # Clear existing tracked items for this demo user to allow fresh seed
        print("Clearing existing demo products...")
        await conn.execute(
            text("DELETE FROM public.tracked_products WHERE user_id = :user_id"),
            {"user_id": demo_user_id}
        )

        # Insert products & price history
        for dp in DEMO_PRODUCTS:
            print(f"Seeding product: {dp['name']}")
            res = await conn.execute(
                text("""
                    INSERT INTO public.tracked_products 
                    (user_id, name, url, image_url, marketplace, tracked_price, current_price, target_price)
                    VALUES (:user_id, :name, :url, :image_url, :marketplace, :tracked_price, :current_price, :target_price)
                    RETURNING id
                """),
                {
                    "user_id": demo_user_id,
                    "name": dp["name"],
                    "url": dp["url"],
                    "image_url": dp["image_url"],
                    "marketplace": dp["marketplace"],
                    "tracked_price": Decimal(str(dp["tracked_price"])),
                    "current_price": Decimal(str(dp["current_price"])),
                    "target_price": Decimal(str(dp["target_price"])) if dp["target_price"] else None
                }
            )
            product_id = res.fetchone().id
            
            # Insert price history
            for day_ago, price in dp["history"]:
                recorded_time = datetime.now() - timedelta(days=day_ago)
                await conn.execute(
                    text("""
                        INSERT INTO public.price_history (product_id, price, recorded_at)
                        VALUES (:product_id, :price, :recorded_at)
                    """),
                    {
                        "product_id": product_id,
                        "price": Decimal(str(price)),
                        "recorded_at": recorded_time
                    }
                )

    print("\nSuccessfully seeded Supabase database with demo products and price history!")
    print(f"Demo User ID: {demo_user_id}")

if __name__ == "__main__":
    asyncio.run(seed())
