-- ============================================================================
-- Dryu Photobooth Cloud V2 — Google Drive 5 TB Storage & Supabase Auth Schema
-- Non-destructive migration extending existing tables and adding Drive tables
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Supabase Auth User Roles (RBAC for Admin & Booth Operator)
CREATE TABLE IF NOT EXISTS public.user_roles (
    user_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('admin', 'user')),
    display_name TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Registered Booth Devices (Mini PCs / Local Camera Servers)
CREATE TABLE IF NOT EXISTS public.devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    api_key_hash TEXT NOT NULL,
    api_key_prefix TEXT NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    retention_days INTEGER NOT NULL DEFAULT 7,
    last_seen_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_devices_code ON public.devices (device_code);
CREATE INDEX IF NOT EXISTS idx_devices_active ON public.devices (is_active);

-- 3. Storage Integrations (Server-side only: Encrypted OAuth Tokens)
CREATE TABLE IF NOT EXISTS public.storage_integrations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider TEXT NOT NULL UNIQUE DEFAULT 'google_drive',
    account_email TEXT,
    encrypted_access_token TEXT,
    encrypted_refresh_token TEXT,
    token_expires_at TIMESTAMPTZ,
    connection_status TEXT NOT NULL DEFAULT 'disconnected'
        CHECK (connection_status IN ('connected', 'disconnected', 'expired', 'revoked', 'error')),
    root_folder_id TEXT,
    last_error TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 4. Google Drive Folder Hierarchy Cache (Idempotent folder lookup by ID)
CREATE TABLE IF NOT EXISTS public.storage_folders (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_id UUID REFERENCES public.devices(id) ON DELETE CASCADE,
    folder_type TEXT NOT NULL,
    folder_key TEXT NOT NULL UNIQUE,
    folder_name TEXT NOT NULL,
    google_drive_folder_id TEXT NOT NULL,
    parent_folder_id TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_storage_folders_device ON public.storage_folders (device_id, folder_type);
CREATE INDEX IF NOT EXISTS idx_storage_folders_drive_id ON public.storage_folders (google_drive_folder_id);

-- 5. Extend Sessions with Device Relationship & Private Gallery Token
ALTER TABLE public.sessions
    ADD COLUMN IF NOT EXISTS device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS gallery_access_token TEXT;

CREATE INDEX IF NOT EXISTS idx_sessions_device_id ON public.sessions (device_id);

-- 6. Extend Photos with Google Drive Storage Metadata
ALTER TABLE public.photos
    ADD COLUMN IF NOT EXISTS device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS storage_provider TEXT NOT NULL DEFAULT 'supabase',
    ADD COLUMN IF NOT EXISTS storage_file_id TEXT,
    ADD COLUMN IF NOT EXISTS storage_folder_id TEXT,
    ADD COLUMN IF NOT EXISTS original_filename TEXT,
    ADD COLUMN IF NOT EXISTS file_size BIGINT,
    ADD COLUMN IF NOT EXISTS mime_type TEXT DEFAULT 'image/jpeg',
    ADD COLUMN IF NOT EXISTS photo_type TEXT DEFAULT 'original',
    ADD COLUMN IF NOT EXISTS upload_status TEXT NOT NULL DEFAULT 'completed',
    ADD COLUMN IF NOT EXISTS uploaded_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_photos_device_id ON public.photos (device_id);
CREATE INDEX IF NOT EXISTS idx_photos_upload_status ON public.photos (upload_status);
CREATE INDEX IF NOT EXISTS idx_photos_photo_type ON public.photos (photo_type);
CREATE INDEX IF NOT EXISTS idx_photos_drive_file_id ON public.photos (storage_file_id);

-- 7. Upload Jobs Queue Tracking
CREATE TABLE IF NOT EXISTS public.upload_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    photo_id TEXT NOT NULL REFERENCES public.photos(id) ON DELETE CASCADE,
    device_id UUID REFERENCES public.devices(id) ON DELETE SET NULL,
    idempotency_key TEXT UNIQUE NOT NULL,
    upload_status TEXT NOT NULL DEFAULT 'pending'
        CHECK (upload_status IN ('pending', 'uploading', 'completed', 'failed')),
    upload_progress INTEGER NOT NULL DEFAULT 0,
    retry_count INTEGER NOT NULL DEFAULT 0,
    error_message TEXT,
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_upload_jobs_status ON public.upload_jobs (upload_status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_upload_jobs_photo_id ON public.upload_jobs (photo_id);
CREATE INDEX IF NOT EXISTS idx_upload_jobs_device_id ON public.upload_jobs (device_id);

-- 8. Upload Event Logs
CREATE TABLE IF NOT EXISTS public.upload_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    upload_job_id UUID NOT NULL REFERENCES public.upload_jobs(id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    message TEXT NOT NULL,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_upload_logs_job_id ON public.upload_logs (upload_job_id, created_at DESC);

-- 9. Security Audit Logs
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id TEXT,
    actor_role TEXT,
    action TEXT NOT NULL,
    target_type TEXT,
    target_id TEXT,
    ip_address TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON public.audit_logs (created_at DESC);

-- ============================================================================
-- Row Level Security (Strict server-side isolation)
-- Sensitive tables have NO public/anon policies (only service_role accesses them).
-- ============================================================================
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_integrations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storage_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upload_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.upload_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Remove public anonymous read on photos so customer gallery stays private behind backend token verification
DROP POLICY IF EXISTS "public_read_photos" ON public.photos;

-- Allow authenticated user to read their own role only
DROP POLICY IF EXISTS "read_own_user_role" ON public.user_roles;
CREATE POLICY "read_own_user_role"
ON public.user_roles FOR SELECT
USING (auth.uid() = user_id);
