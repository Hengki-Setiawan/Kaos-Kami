"use client";

import React, { useEffect, useState } from "react";
import { Check, Loader2, Save, Sliders, Sparkles, Truck, Wrench } from "lucide-react";

interface FeatureState {
  maintenanceMode: "true" | "false";
  studio3dEnabled: "true" | "false";
  expressSlaEnabled: "true" | "false";
  announcementActive: "true" | "false";
  announcementText: string;
  flatOuterShippingIdr: string;
  maxDesignsPerUser: string;
}

const DEFAULT_STATE: FeatureState = {
  maintenanceMode: "false",
  studio3dEnabled: "true",
  expressSlaEnabled: "true",
  announcementActive: "true",
  announcementText: "",
  flatOuterShippingIdr: "25000",
  maxDesignsPerUser: "30",
};

export function WebsiteFeatureControls({
  initialConfig,
}: {
  initialConfig?: Partial<FeatureState>;
}) {
  const [form, setForm] = useState<FeatureState>({ ...DEFAULT_STATE, ...initialConfig });
  const [loading, setLoading] = useState(!initialConfig);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  useEffect(() => {
    if (initialConfig) return;
    let active = true;
    fetch("/api/admin/shop-config")
      .then((r) => r.json())
      .then((data) => {
        if (!active || !data?.config) return;
        const c = data.config;
        setForm({
          maintenanceMode: c.maintenanceMode === "true" ? "true" : "false",
          studio3dEnabled: c.studio3dEnabled === "false" ? "false" : "true",
          expressSlaEnabled: c.expressSlaEnabled === "false" ? "false" : "true",
          announcementActive: c.announcementActive === "false" ? "false" : "true",
          announcementText: String(c.announcementText ?? ""),
          flatOuterShippingIdr: String(c.flatOuterShippingIdr || "25000"),
          maxDesignsPerUser: String(c.maxDesignsPerUser || "30"),
        });
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const toggle = (key: "maintenanceMode" | "studio3dEnabled" | "expressSlaEnabled" | "announcementActive") => {
    setForm((prev) => ({
      ...prev,
      [key]: prev[key] === "true" ? "false" : "true",
    }));
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const res = await fetch("/api/admin/shop-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Gagal menyimpan kontrol fitur");
      setNotice({ type: "ok", text: "Kontrol fitur website tersimpan ke Turso ShopConfig." });
    } catch (err: any) {
      setNotice({ type: "err", text: err?.message || "Gagal menyimpan" });
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSave}
      className="p-5 sm:p-6 rounded-2xl bg-surface border border-border-subtle space-y-5 shadow-xs"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border-subtle/70 pb-3.5">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-brand-accent/10 text-brand-accent flex items-center justify-center">
            <Sliders size={16} />
          </div>
          <div>
            <h2 className="text-sm font-bold text-text-primary">
              Kontrol Fitur &amp; Kebijakan Website
            </h2>
            <p className="text-[11px] text-text-muted">
              Atur fitur utama toko langsung dari database Turso (<code className="font-mono">ShopConfig</code>) tanpa ubah kode.
            </p>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading || saving}
          className="px-4 py-2 rounded-xl bg-brand-accent text-canvas font-bold text-xs flex items-center gap-1.5 hover:opacity-95 disabled:opacity-50 cursor-pointer self-start sm:self-auto"
        >
          {saving ? <Loader2 size={14} className="animate-spin" /> : <Save size={14} />}
          <span>{saving ? "Menyimpan..." : "Simpan Kontrol"}</span>
        </button>
      </div>

      {notice && (
        <div
          className={`px-3.5 py-2.5 rounded-xl text-xs font-medium flex items-center gap-2 border ${
            notice.type === "ok"
              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-600 dark:text-emerald-400"
              : "bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400"
          }`}
        >
          {notice.type === "ok" && <Check size={14} />}
          <span>{notice.text}</span>
        </div>
      )}

      {loading ? (
        <div className="py-6 flex items-center gap-2 text-xs text-text-muted">
          <Loader2 size={14} className="animate-spin" />
          <span>Memuat konfigurasi fitur dari Turso...</span>
        </div>
      ) : (
        <div className="space-y-4">
          {/* 4 Switch Fitur Utama */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[
              {
                key: "studio3dEnabled" as const,
                title: "Studio 3D Customizer",
                desc: "Aktifkan halaman desain kaos 3D interaktif untuk pelanggan.",
                icon: Sparkles,
                onLabel: "Aktif",
              },
              {
                key: "expressSlaEnabled" as const,
                title: "Opsi Sablon Express 24 Jam",
                desc: "Izinkan pelanggan memilih layanan cetak cepat prioritas saat checkout.",
                icon: Truck,
                onLabel: "Aktif",
              },
              {
                key: "announcementActive" as const,
                title: "Banner Pengumuman Atas",
                desc: "Tampilkan pita promo atau informasi operasional di halaman depan.",
                icon: Sliders,
                onLabel: "Tampil",
              },
              {
                key: "maintenanceMode" as const,
                title: "Mode Maintenance Toko",
                desc: "Kunci checkout sementara saat maintenance sistem / workshop libur.",
                icon: Wrench,
                onLabel: "Aktif",
                warnWhenOn: true,
              },
            ].map((item) => {
              const isOn = form[item.key] === "true";
              const Icon = item.icon;
              return (
                <div
                  key={item.key}
                  className="p-3.5 rounded-xl bg-canvas border border-border-subtle flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 font-semibold text-xs text-text-primary">
                      <Icon size={13} className="text-brand-accent shrink-0" />
                      <span>{item.title}</span>
                    </div>
                    <p className="text-[11px] text-text-muted mt-0.5 leading-snug">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => toggle(item.key)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold border shrink-0 cursor-pointer transition ${
                      isOn
                        ? item.warnWhenOn
                          ? "bg-rose-500/15 border-rose-500/30 text-rose-500"
                          : "bg-emerald-500/15 border-emerald-500/30 text-emerald-500"
                        : "bg-surface border-border-subtle text-text-muted"
                    }`}
                  >
                    {isOn ? item.onLabel : "Nonaktif"}
                  </button>
                </div>
              );
            })}
          </div>

          {/* Parameter Numerik & Teks Pengumuman */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-canvas border border-border-subtle space-y-1.5">
              <label className="text-[11px] font-semibold text-text-primary block">
                Tarif Cadangan Luar Kota (Rp)
              </label>
              <input
                type="number"
                min={5000}
                max={500000}
                step={1000}
                value={form.flatOuterShippingIdr}
                onChange={(e) => setForm({ ...form, flatOuterShippingIdr: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-surface border border-border-subtle text-xs font-mono text-text-primary focus:outline-none focus:border-brand-accent"
              />
              <span className="text-[10px] text-text-muted block">Dipakai bila kota tak cocok di Master 514 Kota (Makassar tetap Rp 0).</span>
            </div>

            <div className="p-3.5 rounded-xl bg-canvas border border-border-subtle space-y-1.5">
              <label className="text-[11px] font-semibold text-text-primary block">
                Batas Simpan Desain / User
              </label>
              <input
                type="number"
                min={1}
                max={200}
                value={form.maxDesignsPerUser}
                onChange={(e) => setForm({ ...form, maxDesignsPerUser: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-surface border border-border-subtle text-xs font-mono text-text-primary focus:outline-none focus:border-brand-accent"
              />
              <span className="text-[10px] text-text-muted block">Menjaga kuota database Turso tetap hemat.</span>
            </div>

            <div className="p-3.5 rounded-xl bg-canvas border border-border-subtle space-y-1.5">
              <label className="text-[11px] font-semibold text-text-primary block">
                Teks Pita Pengumuman Toko
              </label>
              <input
                type="text"
                maxLength={250}
                placeholder="Contoh: Gratis Ongkir Se-Makassar + DTF 35cm Ready!"
                value={form.announcementText}
                onChange={(e) => setForm({ ...form, announcementText: e.target.value })}
                className="w-full px-3 py-1.5 rounded-lg bg-surface border border-border-subtle text-xs text-text-primary focus:outline-none focus:border-brand-accent"
              />
              <span className="text-[10px] text-text-muted block">Ditampilkan bila Banner Pengumuman aktif.</span>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
