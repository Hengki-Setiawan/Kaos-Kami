"use client";

import React, { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";

import { DirectQrisModal } from "@/components/ui/DirectQrisModal";
import { TurnstileWidget } from "@/components/ui/TurnstileWidget";
import { useCartStore } from "@/store/useCartStore";

/**
 * Bayar ulang (repay) dengan gerbang OTP WA — backend
 * POST /api/orders/:id/repay mewajibkan {phoneNumber, otpCode} milik
 * pemilik order (401/403 tanpa itu). Alur: nomor WA → kirim kode →
 * masukkan 6 digit → link baru / Direct QRIS modal.
 */
type Step = "idle" | "phone" | "code" | "busy" | "error";

async function postJson<T>(url: string, body: unknown, timeoutMs = 25000): Promise<T> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctrl.signal,
    });
    const data = (await res.json().catch(() => null)) as any;
    if (!res.ok) {
      const err: any = new Error(data?.error || `Server error (${res.status}).`);
      err.status = res.status;
      err.reused = data?.reused === true;
      throw err;
    }
    return data as T;
  } catch (e: any) {
    if (e?.name === "AbortError") throw new Error("Server terlalu lama merespons. Coba lagi.");
    throw e;
  } finally {
    clearTimeout(t);
  }
}

export function RepayButton({
  orderId,
  orderNumber,
  totalAmountIdr,
  compactBar = false,
}: {
  orderId: string;
  orderNumber?: string;
  totalAmountIdr?: number;
  compactBar?: boolean;
}) {
  const [step, setStep] = useState<Step>("idle");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState("");
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const turnstileEnabled = !!process.env.NEXT_PUBLIC_CLOUDFLARE_TURNSTILE_SITE_KEY;
  const [busy, setBusy] = useState(false);
  const pendingQrisOrders = useCartStore((s) => s.pendingQrisOrders);
  const removePendingQrisOrder = useCartStore((s) => s.removePendingQrisOrder);
  const savedLocalQris = pendingQrisOrders.find(
    (p) =>
      p.orderId === orderId &&
      Boolean(p.qrString || p.qrImage) &&
      new Date(p.expiredAt).getTime() > Date.now()
  );
  const [qrisData, setQrisData] = useState<{
    orderId: string;
    orderNumber: string;
    amountIdr: number;
    qrImage?: string;
    qrString?: string;
    invoiceUrl?: string;
    expiredAt?: string;
    cancelToken?: string;
    uniqueCodeDiscountIdr?: number;
    paymentProvider?: "IPAYMU" | "QRIS_MANDIRI";
  } | null>(null);

  const sendCode = async () => {
    const p = phone.trim();
    if (p.replace(/[^0-9]/g, "").length < 9) {
      setMsg("Isi nomor WA pemilik order (min. 9 digit).");
      return;
    }
    if (turnstileEnabled && !turnstileToken) {
      setMsg("Selesaikan verifikasi anti-bot terlebih dahulu.");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      await postJson(
        "/api/auth/send-otp",
        {
          phoneNumber: p,
          ...(turnstileToken ? { turnstileToken } : {}),
        },
        20000
      );
      setTurnstileToken(null);
      setStep("code");
      setMsg("Kode 6 digit dikirim via WA. Berlaku 5 menit.");
    } catch (e: any) {
      setMsg(e?.message || "Gagal kirim kode. Coba lagi atau minta link via WA di bawah.");
    } finally {
      setBusy(false);
    }
  };

  const repay = async () => {
    if (!/^\d{6}$/.test(code.trim())) {
      setMsg("Kode OTP harus 6 digit angka.");
      return;
    }
    setBusy(true);
    setMsg("");
    try {
      const data = await postJson<{
        paymentUrl?: string;
        qrString?: string;
        qrImage?: string;
        expiredAt?: string;
        cancelToken?: string;
        amount?: number;
        uniqueCodeDiscountIdr?: number;
        paymentProvider?: "IPAYMU" | "QRIS_MANDIRI";
        alreadyPaid?: boolean;
        reference?: string;
      }>(
        `/api/orders/${orderId}/repay`,
        { phoneNumber: phone.trim(), otpCode: code.trim() },
        30000
      );
      if (data.alreadyPaid) {
        window.location.reload();
        return;
      }

      // Jika Direct QRIS tersedia, buka modal in-app langsung tanpa lempar ke web luar!
      if (data.qrImage || data.qrString) {
        setQrisData({
          orderId,
          orderNumber: orderNumber || orderId,
          amountIdr: Number(data.amount) || totalAmountIdr || 0,
          qrImage: data.qrImage,
          qrString: data.qrString,
          invoiceUrl: `/orders/${orderId}`,
          expiredAt: data.expiredAt,
          cancelToken: data.cancelToken,
          uniqueCodeDiscountIdr: data.uniqueCodeDiscountIdr,
          paymentProvider: data.paymentProvider,
        });
        setStep("idle");
        return;
      }

      if (!data.paymentUrl) throw new Error("Link bayar tidak tersedia");
      window.location.href = data.paymentUrl;
    } catch (e: any) {
      if (e?.status === 409 || e?.reused) {
        setMsg("Link bayar sebelumnya masih berlaku. Gunakan link yang sudah dikirim (cek WA / riwayat browser).");
      } else if (e?.status === 403) {
        setMsg("Kode OTP bukan milik pemilik order ini.");
      } else {
        setMsg(e?.message || "Gagal. Minta link via WA di bawah.");
      }
      setStep("error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={compactBar && step === "idle" ? "inline-flex items-center" : "space-y-2 w-full max-w-sm"}>
      {step === "idle" && savedLocalQris ? (
        <div className={compactBar ? "inline-flex items-center gap-2" : "flex flex-wrap items-center gap-2"}>
          <button
            type="button"
            onClick={() =>
              setQrisData({
                orderId: savedLocalQris.orderId,
                orderNumber: savedLocalQris.orderNumber || orderNumber || orderId,
                amountIdr: savedLocalQris.amountIdr || totalAmountIdr || 0,
                qrImage: savedLocalQris.qrImage,
                qrString: savedLocalQris.qrString,
                invoiceUrl: savedLocalQris.invoiceUrl || `/orders/${orderId}`,
                expiredAt: savedLocalQris.expiredAt,
                cancelToken: savedLocalQris.cancelToken,
              })
            }
            className="h-10 px-4 rounded-xl bg-brand-accent text-canvas font-sans font-semibold text-xs hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap"
          >
            Tampilkan QRIS Aktif
          </button>
          {!compactBar && (
            <button
              type="button"
              onClick={() => {
                setStep("phone");
                setMsg("");
              }}
              className="h-10 px-3 rounded-xl bg-surface border border-border-subtle text-text-muted hover:text-text-primary font-sans font-medium text-xs transition-colors cursor-pointer"
            >
              Buat QR Baru
            </button>
          )}
        </div>
      ) : step === "idle" ? (
        <button
          type="button"
          onClick={() => {
            setStep("phone");
            setMsg("");
          }}
          className="h-10 px-4 rounded-xl bg-brand-accent text-canvas font-sans font-semibold text-xs hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer whitespace-nowrap"
        >
          Bayar Sekarang (QRIS)
        </button>
      ) : null}
      {(step === "phone" || step === "code" || step === "error") && (
        <div className="space-y-2 rounded-xl border border-border-subtle bg-surface/60 p-3">
          <p className="font-mono text-[11px] text-text-muted text-center">
            Verifikasi nomor WA pemilik order untuk keamanan (anti link disebar).
          </p>
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            disabled={step === "code" || busy}
            inputMode="tel"
            autoComplete="tel"
            placeholder="Nomor WA pemilik order (08…)"
            aria-label="Nomor WA pemilik order"
            className="w-full px-3 py-2.5 rounded-lg bg-canvas border border-border-subtle font-mono text-sm text-text-primary placeholder:text-text-muted focus:outline-none focus:border-brand-accent disabled:opacity-60"
          />
          {step !== "code" ? (
            <>
              {turnstileEnabled && (
                <TurnstileWidget
                  onVerify={(t) => setTurnstileToken(t)}
                  onExpire={() => setTurnstileToken(null)}
                  onError={() => setTurnstileToken(null)}
                  size="flexible"
                />
              )}
              <button
                onClick={sendCode}
                disabled={busy || (turnstileEnabled && !turnstileToken)}
                className="w-full py-2.5 px-4 rounded-xl bg-surface-elevated border border-border-subtle text-text-primary font-sans font-bold text-xs uppercase tracking-wider hover:border-brand-accent disabled:opacity-50 transition-[color,background-color,border-color,opacity,transform,box-shadow] cursor-pointer"
              >
                {busy ? "MENGIRIM…" : "KIRIM KODE OTP"}
              </button>
            </>
          ) : (
            <>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/[^0-9]/g, "").slice(0, 6))}
                disabled={busy}
                inputMode="numeric"
                autoComplete="one-time-code"
                placeholder="Kode OTP 6 digit"
                aria-label="Kode OTP 6 digit"
                className="w-full px-3 py-2.5 rounded-lg bg-canvas border border-border-subtle font-mono text-sm tracking-[0.3em] text-center text-text-primary placeholder:text-text-muted placeholder:tracking-normal focus:outline-none focus:border-brand-accent disabled:opacity-60"
              />
              <button
                onClick={repay}
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-xl bg-brand-accent text-white font-sans font-bold text-xs uppercase tracking-wider hover:brightness-110 disabled:opacity-50 transition-[color,background-color,border-color,opacity,transform,box-shadow] cursor-pointer"
              >
                {busy ? "MEMBUAT LINK…" : "VERIFIKASI & BAYAR ULANG"}
              </button>
              <button
                onClick={() => {
                  setCode("");
                  setStep("phone");
                  setMsg("");
                }}
                disabled={busy}
                className="w-full py-1 font-mono text-[11px] text-text-muted underline underline-offset-2 disabled:opacity-50"
              >
                Ganti nomor / kirim ulang kode
              </button>
            </>
          )}
        </div>
      )}
      {!compactBar && (step === "phone" || step === "code" || step === "error") && (
        <p className="font-mono text-[10px] text-text-muted text-center">
          Link bayar sebelumnya yang masih berlaku tetap bisa dipakai — bayar SATU link saja.
        </p>
      )}
      {msg && (
        <p role="status" className="font-mono text-[11px] text-amber-600 dark:text-amber-300 text-center">
          {msg}
        </p>
      )}

      {qrisData && (
        <DirectQrisModal
          isOpen={Boolean(qrisData)}
          onClose={() => setQrisData(null)}
          orderId={qrisData.orderId}
          orderNumber={qrisData.orderNumber}
          amountIdr={qrisData.amountIdr}
          qrImage={qrisData.qrImage}
          qrString={qrisData.qrString}
          invoiceUrl={qrisData.invoiceUrl}
          expiredAt={qrisData.expiredAt}
          cancelToken={qrisData.cancelToken}
          onPaymentSuccess={() => {
            removePendingQrisOrder(qrisData.orderId);
            window.location.reload();
          }}
          onOrderCancelled={() => {
            removePendingQrisOrder(qrisData.orderId);
            setQrisData(null);
            window.location.reload();
          }}
        />
      )}
    </div>
  );
}
