-- ============================================================================
-- Supabase Storage Bucket Provisioning
-- Creates public 'photobooth-media' bucket for captures, processed strips,
-- Boomerang GIFs, thumbnails, and custom PNG frame overlays.
-- ============================================================================

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'photobooth-media',
    'photobooth-media',
    true,
    20971520, -- 20 MB per file
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public read policy so /share/[sessionId] and Kiosk can display photos via CDN
DROP POLICY IF EXISTS "Public read photobooth media" ON storage.objects;
CREATE POLICY "Public read photobooth media"
ON storage.objects FOR SELECT
USING (bucket_id = 'photobooth-media');

-- Service role / authenticated uploads
DROP POLICY IF EXISTS "Authenticated upload photobooth media" ON storage.objects;
CREATE POLICY "Authenticated upload photobooth media"
ON storage.objects FOR INSERT
WITH CHECK (bucket_id = 'photobooth-media');

DROP POLICY IF EXISTS "Authenticated update photobooth media" ON storage.objects;
CREATE POLICY "Authenticated update photobooth media"
ON storage.objects FOR UPDATE
USING (bucket_id = 'photobooth-media');

DROP POLICY IF EXISTS "Authenticated delete photobooth media" ON storage.objects;
CREATE POLICY "Authenticated delete photobooth media"
ON storage.objects FOR DELETE
USING (bucket_id = 'photobooth-media');
