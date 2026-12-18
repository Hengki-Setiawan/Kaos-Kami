"use client";

import React from "react";
import {
  SHOP_WORKSHOP_ADDRESS,
  SHOP_EMAIL,
  SHOP_PHONE_DISPLAY,
  SHOP_HOURS,
  SHOP_TIKTOK_URL,
  SHOP_FB_COMMUNITY_URL,
  SHOP_INSTAGRAM_URL,
  SHOP_MAPS_URL,
  shopWaLink,
} from "@/lib/shop";
import { useCmsContent } from "@/hooks/useCmsContent";
import {
  MapPin,
  Clock,
  ArrowUpRight,
  CheckCircle2,
  MessageCircle,
} from "lucide-react";

export const AboutWorkshopSection: React.FC = () => {
  const cms = useCmsContent();
  const sanitizeWorkshopLabel = (txt: string) =>
    txt
      .replace(/di\s+Tallo,\s*Makassar/gi, "di Makassar")
      .replace(/Workshop\s+Tallo\s*[·-]\s*Makassar/gi, "Workshop Makassar")
      .replace(/Tallo,\s*Makassar/gi, "Makassar");
  const rawTitle = sanitizeWorkshopLabel(
    cms.aboutTitle?.trim() ||
      "Standar Distro Independen,\nDicetak Mandiri di Workshop Makassar"
  );
  const titleLines = rawTitle.split("\n").filter(Boolean);
  const story = sanitizeWorkshopLabel(
    cms.aboutStory?.trim() ||
      "Kaos Kami adalah brand apparel independen Kota Makassar yang berfokus pada kaos komunitas, pop culture, dan sablon digital DTF presisi tinggi sejak 2024. Setiap potong pakaian dikerjakan dengan ketelitian penuh, mulai dari pemilihan bahan katun combed 24s murni yang sejuk, cetak transfer film beresolusi tajam, hingga proses heat press mandiri di workshop kami. Kami melayani pesanan satuan tanpa minimum order maupun pesanan komunitas di seluruh Indonesia."
  );

  const tiktokUrl = cms.tiktokUrl || SHOP_TIKTOK_URL;
  const instagramUrl = cms.instagramUrl || SHOP_INSTAGRAM_URL;
  const fbUrl = cms.facebookUrl || SHOP_FB_COMMUNITY_URL;
  const waUrl = cms.whatsappNumber
    ? `https://wa.me/${cms.whatsappNumber.replace(/\D/g, "").replace(/^0/, "62")}?text=${encodeURIComponent("Halo CS Kaos Kami Makassar, saya ingin konsultasi sablon dan bahan.")}`
    : shopWaLink("Halo CS Kaos Kami Makassar, saya ingin konsultasi sablon dan bahan.");
  const workshopAddress = cms.workshopAddress || SHOP_WORKSHOP_ADDRESS;
  const workshopHours = cms.workshopHours || SHOP_HOURS;
  const mapsUrl = cms.workshopMapsUrl || SHOP_MAPS_URL;
  const phoneDisplay = cms.whatsappNumber || SHOP_PHONE_DISPLAY;

  return (
    <section
      id="tentang-kami"
      className="relative z-20 bg-canvas bg-engineering-dots px-6 md:px-12 py-20 md:py-28 scroll-mt-24 font-sans text-text-primary"
    >
      <div className="max-w-7xl mx-auto space-y-14 sm:space-y-18">
        {/* ─── 1. EDITORIAL BRAND MANIFESTO (Frameless Streetwear Editorial) ─── */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          <div className="lg:col-span-6 space-y-3">
            <div className="inline-flex items-center gap-2 text-xs font-semibold text-brand-accent tracking-wide uppercase">
              <span className="w-5 h-px bg-brand-accent" />
              <span>Workshop Makassar</span>
            </div>
            <h2 className="text-[clamp(1.75rem,3vw+0.55rem,2.65rem)] font-display font-bold uppercase tracking-[-0.025em] text-text-primary leading-[1.08]">
              {titleLines.length > 1 ? (
                titleLines.map((line, idx) => (
                  <React.Fragment key={idx}>
                    <span className={idx > 0 ? "text-brand-accent" : undefined}>{line}</span>
                    {idx < titleLines.length - 1 && <br />}
                  </React.Fragment>
                ))
              ) : (
                <span>{rawTitle}</span>
              )}
            </h2>
          </div>

          <div className="lg:col-span-6 lg:pt-7 space-y-6">
            <p className="text-sm sm:text-[15px] text-text-muted leading-[1.75] font-sans">
              {story}
            </p>
            {/* Frameless Hairline Spec Strip (akurat untuk semua jenis produk) */}
            <dl className="grid grid-cols-2 sm:grid-cols-4 gap-y-4 gap-x-6 pt-5 border-t border-border-subtle">
              <div>
                <dt className="text-[11px] text-text-muted">Teknik Cetak</dt>
                <dd className="text-sm font-display font-bold text-brand-accent mt-0.5">Sablon Digital DTF</dd>
              </div>
              <div>
                <dt className="text-[11px] text-text-muted">Pilihan Bahan</dt>
                <dd className="text-sm font-display font-bold text-text-primary mt-0.5">Combed, Fleece &amp; Taslan</dd>
              </div>
              <div>
                <dt className="text-[11px] text-text-muted">Skala Pesanan</dt>
                <dd className="text-sm font-display font-bold text-text-primary mt-0.5">Satuan &amp; Komunitas</dd>
              </div>
              <div>
                <dt className="text-[11px] text-text-muted">Lokasi Produksi</dt>
                <dd className="text-sm font-display font-bold text-text-primary mt-0.5">Makassar</dd>
              </div>
            </dl>
          </div>
        </div>

        {/* ─── 2. WORKSHOP HUB & SALURAN RESMI (Frameless Editorial Split) ─── */}
        <div className="pt-10 border-t border-border-subtle grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Kolom Kiri: Workshop Hub & Titik Pickup (5 cols) */}
          <div className="lg:col-span-5 flex flex-col justify-between space-y-6">
            <div className="space-y-5">
              <div className="flex items-center justify-between pb-3 border-b border-border-subtle">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-brand-accent" />
                  <span className="text-xs font-semibold text-text-primary uppercase tracking-wider font-display">
                    Workshop Aktif
                  </span>
                </div>
                <span className="text-xs text-text-muted">
                  Makassar
                </span>
              </div>

              <div className="space-y-4">
                <div className="flex items-start gap-3">
                  <MapPin size={16} className="text-brand-accent shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-xs font-semibold text-text-primary">Alamat Workshop</h3>
                    <p className="text-xs text-text-muted leading-relaxed mt-0.5">
                      {workshopAddress}
                    </p>
                  </div>
                </div>

                <div className="flex items-start gap-3">
                  <Clock size={16} className="text-brand-accent shrink-0 mt-0.5" />
                  <div>
                    <h3 className="text-xs font-semibold text-text-primary">Jam Operasional</h3>
                    <p className="text-xs text-text-muted mt-0.5">
                      {workshopHours}
                    </p>
                  </div>
                </div>
              </div>

              {/* Layanan Lokasi Khusus Self-Pickup */}
              <div className="pt-3 space-y-2 border-t border-border-subtle/70">
                <div className="flex items-center gap-2 text-xs text-text-muted">
                  <CheckCircle2 size={14} className="text-brand-accent shrink-0" />
                  <span>Ambil langsung di workshop (Self-Pickup Rp 0)</span>
                </div>
                <div className="flex items-center gap-2 text-xs text-text-muted">
                  <CheckCircle2 size={14} className="text-brand-accent shrink-0" />
                  <span>Tunjukkan nomor pesanan saat serah terima</span>
                </div>
              </div>
            </div>

            {/* Google Maps Button */}
            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 px-5 rounded-full bg-brand-accent text-white font-semibold text-xs flex items-center justify-center gap-2 hover:brightness-110 active:scale-[0.98] transition-[filter,transform] cursor-pointer shadow-sm"
            >
              <MapPin size={14} />
              <span>Buka Lokasi di Google Maps</span>
              <ArrowUpRight size={13} />
            </a>
          </div>

          {/* Kolom Kanan: Saluran Resmi & Konsultasi Desain (7 cols) */}
          <div className="lg:col-span-7 flex flex-col justify-between space-y-5 lg:pl-8 lg:border-l lg:border-border-subtle">
            <div className="space-y-1.5">
              <h3 className="text-sm font-display font-bold uppercase tracking-tight text-text-primary">
                Saluran Resmi &amp; Konsultasi Desain
              </h3>
              <p className="text-xs text-text-muted leading-relaxed">
                Ikuti rilisan terbaru atau konsultasikan kebutuhan sablon satuan maupun komunitas dengan tim workshop.
              </p>
            </div>

            {/* Frameless Hairline Channel List */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 divide-y sm:divide-y-0 border-t border-b border-border-subtle py-2">
              {/* 1. TikTok */}
              <a
                href={tiktokUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group py-3.5 flex items-center justify-between transition-colors hover:text-brand-accent"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-text-primary text-canvas flex items-center justify-center shrink-0">
                    <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298-.002.595.042.88.13V9.4a6.33 6.33 0 0 0-1-.08A6.34 6.34 0 0 0 3 15.66a6.34 6.34 0 0 0 10.82 4.49 6.27 6.27 0 0 0 1.84-4.48V8.71a8.21 8.21 0 0 0 4.93 1.63V6.89a4.83 4.83 0 0 1-1-.2z"/>
                    </svg>
                  </div>
                  <div>
                    <h4 className="font-semibold text-xs text-text-primary group-hover:text-brand-accent transition-colors">TikTok</h4>
                    <span className="text-[11px] text-text-muted">@kaoskami</span>
                  </div>
                </div>
                <ArrowUpRight size={14} className="text-text-muted group-hover:text-brand-accent transition-colors" />
              </a>

              {/* 2. Instagram */}
              <a
                href={instagramUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group py-3.5 flex items-center justify-between transition-colors hover:text-brand-accent"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#f09433] via-[#dc2743] to-[#bc1888] flex items-center justify-center text-white shrink-0">
                    <svg className="w-4 h-4 fill-white" viewBox="0 0 24 24">
                      <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                    </svg>
                  </div>
                  <div>
                    <h4 className="font-semibold text-xs text-text-primary group-hover:text-brand-accent transition-colors">Instagram</h4>
                    <span className="text-[11px] text-text-muted">@kaoskami.makassar</span>
                  </div>
                </div>
                <ArrowUpRight size={14} className="text-text-muted group-hover:text-brand-accent transition-colors" />
              </a>

              {/* 3. WhatsApp CS */}
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group py-3.5 flex items-center justify-between transition-colors hover:text-[#25D366]"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-[#25D366] flex items-center justify-center text-white shrink-0">
                    <MessageCircle size={17} />
                  </div>
                  <div>
                    <h4 className="font-semibold text-xs text-text-primary group-hover:text-[#25D366] transition-colors">WhatsApp CS</h4>
                    <span className="text-[11px] text-text-muted tabular-nums">{phoneDisplay}</span>
                  </div>
                </div>
                <ArrowUpRight size={14} className="text-text-muted group-hover:text-[#25D366] transition-colors" />
              </a>

              {/* 4. Facebook Community */}
              <a
                href={fbUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="group py-3.5 flex items-center justify-between transition-colors hover:text-[#1877F2]"
              >
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-full bg-[#1877F2] flex items-center justify-center text-white shrink-0">
                    <svg className="w-4 h-4 fill-white" viewBox="0 0 24 24">
                      <path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/>
                    </svg>
                  </div>
                  <div>
                    <h4 className="font-semibold text-xs text-text-primary group-hover:text-[#1877F2] transition-colors">Komunitas Facebook</h4>
                    <span className="text-[11px] text-text-muted">Kaos Kami Kreatif</span>
                  </div>
                </div>
                <ArrowUpRight size={14} className="text-text-muted group-hover:text-[#1877F2] transition-colors" />
              </a>
            </div>

            {/* Direct Contact Bar */}
            <div className="pt-1 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-text-muted">
              <span>Customer Care: <strong className="text-text-primary font-semibold tabular-nums">{phoneDisplay}</strong></span>
              <span>Email: <a href={`mailto:${SHOP_EMAIL}`} className="text-brand-accent hover:underline font-medium">{SHOP_EMAIL}</a></span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
};
