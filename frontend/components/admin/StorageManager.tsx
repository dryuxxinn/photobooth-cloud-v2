"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { RefreshIcon, SparkleIcon, SpinnerIcon } from "@/components/icons";
import { getStoredAuthToken } from "@/lib/auth";

interface StorageIntegrationInfo {
  provider: string;
  connection_status: "connected" | "disconnected" | "expired" | "revoked" | "error";
  account_email: string | null;
  root_folder_id: string | null;
  last_error: string | null;
  updated_at: string | null;
}

interface DriveQuota {
  limitBytes: number | null;
  usageBytes: number;
  usageInDriveBytes: number;
  availableBytes: number | null;
  accountEmail: string | null;
}

interface ArchiveStats {
  totalFiles: number;
  uploadedDrivePhotos: number;
  pendingUploads: number;
  uploadingCount: number;
  completedCount: number;
  failedCount: number;
}

interface DeviceRow {
  id: string;
  device_code: string;
  name: string;
  api_key_prefix: string;
  is_active: boolean;
  retention_days: number;
  last_seen_at: string | null;
}

function formatBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined) return "Tidak terbatas / Tidak tersedia";
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const val = bytes / Math.pow(1024, idx);
  return `${val.toFixed(idx >= 3 ? 2 : 1)} ${units[idx]}`;
}

async function authFetch<T>(url: string, options?: RequestInit): Promise<T> {
  const token = getStoredAuthToken();
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options?.headers || {}),
    },
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.detail || `HTTP ${res.status}`);
  }
  return data as T;
}

