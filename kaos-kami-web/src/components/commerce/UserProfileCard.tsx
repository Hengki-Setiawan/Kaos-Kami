"use client";

import React, { useState } from "react";
import { User, Phone, Mail, Edit3, Check, X, Loader2, ShieldCheck, FileCheck2 } from "lucide-react";
import { AVATAR_PRESETS, UserAvatar, resolveAvatarPreset } from "@/lib/avatarPresets";

interface UserProfileProps {
  user: {
    id: string;
    name?: string | null;
    email?: string | null;
    phoneNumber?: string | null;
    phoneVerified?: boolean;
    image?: string | null;
    agreementAcceptedAt?: string | null;
    role?: string;
  } | null;
  onProfileUpdated?: (updatedUser: any) => void;
}

export function UserProfileCard({ user, onProfileUpdated }: UserProfileProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [name, setName] = useState(user?.name || "");
  const [phone, setPhone] = useState(user?.phoneNumber || "");
  const [selectedPreset, setSelectedPreset] = useState<string>(
    () => resolveAvatarPreset(user?.image, user?.id || user?.name).id
  );
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);

  // Verifikasi WA langsung untuk nomor yang sudah terdaftar (tanpa ganti nomor)
  const [verifyingExisting, setVerifyingExisting] = useState(false);
  const [existingOtpSent, setExistingOtpSent] = useState(false);
  const [existingOtpCode, setExistingOtpCode] = useState("");
  const [savingExistingOtp, setSavingExistingOtp] = useState(false);

  // Agreement Ketentuan Pesanan & Garansi
  const [savingAgreement, setSavingAgreement] = useState(false);

  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [promoOptOut, setPromoOptOut] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    try {
      return window.localStorage.getItem("kaoskami_notif_optout_v1") === "1";
    } catch {
      return false;
    }
  });

  const togglePromoOptOut = (next: boolean) => {
    setPromoOptOut(next);
    try {
      window.localStorage.setItem("kaoskami_notif_optout_v1", next ? "1" : "0");
    } catch {}
    setSuccessMsg(
      next
        ? "Berhasil berhenti berlangganan notifikasi promosi/pemasaran."
        : "Notifikasi info promo diaktifkan kembali."
    );
  };

  const phoneChanged = (phone.trim() || "") !== (user?.phoneNumber || "");

  const handleExportData = async () => {
    try {
      const res = await fetch("/api/user/profile/export", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || "Gagal mengunduh data");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `kaos-kami-data-saya-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    } catch (e: any) {
      setErrorMsg(e?.message || "Gagal mengunduh data");
    }
  };

  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      const res = await fetch("/api/user/profile", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirm: "HAPUS" }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || "Gagal menghapus akun");
      setSuccessMsg("Akun dihapus. Mengalihkan…");
      setTimeout(() => {
        window.location.href = "/";
      }, 1500);
    } catch (e: any) {
      setErrorMsg(e?.message || "Gagal menghapus akun");
    } finally {
      setDeleting(false);
    }
  };

  const handleSendOtp = async (targetPhone: string, forExisting = false) => {
    setErrorMsg(null);
    setSuccessMsg(null);
    try {
      setSendingOtp(true);
      const res = await fetch("/api/auth/send-otp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phoneNumber: targetPhone.trim() }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) throw new Error(data?.error || "Gagal kirim kode");
      if ((data as any)?.alreadyVerified) {
        onProfileUpdated?.({ ...user, phoneVerified: true });
        setVerifyingExisting(false);
        setSuccessMsg("Nomor WhatsApp Anda sudah terverifikasi!");
      } else {
        if (forExisting) setExistingOtpSent(true);
        else setOtpSent(true);
        setSuccessMsg("Kode 6 digit dikirim ke WhatsApp Anda. Silakan cek & masukkan di bawah.");
      }
    } catch (e: any) {
      setErrorMsg(e?.message || "Gagal kirim kode WhatsApp");
    } finally {
      setSendingOtp(false);
    }
  };

  const handleVerifyExistingOtp = async () => {
    if (!/^\d{6}$/.test(existingOtpCode.trim())) {
      setErrorMsg("Masukkan 6 digit kode OTP dari WhatsApp.");
      return;
    }
    setErrorMsg(null);
    setSavingExistingOtp(true);
    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ verifyCurrentPhoneOtp: existingOtpCode.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Kode OTP salah");
      onProfileUpdated?.(data.user);
      setVerifyingExisting(false);
      setExistingOtpCode("");
      setSuccessMsg("Nomor WhatsApp terverifikasi! Checkout berikutnya bebas OTP.");
    } catch (e: any) {
      setErrorMsg(e?.message || "Gagal verifikasi WhatsApp");
    } finally {
      setSavingExistingOtp(false);
    }
  };

  const handleQuickAvatarSelect = async (presetId: string) => {
    setSelectedPreset(presetId);
    if (isEditing) return;
    setErrorMsg(null);
    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image: presetId }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        onProfileUpdated?.(data.user);
        setSuccessMsg("Avatar diperbarui.");
        setTimeout(() => setSuccessMsg(null), 1500);
      }
    } catch {}
  };

  const handleAcceptAgreement = async () => {
    setSavingAgreement(true);
    setErrorMsg(null);
    try {
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ acceptAgreement: true }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) throw new Error(data.error || "Gagal menyimpan persetujuan");
      onProfileUpdated?.(data.user);
      setSuccessMsg("Ketentuan Pesanan & Garansi telah disetujui.");
    } catch (e: any) {
      setErrorMsg(e?.message || "Gagal menyimpan");
    } finally {
      setSavingAgreement(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    if (name.trim().length < 2) {
      setErrorMsg("Nama lengkap minimal 2 karakter.");
      return;
    }
    if (phoneChanged && !/^\d{6}$/.test(otpCode.trim())) {
      setErrorMsg("Nomor berubah — klik Kirim Kode ke nomor baru lalu isi 6 digit.");
      return;
    }

    try {
      setLoading(true);
      const res = await fetch("/api/user/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          phoneNumber: phone.trim() || null,
          image: selectedPreset,
          ...(phoneChanged ? { otpCode: otpCode.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        setErrorMsg(data.error || "Gagal menyimpan perubahan profil.");
        return;
      }

      setSuccessMsg("Profil berhasil diperbarui!");
      onProfileUpdated?.(data.user);
      setTimeout(() => {
        setIsEditing(false);
        setSuccessMsg(null);
      }, 1200);
    } catch (err: any) {
      setErrorMsg(err?.message || "Terjadi kesalahan koneksi.");
    } finally {
      setLoading(false);
    }
  };

  const currentAvatarId = user?.image || selectedPreset;
  const isWaVerified = Boolean(user?.phoneVerified && user?.phoneNumber);
  const isAgreementAccepted = Boolean(user?.agreementAcceptedAt);

  return (
    <div className="space-y-4 font-sans">
      <div className="p-5 sm:p-6 rounded-2xl bg-surface border border-border-subtle space-y-4">
        {/* Header Profil + Auto-Avatar SVG */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border-subtle">
          <div className="flex items-center gap-3.5">
            <UserAvatar
              image={currentAvatarId}
              seed={user?.id || user?.name}
              name={name || user?.name}
              size={52}
            />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="text-base font-bold text-text-primary">
                  {name || user?.name || "Pelanggan Kaos Kami"}
                </h2>
                {isWaVerified && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                    <ShieldCheck size={11} />
                    <span>WA Terverifikasi</span>
                  </span>
                )}
              </div>
              <p className="text-xs text-text-muted mt-0.5">
                Lengkapi nama, WhatsApp aktif, dan alamat agar pesan selanjutnya tinggal 2 klik.
              </p>
            </div>
          </div>

          {!isEditing && (
            <button
              type="button"
              onClick={() => {
                setName(user?.name || "");
                setPhone(user?.phoneNumber || "");
                setSelectedPreset(resolveAvatarPreset(user?.image, user?.id || user?.name).id);
                setErrorMsg(null);
                setSuccessMsg(null);
                setIsEditing(true);
              }}
              className="self-start sm:self-auto py-2 px-3.5 rounded-xl bg-canvas hover:border-brand-accent border border-border-subtle text-text-primary text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer"
            >
              <Edit3 size={13} className="text-brand-accent" />
              <span>Ubah Profil</span>
            </button>
          )}
        </div>

        {/* Pilihan Avatar Preset Ringan (Klik 1x langsung ganti) */}
        <div className="space-y-2">
          <span className="text-[11px] font-semibold text-text-muted block">
            Pilih Avatar Karakter (otomatis terpasang, bebas pilih kapan saja):
          </span>
          <div className="flex flex-wrap gap-2">
            {AVATAR_PRESETS.map((preset) => {
              const active = resolveAvatarPreset(currentAvatarId, user?.id).id === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => void handleQuickAvatarSelect(preset.id)}
                  title={preset.label}
                  className={`p-1 rounded-2xl border transition cursor-pointer ${
                    active
                      ? "border-brand-accent ring-2 ring-brand-accent/30 scale-105"
                      : "border-border-subtle hover:border-border-strong opacity-80 hover:opacity-100"
                  }`}
                >
                  <UserAvatar image={preset.id} size={36} />
                </button>
              );
            })}
          </div>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-500 text-xs">
            {errorMsg}
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2">
            <Check size={14} />
            <span>{successMsg}</span>
          </div>
        )}

        {isEditing ? (
          <form onSubmit={handleSave} className="pt-2 space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-semibold text-text-muted mb-1">
                  Nama Lengkap *
                </label>
                <div className="relative">
                  <User size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Nama lengkap"
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-canvas border border-border-subtle focus:border-brand-accent text-text-primary focus:outline-none text-xs"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-text-muted mb-1">
                  Nomor WhatsApp Aktif *
                </label>
                <div className="relative">
                  <Phone size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      setOtpSent(false);
                      setOtpCode("");
                    }}
                    placeholder="08..."
                    className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-canvas border border-border-subtle focus:border-brand-accent text-text-primary focus:outline-none text-xs"
                  />
                </div>
                {phoneChanged && (
                  <div className="mt-2 space-y-2 p-3 rounded-xl bg-amber-500/10 border border-amber-500/30">
                    <p className="text-[11px] text-amber-600 dark:text-amber-300">
                      Verifikasi nomor baru dengan kode 6 digit dari WhatsApp.
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => void handleSendOtp(phone)}
                        disabled={sendingOtp}
                        className="px-3 py-2 rounded-lg bg-surface border border-border-subtle text-[11px] font-bold text-text-primary disabled:opacity-50 cursor-pointer"
                      >
                        {sendingOtp ? "Mengirim…" : otpSent ? "Kirim Ulang" : "Kirim Kode"}
                      </button>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                        placeholder="6 digit"
                        maxLength={6}
                        className="flex-1 px-3 py-2 rounded-lg bg-surface border border-border-subtle text-center tracking-[0.25em] text-xs text-text-primary focus:outline-none focus:border-brand-accent"
                      />
                    </div>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-text-muted mb-1">
                Email Akun (Terkunci untuk Login)
              </label>
              <div className="relative opacity-70">
                <Mail size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-text-muted" />
                <input
                  type="email"
                  disabled
                  value={user?.email || "-"}
                  className="w-full pl-9 pr-3 py-2.5 rounded-xl bg-canvas border border-border-subtle text-text-muted text-xs cursor-not-allowed"
                />
              </div>
            </div>

            <div className="pt-2 border-t border-border-subtle flex items-center justify-between gap-3">
              <div>
                <p className="text-[11px] font-semibold text-text-primary">Preferensi Notifikasi Pemasaran</p>
                <p className="text-[10px] text-text-muted">
                  Berhenti berlangganan (opt-out) pesan promo WhatsApp/email. Notifikasi status pesanan tetap aktif.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={promoOptOut}
                onClick={() => togglePromoOptOut(!promoOptOut)}
                className={`px-3 py-1.5 rounded-lg border text-[11px] font-semibold transition-colors cursor-pointer shrink-0 ${
                  promoOptOut
                    ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-600 dark:text-emerald-400"
                    : "bg-canvas border-border-subtle text-text-muted hover:text-text-primary"
                }`}
              >
                {promoOptOut ? "Opt-Out Aktif (Berhenti)" : "Berhenti Berlangganan"}
              </button>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border-subtle">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleExportData()}
                  className="px-3 py-1.5 rounded-lg border border-border-subtle text-[11px] text-text-muted hover:text-text-primary cursor-pointer"
                >
                  Unduh Data Saya
                </button>
                {!confirmDelete ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="px-3 py-1.5 rounded-lg border border-rose-500/30 text-[11px] text-rose-500 hover:bg-rose-500/10 cursor-pointer"
                  >
                    Hapus Akun
                  </button>
                ) : (
                  <span className="flex items-center gap-2 text-[11px]">
                    <span className="text-rose-500 font-bold">Yakin hapus permanen?</span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteAccount()}
                      disabled={deleting}
                      className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold disabled:opacity-50 cursor-pointer"
                    >
                      {deleting ? "Menghapus…" : "Ya, Hapus"}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="px-3 py-1.5 rounded-lg border border-border-subtle text-text-muted cursor-pointer"
                    >
                      Batal
                    </button>
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => {
                    setIsEditing(false);
                    setErrorMsg(null);
                  }}
                  className="py-2 px-4 rounded-xl border border-border-subtle text-text-muted hover:text-text-primary text-xs font-semibold flex items-center gap-1 cursor-pointer"
                >
                  <X size={13} />
                  <span>Batal</span>
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="py-2 px-4 rounded-xl bg-brand-accent text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {loading ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
                  <span>{loading ? "Menyimpan..." : "Simpan"}</span>
                </button>
              </div>
            </div>
          </form>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div className="p-3 rounded-xl bg-canvas border border-border-subtle">
              <div className="text-[10px] uppercase text-text-muted flex items-center gap-1.5 mb-1">
                <User size={12} className="text-brand-accent" />
                <span>Nama Profil</span>
              </div>
              <span className="font-semibold text-text-primary truncate block">{user?.name || "-"}</span>
            </div>

            <div className="p-3 rounded-xl bg-canvas border border-border-subtle">
              <div className="text-[10px] uppercase text-text-muted flex items-center gap-1.5 mb-1">
                <Mail size={12} className="text-brand-accent" />
                <span>Email Akun</span>
              </div>
              <span className="font-semibold text-text-primary truncate block text-[11px]">{user?.email || "-"}</span>
            </div>

            <div className="p-3 rounded-xl bg-canvas border border-border-subtle flex flex-col justify-between gap-2">
              <div>
                <div className="text-[10px] uppercase text-text-muted flex items-center justify-between gap-1.5 mb-1">
                  <span className="flex items-center gap-1">
                    <Phone size={12} className="text-brand-accent" />
                    <span>WhatsApp</span>
                  </span>
                  {isWaVerified ? (
                    <span className="text-emerald-500 font-bold text-[10px]">Terverifikasi</span>
                  ) : (
                    <span className="text-amber-500 font-bold text-[10px]">Belum Verifikasi</span>
                  )}
                </div>
                <span className="font-semibold text-text-primary block text-[11px]">
                  {user?.phoneNumber || "Belum didaftarkan"}
                </span>
              </div>

              {!isWaVerified && user?.phoneNumber && (
                <div className="pt-1">
                  {!verifyingExisting ? (
                    <button
                      type="button"
                      onClick={() => setVerifyingExisting(true)}
                      className="text-[11px] font-semibold text-brand-accent hover:underline cursor-pointer"
                    >
                      Verifikasi WA sekarang (bebas OTP saat checkout) &rarr;
                    </button>
                  ) : (
                    <div className="space-y-1.5 pt-1 border-t border-border-subtle">
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => void handleSendOtp(user.phoneNumber!, true)}
                          disabled={sendingOtp}
                          className="px-2.5 py-1.5 rounded-lg bg-brand-accent text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          {sendingOtp ? "..." : existingOtpSent ? "Kirim Ulang" : "Kirim OTP"}
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          value={existingOtpCode}
                          onChange={(e) => setExistingOtpCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                          placeholder="6 digit"
                          className="w-20 px-2 py-1 rounded-lg bg-surface border border-border-subtle text-center text-xs"
                        />
                        <button
                          type="button"
                          onClick={() => void handleVerifyExistingOtp()}
                          disabled={savingExistingOtp}
                          className="px-2.5 py-1.5 rounded-lg bg-emerald-600 text-white text-[10px] font-bold cursor-pointer disabled:opacity-50"
                        >
                          {savingExistingOtp ? "..." : "Cek"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Persetujuan Ketentuan Pesanan & Garansi (Bahasa Awam, Tanpa Istilah Teknis Pabrik) */}
      <div className="p-5 rounded-2xl bg-surface border border-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2">
            <FileCheck2 size={15} className="text-brand-accent shrink-0" />
            <h3 className="text-sm font-bold text-text-primary">Ketentuan Pesanan &amp; Garansi</h3>
            {isAgreementAccepted && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                Sudah Disetujui
              </span>
            )}
          </div>
          <ul className="text-[11px] text-text-muted space-y-1 list-disc list-inside leading-relaxed">
            <li>Warna baju &amp; hasil sablon bisa sedikit berbeda tipis dengan tampilan di layar HP/laptop.</li>
            <li>Pesanan dengan desain buatan sendiri yang sudah mulai dicetak tidak dapat dibatalkan.</li>
            <li>Jika ada cacat produksi atau salah ukuran, ajukan garansi tukar baru maksimal 2×24 jam dengan video buka paket.</li>
          </ul>
          {isAgreementAccepted && user?.agreementAcceptedAt && (
            <p className="text-[10px] text-text-muted pt-0.5">
              Disetujui pada {new Date(user.agreementAcceptedAt).toLocaleDateString("id-ID", { day: "numeric", month: "long", year: "numeric" })}
            </p>
          )}
        </div>

        {!isAgreementAccepted && (
          <button
            type="button"
            disabled={savingAgreement}
            onClick={() => void handleAcceptAgreement()}
            className="px-4 py-2 rounded-xl bg-brand-accent text-white font-semibold text-xs shrink-0 hover:opacity-95 disabled:opacity-50 cursor-pointer flex items-center gap-1.5"
          >
            {savingAgreement ? <Loader2 size={13} className="animate-spin" /> : <Check size={13} />}
            <span>Saya Setuju</span>
          </button>
        )}
      </div>
    </div>
  );
}
