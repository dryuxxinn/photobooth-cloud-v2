-- ============================================================================
-- Default Seed Data for New Tenant Provisioning
-- ============================================================================

INSERT INTO public.booth_settings (key, value_json, updated_at)
VALUES (
    'operator_config',
    '{
        "defaultTemplateId": "retro_strip_4",
        "defaultFrameColor": "pink",
        "enablePhotoSelectionStep": true,
        "enableTemplateSelectionStep": true,
        "countdownSeconds": 3,
        "enabledTemplateIds": [
            "retro_strip_4",
            "classic_strip_3",
            "ourbooth_twin_3",
            "twin_strip_4",
            "quad_mini_4",
            "mixed_hero_3",
            "grid_2x2_4",
            "cinema_ticket_4",
            "engagement_event_3",
            "solo_duo_2",
            "landscape_trio_3",
            "single_frame_1",
            "wide_recap_1"
        ],
        "requirePayment": true,
        "sessionPriceIdr": 35000,
        "voucherCodes": ["SWEET2026", "VIPFREE", "BESTIE"],
        "enableSoundEffects": true,
        "publicShareBaseUrl": "",
        "cameraSourceMode": "webcam",
        "preferredDeviceId": null,
        "isMirrored": true,
        "defaultFilter": "original",
        "welcomeScreenMode": "live_preview",
        "extraPosesBuffer": 1
    }'::jsonb,
    NOW()
)
ON CONFLICT (key) DO NOTHING;

INSERT INTO public.settlement_rules (id, name, basis, deduction_type, value, min_threshold, description, is_active)
VALUES
    ('rule_paper', 'Biaya Kertas & Tinta (HPP)', 'PER_PHOTO', 'FIXED', 4500, 0, 'HPP cetak per lembar 4R', true),
    ('rule_qris_mdr', 'Biaya Transaksi QRIS (MDR Gateway)', 'PER_PHOTO', 'PERCENT', 0.7, 0, 'Biaya MDR QRIS standar 0.7%', true),
    ('rule_revenue_share', 'Bagi Hasil Lokasi / Venue Share', 'PER_SETTLEMENT', 'PERCENT', 20, 0, 'Bagi hasil venue 20% dari omset kotor', true)
ON CONFLICT (id) DO NOTHING;
