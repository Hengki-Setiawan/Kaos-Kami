/**
 * Layanan Pengiriman Email Transaksional (OTP, Notifikasi) Kaos Kami
 * Menggunakan Resend REST API murni (tanpa npm package berat, kompatibel dengan Edge/Cloudflare Worker)
 */
import { maskEmail } from "@/lib/mask";

interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
}

export interface SendEmailResult {
  success: boolean;
  code?: string;
  error?: string;
}

async function sendViaBrevo({ to, subject, html }: SendEmailParams): Promise<SendEmailResult> {
  const brevoKey = process.env.BREVO_API_KEY;
  if (!brevoKey) {
    return { success: false, error: "BREVO_API_KEY kosong" };
  }
  const fromRaw = process.env.RESEND_FROM_EMAIL || "Kaos Kami <noreply@kaoskami.biz.id>";
  const match = fromRaw.match(/^(.*)<([^>]+)>$/);
  const senderName = (match?.[1] || "Kaos Kami").trim() || "Kaos Kami";
  const senderEmail = (match?.[2] || fromRaw).trim();
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": brevoKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: senderEmail },
        to: [{ email: to }],
        subject,
        htmlContent: html,
      }),
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      return { success: false, error: (errJson as any)?.message || `Brevo HTTP ${res.status}` };
    }
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || "Gagal kirim via Brevo" };
  }
}

export function isRealCustomerEmail(email?: string | null): email is string {
  if (!email) return false;
  const e = email.trim().toLowerCase();
  if (!e.includes("@")) return false;
  if (e.endsWith("@guest.kaoskami.local") || e.endsWith("@kaoskami.phone") || e.endsWith("@deleted.local")) {
    return false;
  }
  return true;
}

/**
 * Kirim email via Resend REST API + fallback gratis Brevo (300/hari) bila kuota Resend penuh.
 */
export async function sendEmail({ to, subject, html }: SendEmailParams): Promise<SendEmailResult> {
  const apiKey = process.env.RESEND_API_KEY;

  if (!apiKey) {
    if (process.env.BREVO_API_KEY) {
      return await sendViaBrevo({ to, subject, html });
    }
    const errorMsg = "Layanan pengiriman email belum dikonfigurasi (RESEND_API_KEY kosong).";
    console.error(`[Email] ${errorMsg}`);
    return {
      success: false,
      error: errorMsg,
    };
  }

  try {
    const fromAddress = process.env.RESEND_FROM_EMAIL || "Kaos Kami <noreply@kaoskami.biz.id>";
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: fromAddress,
        to: [to],
        subject,
        html,
      }),
      // Timeout agar OTP/checkout tidak menggantung saat Resend lambat.
      signal: AbortSignal.timeout(10000),
    });

    if (!res.ok) {
      const errJson = await res.json().catch(() => ({}));
      let errorMsg = (errJson as any)?.message || `Resend API status: ${res.status}`;
      if (process.env.BREVO_API_KEY && (res.status === 429 || res.status === 403 || res.status >= 500)) {
        const brevoRes = await sendViaBrevo({ to, subject, html });
        if (brevoRes.success) return brevoRes;
      }
      
      // Berikan panduan ramah jika domain belum diverifikasi di Resend
      if (res.status === 403 && typeof errorMsg === "string" && errorMsg.includes("not verified")) {
        errorMsg = "Domain pengirim belum diverifikasi di Resend. Silakan verifikasi domain di resend.com/domains atau gunakan onboarding@resend.dev.";
      } else if (res.status === 403 && typeof errorMsg === "string" && errorMsg.includes("testing emails")) {
        errorMsg = "Resend (tanpa custom domain) hanya mengizinkan pengiriman ke email akun terdaftar Anda. Untuk kirim ke semua email, verifikasi domain di resend.com/domains.";
      }

      console.warn("[Resend] Gagal mengirim email:", errorMsg);
      return { success: false, error: errorMsg };
    }

    return { success: true };
  } catch (err: any) {
    if (process.env.BREVO_API_KEY) {
      const brevoRes = await sendViaBrevo({ to, subject, html });
      if (brevoRes.success) return brevoRes;
    }
    console.error("[Email] Exception sending email:", err);
    return { success: false, error: err?.message || "Gagal mengirim email verifikasi" };
  }
}

