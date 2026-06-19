-- supabase_schema.sql
-- PostgreSQL Schema for the Price Tracker Chrome Extension (Supabase Best Practices)

-- Enable extension for generating UUIDs
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ==========================================
-- 1. PROFILES / USERS TABLE
-- ==========================================
-- Public profile table extending Supabase's auth.users table
CREATE TABLE public.profiles (
    id UUID REFERENCES auth.users(id) ON DELETE CASCADE PRIMARY KEY,
    email TEXT UNIQUE NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now(),
    created_at TIMESTAMPTZ DEFAULT now()
);

-- ==========================================
-- 2. TRACKED PRODUCTS TABLE
-- ==========================================
CREATE TABLE public.tracked_products (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
    name TEXT NOT NULL,
    url TEXT NOT NULL,
    image_url TEXT,
    marketplace TEXT NOT NULL DEFAULT 'Amazon India',
    tracked_price NUMERIC(12, 2) NOT NULL, -- Numeric prevents float rounding issues in currency
    current_price NUMERIC(12, 2) NOT NULL,
    target_price NUMERIC(12, 2), -- Nullable, user's notification threshold
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_checked_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ==========================================
-- 3. PRICE HISTORY TABLE
-- ==========================================
CREATE TABLE public.price_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    product_id UUID REFERENCES public.tracked_products(id) ON DELETE CASCADE NOT NULL,
    price NUMERIC(12, 2) NOT NULL,
    recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ==========================================
-- 4. PERFORMANCE INDEXES
-- ==========================================
-- Indexes to speed up queries linking products to users and historical reports
CREATE INDEX idx_products_user ON public.tracked_products(user_id);
CREATE INDEX idx_price_history_product ON public.price_history(product_id);
CREATE INDEX idx_price_history_recorded ON public.price_history(recorded_at DESC);

-- ==========================================
-- 5. TRIGGER: SYNC SUPABASE AUTH TO PUBLIC.PROFILES
-- ==========================================
-- This function automatically creates a record in public.profiles when a new user signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.profiles (id, email)
    VALUES (NEW.id, NEW.email);
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger execution
CREATE OR REPLACE TRIGGER on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ==========================================
-- 6. ROW LEVEL SECURITY (RLS) POLICIES
-- ==========================================
-- Enable RLS on all tables to keep data private
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tracked_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.price_history ENABLE ROW LEVEL SECURITY;

-- 6.1 PROFILES POLICIES
CREATE POLICY "Users can view their own profile details." 
    ON public.profiles FOR SELECT 
    USING (auth.uid() = id);

CREATE POLICY "Users can update their own profile details." 
    ON public.profiles FOR UPDATE 
    USING (auth.uid() = id);

-- 6.2 TRACKED PRODUCTS POLICIES
CREATE POLICY "Users can view their own tracked products." 
    ON public.tracked_products FOR SELECT 
    USING (auth.uid() = user_id);

CREATE POLICY "Users can add new products to track." 
    ON public.tracked_products FOR INSERT 
    WITH CHECK (auth.uid() = user_id);

CREATE POLICY "Users can update details of their own products." 
    ON public.tracked_products FOR UPDATE 
    USING (auth.uid() = user_id);

CREATE POLICY "Users can remove tracking for their products." 
    ON public.tracked_products FOR DELETE 
    USING (auth.uid() = user_id);

-- 6.3 PRICE HISTORY POLICIES
CREATE POLICY "Users can view price history for their own products." 
    ON public.price_history FOR SELECT 
    USING (
        EXISTS (
            SELECT 1 FROM public.tracked_products p 
            WHERE p.id = price_history.product_id 
            AND p.user_id = auth.uid()
        )
    );

CREATE POLICY "Users can log new price records for their products." 
    ON public.price_history FOR INSERT 
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.tracked_products p 
            WHERE p.id = product_id 
            AND p.user_id = auth.uid()
        )
    );