export function StorageManager() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [oauthConfigured, setOauthConfigured] = useState(false);
  const [integration, setIntegration] = useState<StorageIntegrationInfo | null>(null);
  const [quota, setQuota] = useState<DriveQuota | null>(null);
  const [stats, setStats] = useState<ArchiveStats | null>(null);
  const [photos, setPhotos] = useState<any[]>([]);
  const [jobs, setJobs] = useState<any[]>([]);
  const [devices, setDevices] = useState<DeviceRow[]>([]);

  // Filters
  const [filterDevice, setFilterDevice] = useState("all");
  const [filterDate, setFilterDate] = useState("");
  const [filterSession, setFilterSession] = useState("");
  const [filterCategory, setFilterCategory] = useState("all");
  const [filterJobStatus, setFilterJobStatus] = useState("all");

  // New device form
  const [newDeviceCode, setNewDeviceCode] = useState("");
  const [newDeviceName, setNewDeviceName] = useState("");
  const [newRetentionDays, setNewRetentionDays] = useState(7);
  const [revealedApiKey, setRevealedApiKey] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (filterDevice !== "all") qs.set("device_id", filterDevice);
      if (filterDate) qs.set("date", filterDate);
      if (filterSession.trim()) qs.set("session_id", filterSession.trim());
      if (filterCategory !== "all") qs.set("photo_type", filterCategory);
      if (filterJobStatus !== "all") qs.set("job_status", filterJobStatus);

      const [overview, devRes] = await Promise.all([
        authFetch<any>(`/api/storage/overview?${qs.toString()}`),
        authFetch<{ devices: DeviceRow[] }>("/api/devices").catch(() => ({
          devices: [],
        })),
      ]);

      setOauthConfigured(Boolean(overview.oauth_configured));
      setIntegration(overview.integration || null);
      setQuota(overview.quota || null);
      setStats(overview.stats || null);
      setPhotos(overview.photos || []);
      setJobs(overview.upload_jobs || []);
      setDevices(devRes.devices || []);
    } catch (err: any) {
      setError(err?.message || "Gagal memuat data Storage Manager.");
    } finally {
      setLoading(false);
    }
  }, [filterDevice, filterDate, filterSession, filterCategory, filterJobStatus]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleConnectDrive = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await authFetch<{ auth_url: string }>(
        "/api/storage/google/connect"
      );
      window.location.href = res.auth_url;
    } catch (err: any) {
      setError(err?.message || "Gagal memulai Google OAuth.");
      setBusy(false);
    }
  };

  const handleDisconnectDrive = async () => {
    setBusy(true);
    setError(null);
    try {
      await authFetch("/api/storage/google/disconnect", { method: "POST" });
      setNotice("Google Drive diputuskan. Upload otomatis kembali ke Supabase Storage.");
      await loadAll();
    } catch (err: any) {
      setError(err?.message || "Gagal memutuskan koneksi Google Drive.");
    } finally {
      setBusy(false);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    setBusy(true);
    try {
      await authFetch(`/api/storage/jobs/${encodeURIComponent(jobId)}/retry`, {
        method: "POST",
      });
      setNotice("Upload job dijadwalkan ulang untuk dicoba oleh Mini PC.");
      await loadAll();
    } catch (err: any) {
      setError(err?.message || "Gagal menjadwalkan ulang job.");
    } finally {
      setBusy(false);
    }
  };

  const handleRegisterDevice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDeviceCode.trim()) return;
    setBusy(true);
    setError(null);
    setRevealedApiKey(null);
    try {
      const res = await authFetch<{ device: DeviceRow; api_key: string }>(
        "/api/devices",
        {
          method: "POST",
          body: JSON.stringify({
            device_code: newDeviceCode.trim(),
            name: newDeviceName.trim() || newDeviceCode.trim(),
            retention_days: newRetentionDays,
          }),
        }
      );
      setRevealedApiKey(res.api_key);
      setNewDeviceCode("");
      setNewDeviceName("");
      setNotice(
        `Device '${res.device.device_code}' berhasil didaftarkan. Simpan API key di bawah ini sekarang!`
      );
      await loadAll();
    } catch (err: any) {
      setError(err?.message || "Gagal mendaftarkan device.");
    } finally {
      setBusy(false);
    }
  };

  const handleUpdateRetention = async (deviceId: string, days: number) => {
    try {
      await authFetch(`/api/devices/${encodeURIComponent(deviceId)}`, {
        method: "PATCH",
        body: JSON.stringify({ retention_days: days }),
      });
      setNotice(`Kebijakan retensi lokal diperbarui menjadi ${days} hari.`);
      await loadAll();
    } catch (err: any) {
      setError(err?.message || "Gagal mengubah retensi device.");
    }
  };

  const isConnected = integration?.connection_status === "connected";
  const usagePct =
    quota?.limitBytes && quota.limitBytes > 0
      ? Math.min(100, Math.round((quota.usageBytes / quota.limitBytes) * 100))
      : 0;

  return (
    <div className="space-y-6">
      {error && (
        <div className="p-3.5 rounded-2xl bg-[#FCECEE] border border-sweet-error/40 text-xs font-heading font-bold text-sweet-error">
          {error}
        </div>
      )}
      {notice && (
        <div className="p-3.5 rounded-2xl bg-[#EAF7EF] border border-[#1f6a45]/30 text-xs font-heading font-bold text-[#1f6a45]">
          {notice}
        </div>
      )}

      {/* 1. Google Drive Integration & Actual Quota */}
      <Card variant="surface" padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <h2 className="font-heading font-extrabold text-lg text-sweet-text">
                Google Drive Archive Storage
              </h2>
              <StatusBadge tone={isConnected ? "success" : "warning"}>
                {integration?.connection_status?.toUpperCase() || "DISCONNECTED"}
              </StatusBadge>
            </div>
            <p className="text-xs text-sweet-muted">
              {isConnected
                ? `Terhubung ke akun Google: ${integration?.account_email || "-"} (Auto-aktif sebagai primary archive storage)`
                : "Belum terhubung. Sistem menggunakan Supabase Storage sementara sampai Google Drive dihubungkan."}
            </p>
            {integration?.last_error && (
              <p className="text-xs text-sweet-error font-semibold">
                Peringatan: {integration.last_error}
              </p>
            )}
            {!oauthConfigured && (
              <p className="text-xs text-sweet-error font-semibold">
                GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET belum diset di environment server.
              </p>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="surface"
              size="md"
              leftIcon={<RefreshIcon className="size-4" />}
              onClick={loadAll}
              disabled={loading || busy}
            >
              Refresh
            </Button>
            {isConnected ? (
              <Button
                variant="danger"
                size="md"
                onClick={handleDisconnectDrive}
                disabled={busy}
              >
                Disconnect Google Drive
              </Button>
            ) : (
              <Button
                variant="primary"
                size="md"
                leftIcon={<SparkleIcon className="size-4" />}
                onClick={handleConnectDrive}
                disabled={busy || !oauthConfigured}
              >
                Connect Google Drive
              </Button>
            )}
          </div>
        </div>

        {/* Actual Drive Quota (Never hardcoded!) */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 pt-2 border-t border-sweet-border/60">
          <div className="p-3 rounded-2xl bg-sweet-bg border border-sweet-border">
            <div className="text-[11px] font-heading font-bold text-sweet-muted">
              Total Kapasitas (API)
            </div>
            <div className="text-sm font-heading font-extrabold text-sweet-text mt-0.5">
              {quota ? formatBytes(quota.limitBytes) : "Belum Terhubung"}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-sweet-bg border border-sweet-border">
            <div className="text-[11px] font-heading font-bold text-sweet-muted">
              Terpakai ({usagePct}%)
            </div>
            <div className="text-sm font-heading font-extrabold text-sweet-primaryStrong mt-0.5">
              {quota ? formatBytes(quota.usageBytes) : "-"}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-sweet-bg border border-sweet-border">
            <div className="text-[11px] font-heading font-bold text-sweet-muted">
              Tersedia
            </div>
            <div className="text-sm font-heading font-extrabold text-[#1f6a45] mt-0.5">
              {quota ? formatBytes(quota.availableBytes) : "-"}
            </div>
          </div>
          <div className="p-3 rounded-2xl bg-sweet-bg border border-sweet-border">
            <div className="text-[11px] font-heading font-bold text-sweet-muted">
              Foto Terarsip di Drive
            </div>
            <div className="text-sm font-heading font-extrabold text-sweet-text mt-0.5">
              {stats?.uploadedDrivePhotos ?? 0} / {stats?.totalFiles ?? 0} file
            </div>
          </div>
        </div>
      </Card>

      {/* 2. Upload Monitoring Summary */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <Card variant="surface" padding="sm">
          <div className="text-xs font-heading font-bold text-sweet-muted">
            Pending Uploads
          </div>
          <div className="text-2xl font-heading font-extrabold text-sweet-text">
            {stats?.pendingUploads ?? 0}
          </div>
        </Card>
        <Card variant="surface" padding="sm">
          <div className="text-xs font-heading font-bold text-sweet-muted">
            Uploading
          </div>
          <div className="text-2xl font-heading font-extrabold text-sweet-primaryStrong">
            {stats?.uploadingCount ?? 0}
          </div>
        </Card>
        <Card variant="surface" padding="sm">
          <div className="text-xs font-heading font-bold text-sweet-muted">
            Completed
          </div>
          <div className="text-2xl font-heading font-extrabold text-[#1f6a45]">
            {stats?.completedCount ?? 0}
          </div>
        </Card>
        <Card variant="surface" padding="sm">
          <div className="text-xs font-heading font-bold text-sweet-muted">
            Failed (Perlu Retry)
          </div>
          <div className="text-2xl font-heading font-extrabold text-sweet-error">
            {stats?.failedCount ?? 0}
          </div>
        </Card>
      </div>

      {/* 3. Booth Devices & Retention Policy */}
      <Card variant="surface" padding="md" className="space-y-4">
        <div>
          <h3 className="font-heading font-bold text-base text-sweet-text">
            Perangkat Mini PC & Kebijakan Retensi Lokal
          </h3>
          <p className="text-xs text-sweet-muted">
            Setiap device memiliki folder isolasi sendiri di Google Drive (`Device-001`, dst.) dan API key tersendiri.
          </p>
        </div>

        <form
          onSubmit={handleRegisterDevice}
          className="grid grid-cols-1 md:grid-cols-4 gap-2.5 items-end"
        >
          <div>
            <label className="text-[11px] font-heading font-bold text-sweet-muted block mb-1">
              Kode Device
            </label>
            <input
              type="text"
              placeholder="Device-001"
              value={newDeviceCode}
              onChange={(e) => setNewDeviceCode(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-sweet-bg border border-sweet-border text-xs font-bold"
              required
            />
          </div>
          <div>
            <label className="text-[11px] font-heading font-bold text-sweet-muted block mb-1">
              Nama Lokasi / Booth
            </label>
            <input
              type="text"
              placeholder="Booth Mall Grand Indonesia"
              value={newDeviceName}
              onChange={(e) => setNewDeviceName(e.target.value)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-sweet-bg border border-sweet-border text-xs font-bold"
            />
          </div>
          <div>
            <label className="text-[11px] font-heading font-bold text-sweet-muted block mb-1">
              Retensi Lokal (Hari)
            </label>
            <input
              type="number"
              min={1}
              max={365}
              value={newRetentionDays}
              onChange={(e) => setNewRetentionDays(Number(e.target.value) || 7)}
              className="w-full min-h-[40px] px-3 rounded-xl bg-sweet-bg border border-sweet-border text-xs font-bold"
            />
          </div>
          <Button type="submit" variant="primary" size="md" disabled={busy}>
            Tambah Device
          </Button>
        </form>

        {revealedApiKey && (
          <div className="p-3 rounded-2xl bg-[#FFF8E1] border border-[#FBC02D] text-xs space-y-1">
            <div className="font-heading font-bold text-sweet-text">
              Salin `DEVICE_API_KEY` ini sekarang (hanya ditampilkan sekali):
            </div>
            <code className="block p-2 rounded-lg bg-white border font-mono text-[11px] select-all break-all">
              {revealedApiKey}
            </code>
          </div>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-sweet-border text-sweet-muted">
                <th className="py-2 pr-3">Kode</th>
                <th className="py-2 pr-3">Nama Booth</th>
                <th className="py-2 pr-3">Key Prefix</th>
                <th className="py-2 pr-3">Retensi Lokal</th>
                <th className="py-2 pr-3">Last Seen</th>
              </tr>
            </thead>
            <tbody>
              {devices.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-4 text-center text-sweet-muted">
                    Belum ada device terdaftar.
                  </td>
                </tr>
              ) : (
                devices.map((d) => (
                  <tr key={d.id} className="border-b border-sweet-border/50">
                    <td className="py-2 pr-3 font-mono font-bold">{d.device_code}</td>
                    <td className="py-2 pr-3">{d.name}</td>
                    <td className="py-2 pr-3 font-mono text-sweet-muted">
                      {d.api_key_prefix}
                    </td>
                    <td className="py-2 pr-3">
                      <select
                        value={d.retention_days}
                        onChange={(e) =>
                          handleUpdateRetention(d.id, Number(e.target.value))
                        }
                        className="px-2 py-1 rounded-lg bg-sweet-bg border border-sweet-border font-bold"
                      >
                        <option value={1}>1 hari</option>
                        <option value={3}>3 hari</option>
                        <option value={7}>7 hari</option>
                        <option value={14}>14 hari</option>
                        <option value={30}>30 hari</option>
                      </select>
                    </td>
                    <td className="py-2 pr-3 text-sweet-muted">
                      {d.last_seen_at
                        ? new Date(d.last_seen_at).toLocaleString("id-ID")
                        : "Belum aktif"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* 4. Filter & Archive / Upload Monitoring */}
      <Card variant="surface" padding="md" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-heading font-bold text-base text-sweet-text">
            Monitoring Upload & Arsip File Google Drive
          </h3>
          {loading && <SpinnerIcon className="size-4 animate-spin text-sweet-primaryStrong" />}
        </div>

        {/* Filters */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          <select
            value={filterDevice}
            onChange={(e) => setFilterDevice(e.target.value)}
            className="min-h-[38px] px-2.5 rounded-xl bg-sweet-bg border border-sweet-border text-xs font-bold"
          >
            <option value="all">Semua Device</option>
            {devices.map((d) => (
              <option key={d.id} value={d.id}>
                {d.device_code}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="min-h-[38px] px-2.5 rounded-xl bg-sweet-bg border border-sweet-border text-xs font-bold"
          />
          <input
            type="text"
            placeholder="Filter Session ID..."
            value={filterSession}
            onChange={(e) => setFilterSession(e.target.value)}
            className="min-h-[38px] px-2.5 rounded-xl bg-sweet-bg border border-sweet-border text-xs font-bold"
          />
          <select
            value={filterCategory}
            onChange={(e) => setFilterCategory(e.target.value)}
            className="min-h-[38px] px-2.5 rounded-xl bg-sweet-bg border border-sweet-border text-xs font-bold"
          >
            <option value="all">Semua Kategori</option>
            <option value="original">Original</option>
            <option value="final">Final Strip</option>
            <option value="thumbnail">Thumbnail</option>
            <option value="gif">Boomerang GIF</option>
          </select>
          <select
            value={filterJobStatus}
            onChange={(e) => setFilterJobStatus(e.target.value)}
            className="min-h-[38px] px-2.5 rounded-xl bg-sweet-bg border border-sweet-border text-xs font-bold"
          >
            <option value="all">Semua Status Job</option>
            <option value="pending">Pending</option>
            <option value="uploading">Uploading</option>
            <option value="completed">Completed</option>
            <option value="failed">Failed</option>
          </select>
        </div>

        {/* Upload Jobs Table */}
        <div className="space-y-2">
          <div className="text-xs font-heading font-bold text-sweet-muted">
            Riwayat Upload Jobs ({jobs.length})
          </div>
          <div className="overflow-x-auto max-h-72 overflow-y-auto border border-sweet-border/60 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-sweet-bg sticky top-0">
                <tr className="border-b border-sweet-border text-sweet-muted">
                  <th className="p-2.5">File</th>
                  <th className="p-2.5">Device</th>
                  <th className="p-2.5">Status</th>
                  <th className="p-2.5">Progress</th>
                  <th className="p-2.5">Retry</th>
                  <th className="p-2.5">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {jobs.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-4 text-center text-sweet-muted">
                      Belum ada upload job tercatat.
                    </td>
                  </tr>
                ) : (
                  jobs.map((j) => (
                    <tr key={j.id} className="border-b border-sweet-border/40">
                      <td className="p-2.5 font-mono">
                        {j.photos?.filename || j.photo_id}
                        <div className="text-[10px] text-sweet-muted">
                          {j.photos?.session_id} • {j.photos?.photo_type || "original"}
                        </div>
                      </td>
                      <td className="p-2.5 font-mono">
                        {j.devices?.device_code || "Browser"}
                      </td>
                      <td className="p-2.5">
                        <StatusBadge
                          tone={
                            j.upload_status === "completed"
                              ? "success"
                              : j.upload_status === "failed"
                              ? "error"
                              : "warning"
                          }
                        >
                          {j.upload_status}
                        </StatusBadge>
                        {j.error_message && (
                          <div className="text-[10px] text-sweet-error max-w-[200px] truncate">
                            {j.error_message}
                          </div>
                        )}
                      </td>
                      <td className="p-2.5">{j.upload_progress ?? 0}%</td>
                      <td className="p-2.5">{j.retry_count ?? 0}</td>
                      <td className="p-2.5">
                        {j.upload_status === "failed" && (
                          <Button
                            size="sm"
                            variant="surface"
                            onClick={() => handleRetryJob(j.id)}
                          >
                            Retry
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>

        {/* Files & Drive File ID Table */}
        <div className="space-y-2">
          <div className="text-xs font-heading font-bold text-sweet-muted">
            Daftar Arsip Foto ({photos.length})
          </div>
          <div className="overflow-x-auto max-h-80 overflow-y-auto border border-sweet-border/60 rounded-xl">
            <table className="w-full text-left text-xs">
              <thead className="bg-sweet-bg sticky top-0">
                <tr className="border-b border-sweet-border text-sweet-muted">
                  <th className="p-2.5">Filename</th>
                  <th className="p-2.5">Session</th>
                  <th className="p-2.5">Kategori</th>
                  <th className="p-2.5">Provider</th>
                  <th className="p-2.5">Google Drive File ID</th>
                  <th className="p-2.5">Ukuran</th>
                </tr>
              </thead>
              <tbody>
                {photos.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="p-4 text-center text-sweet-muted">
                      Tidak ada foto yang cocok dengan filter.
                    </td>
                  </tr>
                ) : (
                  photos.map((p) => (
                    <tr key={p.id} className="border-b border-sweet-border/40">
                      <td className="p-2.5 font-mono">{p.filename}</td>
                      <td className="p-2.5 font-mono">{p.session_id}</td>
                      <td className="p-2.5 uppercase">{p.photo_type || "original"}</td>
                      <td className="p-2.5">
                        <StatusBadge
                          tone={
                            p.storage_provider === "google_drive"
                              ? "success"
                              : "neutral"
                          }
                        >
                          {p.storage_provider || "supabase"}
                        </StatusBadge>
                      </td>
                      <td className="p-2.5 font-mono text-[11px] select-all">
                        {p.storage_file_id || "-"}
                      </td>
                      <td className="p-2.5">
                        {p.file_size ? formatBytes(p.file_size) : "-"}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </Card>
    </div>
  );
}
