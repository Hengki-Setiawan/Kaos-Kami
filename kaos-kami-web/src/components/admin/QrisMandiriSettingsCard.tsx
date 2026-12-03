"use client";

import React, { useEffect, useState } from "react";
import { QrCode, ShieldCheck, Copy, Check, RefreshCw, Smartphone, Save, Loader2, CheckCircle2, AlertTriangle } from "lucide-react";

interface QrisSettingsState {
  paymentProviderMode: "IPAYMU" | "QRIS_MANDIRI";
  qrisStaticPayload: string;
  qrisMerchantName: string | null;
  qrisValid: boolean;
  qrisMutasiSecret: string;
  webhookUrl: string;
}

export function QrisMandiriSettingsCard() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [data, setData] = useState<QrisSettingsState | null>(null);
  const [mode, setMode] = useState<"IPAYMU" | "QRIS_MANDIRI">("IPAYMU");
  const [staticQris, setStaticQris] = useState("");
  const [statusMsg, setStatusMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);
  const [copiedField, setCopiedField] = useState<"url" | "secret" | null>(null);

  const loadSettings = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/qris-settings");
      const json = await res.json();
      if (res.ok) {
        setData(json);
        setMode(json.paymentProviderMode || "IPAYMU");
        setStaticQris(json.qrisStaticPayload || "");
      }
    } catch {
      setStatusMsg({ type: "err", text: "Gagal memuat pengaturan QRIS Mandiri." });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadSettings();
  }, []);

  const copyText = (text: string, field: "url" | "secret") => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedField(field);
      setTimeout(() => setCopiedField(null), 2000);
    });
  };

  const handleSave = async (regenerateSecret = false) => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/admin/qris-settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          paymentProviderMode: mode,
          qrisStaticPayload: staticQris,
          regenerateSecret,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setStatusMsg({ type: "err", text: json?.error || "Gagal menyimpan pengaturan." });
        return;
      }
      setData(json);
      setMode(json.paymentProviderMode);
      setStaticQris(json.qrisStaticPayload || "");
      setStatusMsg({
        type: "ok",
        text: regenerateSecret
          ? "Token rahasia MacroDroid berhasil diperbarui!"
          : `Pengaturan disimpan! Mode aktif: ${json.paymentProviderMode === "QRIS_MANDIRI" ? "QRIS Mandiri (Diskon Kode Unik Otomatis)" : "iPaymu Gateway"}.`,
      });
    } catch {
      setStatusMsg({ type: "err", text: "Kesalahan jaringan saat menyimpan pengaturan." });
    } finally {
      setSaving(false);
    }
  };

  const handleTestWebhook = async () => {
    if (!data?.qrisMutasiSecret) return;
    setTesting(true);
    setStatusMsg(null);
    try {
      const res = await fetch("/api/webhooks/qris-mutasi", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-mutasi-secret": data.qrisMutasiSecret,
        },
        body: JSON.stringify({
          app: "MacroDroid Test",
          text: "Tes koneksi webhook mutasi QRIS DANA Bisnis",
        }),
      });
      const json = await res.json();
      if (res.ok && json.ok) {
        setStatusMsg({
          type: "ok",
          text: "Webhook MacroDroid terhubung (HTTP 200 OK & autentikasi secret valid)!",
        });
      } else {
        setStatusMsg({ type: "err", text: json?.error || "Tes webhook gagal." });
      }
    } catch {
      setStatusMsg({ type: "err", text: "Gagal menghubungi endpoint webhook." });
    } finally {
      setTesting(false);
    }
  };

  return (
    <section className="rounded-3xl bg-surface border border-border-subtle p-6 space-y-5 shadow-xs">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-subtle pb-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <QrCode size={20} />
          </div>
          <div>
            <h2 className="text-base font-bold text-text-primary flex items-center gap-2">
              <span>QRIS Mandiri &amp; Diskon Kode Unik Otomatis</span>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
                0% MDR • DANA Bisnis / GoPay / BCA
              </span>
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              Ubah QRIS Statis DANA Bisnis menjadi QRIS Dinamis terkunci nominal dengan kode unik pengurang harga (-Rp 1, -Rp 2, dst.) &amp; auto-confirm via MacroDroid Android.
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-xs text-text-muted py-4">
          <Loader2 size={14} className="animate-spin" />
          <span>Memuat konfigurasi QRIS...</span>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Switch Mode Gateway */}
          <div className="space-y-2">
            <label className="block text-xs font-bold uppercase tracking-wider text-text-secondary">
              Mode Pembayaran Checkout Aktif
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setMode("IPAYMU")}
                className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                  mode === "IPAYMU"
                    ? "border-brand-accent bg-brand-accent/10 ring-1 ring-brand-accent"
                    : "border-border-subtle bg-canvas hover:border-border-strong"
                }`}
              >
                <div className="text-xs font-bold text-text-primary">iPaymu Gateway (Sandbox / Live)</div>
                <div className="text-[11px] text-text-muted mt-0.5">
                  Pembayaran QRIS / VA / E-Wallet melalui API iPaymu.
                </div>
              </button>

              <button
                type="button"
                onClick={() => setMode("QRIS_MANDIRI")}
                className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                  mode === "QRIS_MANDIRI"
                    ? "border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500"
                    : "border-border-subtle bg-canvas hover:border-border-strong"
                }`}
              >
                <div className="text-xs font-bold text-text-primary flex items-center gap-1.5">
                  <span>QRIS Mandiri (DANA Bisnis + MacroDroid)</span>
                </div>
                <div className="text-[11px] text-text-muted mt-0.5">
                  Tanpa biaya admin per transaksi, potongan kode unik berurutan (-Rp 1, -Rp 2).
                </div>
              </button>
            </div>
          </div>

          {/* Static QRIS Payload Input */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-text-secondary">
                String QRIS Statis Merchant (EMVCo 000201...)
              </label>
              {data?.qrisValid && data?.qrisMerchantName && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-500/10 px-2.5 py-0.5 rounded-full border border-emerald-500/30">
                  <CheckCircle2 size={12} />
                  <span>Merchant Terverifikasi: {data.qrisMerchantName}</span>
                </span>
              )}
            </div>
            <textarea
              rows={3}
              value={staticQris}
              onChange={(e) => setStaticQris(e.target.value)}
              placeholder="Tempel hasil scan teks QRIS DANA Bisnis di sini (contoh: 00020101021126...6304XXXX)"
              className="w-full px-3.5 py-2.5 rounded-xl bg-canvas border border-border-subtle font-mono text-xs text-text-primary placeholder:text-text-muted focus-visible:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            <p className="text-[11px] text-text-muted">
              Cara ambil: Download gambar QRIS dari aplikasi DANA Bisnis, scan di Google Lens / web QR decoder, lalu salin teks yang berawalan <code className="font-mono text-text-primary">000201</code>.
            </p>
          </div>

          {/* MacroDroid Webhook & Secret */}
          {data && (
            <div className="p-4 rounded-2xl bg-canvas border border-border-subtle space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-text-primary">
                <Smartphone size={15} className="text-emerald-600" />
                <span>Integrasi Listener Notifikasi Android (MacroDroid)</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                <div>
                  <span className="block text-[10px] font-mono uppercase text-text-muted mb-1">
                    Webhook Endpoint (Method: POST)
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      readOnly
                      value={data.webhookUrl}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-surface border border-border-subtle font-mono text-[11px] text-text-primary"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(data.webhookUrl, "url")}
                      className="px-2.5 py-1.5 rounded-lg bg-surface border border-border-subtle hover:bg-surface-hover text-xs cursor-pointer"
                      title="Salin URL Webhook"
                    >
                      {copiedField === "url" ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                    </button>
                  </div>
                </div>
                <div>
                  <span className="block text-[10px] font-mono uppercase text-text-muted mb-1">
                    Header: x-mutasi-secret
                  </span>
                  <div className="flex items-center gap-1.5">
                    <input
                      readOnly
                      value={data.qrisMutasiSecret}
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-surface border border-border-subtle font-mono text-[11px] text-text-primary"
                    />
                    <button
                      type="button"
                      onClick={() => copyText(data.qrisMutasiSecret, "secret")}
                      className="px-2.5 py-1.5 rounded-lg bg-surface border border-border-subtle hover:bg-surface-hover text-xs cursor-pointer"
                      title="Salin Secret Token"
                    >
                      {copiedField === "secret" ? <Check size={13} className="text-emerald-500" /> : <Copy size={13} />}
                    </button>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleSave(true)}
                      className="px-2.5 py-1.5 rounded-lg bg-surface border border-border-subtle hover:bg-surface-hover text-xs cursor-pointer"
                      title="Generate ulang secret"
                    >
                      <RefreshCw size={13} />
                    </button>
                  </div>
                </div>
              </div>
              <ol className="list-decimal list-inside text-[11px] text-text-muted space-y-1 pt-1">
                <li>Di MacroDroid, buat Trigger: <strong>Notification Received</strong> &rarr; pilih aplikasi <strong>DANA / DANA Bisnis</strong>.</li>
                <li>Buat Action: <strong>HTTP Request (POST)</strong> ke URL di atas, Header <code className="font-mono text-text-primary">x-mutasi-secret</code> = token di atas, Content-Type <code className="font-mono text-text-primary">application/json</code>.</li>
                <li>Isi Body JSON: <code className="font-mono text-text-primary">{`{"app":"DANA Bisnis","text":"[not_title] [notification]"}`}</code>.</li>
              </ol>
            </div>
          )}

          {statusMsg && (
            <div
              className={`px-3.5 py-2.5 rounded-xl text-xs flex items-center gap-2 border ${
                statusMsg.type === "ok"
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                  : "bg-rose-500/10 border-rose-500/30 text-rose-700 dark:text-rose-300"
              }`}
            >
              {statusMsg.type === "ok" ? <ShieldCheck size={15} /> : <AlertTriangle size={15} />}
              <span>{statusMsg.text}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-2.5 pt-1">
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave(false)}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-2 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
              <span>{saving ? "Menyimpan..." : "Simpan Pengaturan QRIS"}</span>
            </button>
            <button
              type="button"
              disabled={testing || !data?.qrisMutasiSecret}
              onClick={() => void handleTestWebhook()}
              className="px-4 py-2 rounded-xl bg-canvas border border-border-subtle hover:border-border-strong text-text-primary font-semibold text-xs flex items-center gap-2 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {testing ? <Loader2 size={14} className="animate-spin" /> : <ShieldCheck size={14} />}
              <span>{testing ? "Menguji..." : "Tes Koneksi Webhook"}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