/**
 * Template Khusus Pengiriman Kode OTP Pendaftaran Akun Kaos Kami
 */
export async function sendEmailOtp(toEmail: string, otpCode: string, name?: string): Promise<SendEmailResult> {
  const greeting = name ? `Halo ${name},` : "Halo Pelanggan Kaos Kami,";
  // Jangan taruh OTP di subject/log: subject mudah terlihat di preview,
  // notifikasi lock-screen, dan log agregator. OTP hanya di body email.
  const subject = "Kode Verifikasi Pendaftaran Akun Kaos Kami";
  console.info(`[Email OTP] Verifikasi dikirim ke ${maskEmail(toEmail)} (berlaku 10 menit)`);

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0E0E10; color: #ECECED; margin: 0; padding: 20px; }
    .card { max-width: 500px; margin: 0 auto; background-color: #18181B; border: 1px solid #27272A; border-radius: 16px; padding: 32px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); }
    .brand { color: #FF6D00; font-weight: 900; font-size: 20px; letter-spacing: 2px; text-transform: uppercase; margin-bottom: 24px; text-align: center; } /* A11Y: samakan otp-code (6.04:1 di card gelap) */
    .title { font-size: 18px; font-weight: 700; color: #FFFFFF; margin-bottom: 12px; }
    .text { font-size: 14px; line-height: 1.6; color: #A1A1AA; margin-bottom: 24px; }
    .otp-box { background-color: #0E0E10; border: 2px dashed #E65100; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 24px; }
    .otp-code { font-family: 'Courier New', Courier, monospace; font-size: 36px; font-weight: 900; letter-spacing: 8px; color: #FF6D00; }
    .footer { font-size: 12px; color: #71717A; text-align: center; border-top: 1px solid #27272A; padding-top: 16px; margin-top: 24px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="brand">KAOS KAMI · MAKASSAR DTF SABLON</div>
    <div class="title">Verifikasi Akun Anda</div>
    <div class="text">
      ${greeting}<br><br>
      Terima kasih telah bergabung di platform interaktif sablon DTF Kaos Kami. Gunakan 6-digit kode verifikasi berikut untuk mengaktifkan akun Anda:
    </div>
    <div class="otp-box">
      <div class="otp-code">${otpCode}</div>
    </div>
    <div class="text" style="font-size: 12px; color: #71717A;">
      Kode verifikasi ini hanya berlaku selama <strong>10 menit</strong>. Jangan pernah memberikan kode ini kepada siapapun demi keamanan akun Anda.
    </div>
    <div class="footer">
      Kaos Kami — Platform 3D Interactive Apparel & DTF Sablon Hyperlocal Makassar.<br>
      Jika Anda tidak merasa mendaftar, silakan abaikan email ini.
    </div>
  </div>
</body>
</html>
  `.trim();

  const res = await sendEmail({ to: toEmail, subject, html });
  // Jangan pernah mengembalikan OTP ke caller/response; cukup status kirim.
  return res;
}

/**
 * Template Khusus Pengiriman Kode OTP Reset Password Akun Kaos Kami
 */
export async function sendEmailPasswordResetOtp(toEmail: string, otpCode: string, name?: string): Promise<SendEmailResult> {
  const greeting = name ? `Halo ${name},` : "Halo Pelanggan Kaos Kami,";
  const subject = "Kode Verifikasi Reset Password Akun Kaos Kami";
  console.info(`[Email OTP] Reset password dikirim ke ${maskEmail(toEmail)} (berlaku 10 menit)`);

  const html = `
<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #0E0E10; color: #ECECED; margin: 0; padding: 20px; }
    .card { max-width: 500px; margin: 0 auto; background-color: #18181B; border: 1px solid #27272A; border-radius: 16px; padding: 32px; box-shadow: 0 10px 25px rgba(0,0,0,0.5); }
    .brand { color: #FF6D00; font-weight: 900; font-size: 20px; letter-spacing: 2px; text-transform: uppercase; margin-bottom: 24px; text-align: center; }
    .title { font-size: 18px; font-weight: 700; color: #FFFFFF; margin-bottom: 12px; }
    .text { font-size: 14px; line-height: 1.6; color: #A1A1AA; margin-bottom: 24px; }
    .otp-box { background-color: #0E0E10; border: 2px dashed #E65100; border-radius: 12px; padding: 18px; text-align: center; margin-bottom: 24px; }
    .otp-code { font-family: 'Courier New', Courier, monospace; font-size: 36px; font-weight: 900; letter-spacing: 8px; color: #FF6D00; }
    .footer { font-size: 12px; color: #71717A; text-align: center; border-top: 1px solid #27272A; padding-top: 16px; margin-top: 24px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="brand">KAOS KAMI · MAKASSAR DTF SABLON</div>
    <div class="title">Permintaan Reset Password Akun</div>
    <div class="text">
      ${greeting}<br><br>
      Kami menerima permintaan untuk mereset password akun Kaos Kami Anda. Gunakan 6-digit kode verifikasi berikut untuk melanjutkan proses reset password:
    </div>
    <div class="otp-box">
      <div class="otp-code">${otpCode}</div>
    </div>
    <div class="text" style="font-size: 12px; color: #71717A;">
      Kode verifikasi ini hanya berlaku selama <strong>10 menit</strong>. Jika Anda tidak merasa meminta reset password, amankan akun Anda atau abaikan email ini.
    </div>
    <div class="footer">
      Kaos Kami — Platform 3D Interactive Apparel & DTF Sablon Hyperlocal Makassar.<br>
      Pemberitahuan keamanan otomatis. Jangan membalas email ini secara langsung.
    </div>
  </div>
</body>
</html>
  `.trim();

  const res = await sendEmail({ to: toEmail, subject, html });
  return res;
}

/** Kirim update status order gratis via Email (hanya ke email asli pelanggan, bukan dummy). */
export async function sendOrderStatusEmail(
  toEmail: string | null | undefined,
  input: { orderNumber: string; recipientName?: string | null; heading: string; message: string; orderUrl?: string }
): Promise<SendEmailResult> {
  if (!isRealCustomerEmail(toEmail)) {
    return { success: false, error: "skip-non-real-email" };
  }
  const safeName = (input.recipientName || "Pelanggan").replace(/[<>]/g, "");
  const safeHeading = input.heading.replace(/[<>]/g, "");
  const safeMsg = input.message.replace(/[<>]/g, "");
  const html = `
<div style="font-family:Arial,sans-serif;background:#0E0E10;color:#ECECED;padding:20px;">
  <div style="max-width:520px;margin:0 auto;background:#18181B;border:1px solid #27272A;border-radius:14px;padding:24px;">
    <div style="color:#FF6D00;font-weight:900;font-size:16px;letter-spacing:1px;">KAOS KAMI · MAKASSAR</div>
    <h2 style="color:#FFF;font-size:18px;margin:14px 0 8px;">${safeHeading}</h2>
    <p style="color:#A1A1AA;font-size:14px;line-height:1.6;">Halo <b>${safeName}</b>,<br/><br/>Pesanan <b>${input.orderNumber}</b>: ${safeMsg}</p>
    ${input.orderUrl ? `<p style="margin-top:18px;"><a href="${input.orderUrl}" style="display:inline-block;background:#FF6D00;color:#FFF;text-decoration:none;padding:10px 18px;border-radius:10px;font-weight:700;font-size:13px;">Lihat Status &amp; Invoice</a></p>` : ""}
  </div>
</div>`.trim();
  return sendEmail({
    to: toEmail,
    subject: `[Kaos Kami] ${safeHeading} — ${input.orderNumber}`,
    html,
  });
}

