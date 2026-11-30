-- ============================================================================
-- Dryu Photobooth (Sweet Studio Edition) — Supabase PostgreSQL Initial Schema
-- Single-Tenant Deploy-per-Tenant Provisioning Script
-- ============================================================================

-- 1. Sessions Table
CREATE TABLE IF NOT EXISTS public.sessions (
    id TEXT PRIMARY KEY,
    customer_name TEXT,
    status TEXT NOT NULL DEFAULT 'STARTED',
    photos_required INTEGER NOT NULL DEFAULT 3,
    template_id TEXT,
    frame_color TEXT DEFAULT 'cream',
    filter_name TEXT DEFAULT 'original',
    sticker_id TEXT DEFAULT 'sweet_bows',
    ar_preset_id TEXT,
    selected_photo_ids JSONB DEFAULT '[]'::jsonb,
    processed_path TEXT,
    processed_url TEXT,
    gif_path TEXT,
    gif_url TEXT,
    cloud_share_url TEXT,
    started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ,
    error_message TEXT,
    payment_amount INTEGER NOT NULL DEFAULT 0,
    payment_method TEXT NOT NULL DEFAULT 'QRIS',
    payment_status TEXT NOT NULL DEFAULT 'PAID',
    payment_ref TEXT
);

CREATE INDEX IF NOT EXISTS idx_sessions_started_at ON public.sessions (started_at DESC);
CREATE INDEX IF NOT EXISTS idx_sessions_status ON public.sessions (status);

-- 2. Photos Table
CREATE TABLE IF NOT EXISTS public.photos (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    original_path TEXT NOT NULL,
    original_url TEXT,
    processed_path TEXT,
    thumbnail_path TEXT,
    thumbnail_url TEXT,
    preview_url TEXT,
    photo_index INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_photos_session_id ON public.photos (session_id, photo_index ASC);

-- 3. Print Jobs Table
CREATE TABLE IF NOT EXISTS public.print_jobs (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES public.sessions(id) ON DELETE CASCADE,
    photo_id TEXT,
    file_path TEXT NOT NULL,
    copies INTEGER NOT NULL DEFAULT 1,
    status TEXT NOT NULL DEFAULT 'COMPLETED',
    printer_name TEXT,
    error_message TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_print_jobs_session_id ON public.print_jobs (session_id);
CREATE INDEX IF NOT EXISTS idx_print_jobs_created_at ON public.print_jobs (created_at DESC);

-- 4. Booth Settings (Key-Value JSONB for Operator Config)
CREATE TABLE IF NOT EXISTS public.booth_settings (
    key TEXT PRIMARY KEY,
    value_json JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 5. Custom Filter Presets
CREATE TABLE IF NOT EXISTS public.custom_filter_presets (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    brightness DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    contrast DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    saturation DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    temperature DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    tint DOUBLE PRECISION NOT NULL DEFAULT 1.0,
    smoothness DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 6. Settlement Rules (Finance / Profit Sharing)
CREATE TABLE IF NOT EXISTS public.settlement_rules (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    basis TEXT NOT NULL DEFAULT 'PER_PHOTO',       -- 'PER_PHOTO' | 'PER_SETTLEMENT'
    deduction_type TEXT NOT NULL DEFAULT 'FIXED',  -- 'FIXED' | 'PERCENT'
    value DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    min_threshold DOUBLE PRECISION NOT NULL DEFAULT 0.0,
    description TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 7. Payment Transactions (Persistent QRIS / DOKU state for Serverless)
CREATE TABLE IF NOT EXISTS public.payment_transactions (
    transaction_id TEXT PRIMARY KEY,
    invoice_number TEXT UNIQUE,
    amount INTEGER NOT NULL,
    package_name TEXT NOT NULL DEFAULT 'Sweet Studio Photo Session',
    qr_string TEXT,
    nmid TEXT,
    checkout_url TEXT,
    doku_token_id TEXT,
    provider TEXT NOT NULL DEFAULT 'DOKU',
    status TEXT NOT NULL DEFAULT 'PENDING', -- 'PENDING' | 'PAID' | 'FAILED'
    raw_webhook JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    paid_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payment_tx_invoice ON public.payment_transactions (invoice_number);
CREATE INDEX IF NOT EXISTS idx_payment_tx_status ON public.payment_transactions (status);

-- 8. Template Overlays (Custom PNG Frames uploaded via Admin)
CREATE TABLE IF NOT EXISTS public.template_overlays (
    template_id TEXT PRIMARY KEY,
    storage_path TEXT NOT NULL,
    public_url TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Row Level Security (RLS)
-- Backend Vercel Serverless API routes use SUPABASE_SERVICE_ROLE_KEY (bypasses RLS).
-- Public anon clients can read shared sessions/photos/overlays/settings safely.
-- ============================================================================
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.print_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.booth_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.custom_filter_presets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settlement_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.template_overlays ENABLE ROW LEVEL SECURITY;

-- Public read policies for Kiosk & Share Gallery (anon key)
DROP POLICY IF EXISTS "public_read_sessions" ON public.sessions;
CREATE POLICY "public_read_sessions" ON public.sessions FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_photos" ON public.photos;
CREATE POLICY "public_read_photos" ON public.photos FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_booth_settings" ON public.booth_settings;
CREATE POLICY "public_read_booth_settings" ON public.booth_settings FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_custom_filters" ON public.custom_filter_presets;
CREATE POLICY "public_read_custom_filters" ON public.custom_filter_presets FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_template_overlays" ON public.template_overlays;
CREATE POLICY "public_read_template_overlays" ON public.template_overlays FOR SELECT USING (true);

DROP POLICY IF EXISTS "public_read_payment_status" ON public.payment_transactions;
CREATE POLICY "public_read_payment_status" ON public.payment_transactions FOR SELECT USING (true);

-- Enable Supabase Realtime for live Kiosk synchronization
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND tablename = 'sessions'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.sessions;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND tablename = 'booth_settings'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.booth_settings;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime' AND tablename = 'payment_transactions'
    ) THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.payment_transactions;
    END IF;
END $$;
