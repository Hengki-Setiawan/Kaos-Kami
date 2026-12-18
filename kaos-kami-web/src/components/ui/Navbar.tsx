"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { useCartStore } from "@/store/useCartStore";
import { useShallow } from "zustand/shallow";
import { Sun, Moon, Menu, X, User as UserIcon, ShoppingBag, ShieldCheck, Smartphone, Bell } from "lucide-react";
import { AuthModal } from "@/components/ui/AuthModal";
import { CartDrawer } from "@/components/ui/CartDrawer";
import { UserNotificationBell } from "@/components/ui/UserNotificationBell";
import { useSession } from "@/lib/auth-client";
import { APK_DOWNLOAD_URL } from "@/lib/shop";
import { Z_CLASS_NAV } from "@/lib/zIndex";

import { AnnouncementTicker } from "@/components/ui/AnnouncementTicker";

export const Navbar: React.FC = () => {
  const pathname = usePathname();
  const isDashboardRoute = pathname?.startsWith("/dashboard");
  const [mounted, setMounted] = React.useState(false);
  const [isAuthOpen, setIsAuthOpen] = React.useState(false);
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const [isScrolled, setIsScrolled] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
    const handleOpenAuth = () => setIsAuthOpen(true);
    window.addEventListener("open-auth-modal", handleOpenAuth);
    return () => window.removeEventListener("open-auth-modal", handleOpenAuth);
  }, []);

  // Scroll-aware: bg solid setelah scrollY > 20 (struktur header dipertahankan).
  React.useEffect(() => {
    const onScroll = () => setIsScrolled(window.scrollY > 20);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const { data: session } = useSession();
  const userRole = (session?.user as any)?.role || "CUSTOMER";
  const isAdmin =
    ["ADMIN", "SUPER_ADMIN", "PRODUCTION_STAFF"].includes(userRole) ||
    session?.user?.email === "hengkishadow@gmail.com" ||
    session?.user?.email === "admin@kaoskami.biz.id";
  // Badge reaktif: subscribe `items` langsung (hitung qty via reduce) agar
  // badge update tiap add/remove/updateQuantity. JANGAN subscribe getTotalCount
  // (referensi fungsi stabil → tak memicu render ulang saat isi berubah).
  const { cartCount, openCart } = useCartStore(
    useShallow((s) => ({
      cartCount: s.items.reduce((acc, item) => acc + (item.quantity || 0), 0),
      openCart: s.openCart,
    }))
  );

  // Catatan: `activePhase` SENGAJA tidak di-subscribe di Navbar — hanya dipakai
  // di Studio; subscribe di sini menyebabkan render ulang sia-sia tiap ganti fase.
  const {
    studioTheme,
    setStudioTheme,
    isHideWebsiteUI,
    toggleHideWebsiteUI,
    adminViewMode,
    setAdminViewMode,
  } = useConfiguratorStore(
    useShallow((s) => ({
      studioTheme: s.studioTheme,
      setStudioTheme: s.setStudioTheme,
      isHideWebsiteUI: s.isHideWebsiteUI,
      toggleHideWebsiteUI: s.toggleHideWebsiteUI,
      adminViewMode: s.adminViewMode,
      setAdminViewMode: s.setAdminViewMode,
    }))
  );

  const isLight = studioTheme === "gallery";

  // 5x Klik Logo untuk memicu Secret PIN Bypass Modal (Super Admin & User)
  // P0.1 (23 Okt 2026): dispatcher 5-klik logo → modal PIN rahasia DIHAPUS permanen
  // (keputusan owner: route /api/auth/pin-bypass dihapus; tidak ada pintu masuk tanpa kredensial).

  return (
    <>
    <div className={`fixed top-0 inset-x-0 w-full ${Z_CLASS_NAV} pointer-events-none flex flex-col`}>
      <AnnouncementTicker />
      <header
        className={`w-full h-16 pointer-events-auto backdrop-blur-xl border-b transition-[background-color,border-color,opacity,box-shadow] duration-300 ${
          isScrolled
            ? "bg-white/95 dark:bg-[#0B0C10]/95 border-slate-200 dark:border-white/15 shadow-sm"
            : "bg-white/90 dark:bg-[#0B0C10]/80 border-slate-200/80 dark:border-white/10"
        } text-text-primary ${
          isHideWebsiteUI ? "opacity-30 hover:opacity-100" : "opacity-100"
        }`}
      >
        <div className="max-w-7xl mx-auto h-full px-4 sm:px-8 flex items-center justify-between">
          {/* Left: Brand Logo & Navigation Links (Left-Aligned to prevent any overlap) */}
          <div className="flex items-center gap-6 xl:gap-8 shrink-0">
        <Link
          href="/"
          className="hover:opacity-85 transition-opacity flex items-center shrink-0 cursor-pointer select-none"
          title="Kaos Kami Studio"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- logo adaptif tema via CSS; kedua img ada di SSR sehingga 0 hydration mismatch */}
          <img
            src="/brand/logo-white-clean.png"
            alt="Kaos Kami"
            className="h-8 sm:h-9 w-auto object-contain logo-dark-mode"
          />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/brand/logo-black-clean.png"
            alt="Kaos Kami"
            className="h-8 sm:h-9 w-auto object-contain logo-light-mode"
          />
        </Link>

        {/* Navigation Links (Selaras Bahasa Indonesia) */}
        <nav
          className="hidden lg:flex items-center space-x-6 text-sm font-sans"
          aria-label="Navigasi utama"
        >
          <Link
            href="/"
            onClick={(e) => {
              if (window.location.pathname === "/") {
                e.preventDefault();
                window.scrollTo({ top: 0, behavior: "smooth" });
              }
            }}
            className="text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors font-semibold py-1 nav-sliding-underline"
          >
            Beranda
          </Link>
          <Link
            href="/#etalase"
            onClick={(e) => {
              if (window.location.pathname === "/") {
                const el = document.getElementById("etalase");
                if (el) {
                  e.preventDefault();
                  el.scrollIntoView({ behavior: "smooth" });
                }
              }
            }}
            className="text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors font-semibold py-1 nav-sliding-underline"
          >
            Katalog
          </Link>
          <Link
            href="/#tentang-kami"
            onClick={(e) => {
              if (window.location.pathname === "/") {
                const el = document.getElementById("tentang-kami");
                if (el) {
                  e.preventDefault();
                  el.scrollIntoView({ behavior: "smooth" });
                }
              }
            }}
            className="text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors font-semibold py-1 nav-sliding-underline"
          >
            Tentang Kami
          </Link>
          {mounted && session?.user && (
            <Link
              href="/dashboard/orders"
              className="text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors font-semibold py-1 nav-sliding-underline"
            >
              Pesanan Saya
            </Link>
          )}
        </nav>
      </div>

      {/* Right Control Bar (Clean, Minimal, Height-Unified h-10) */}
      <div className="flex items-center space-x-2 sm:space-x-2.5">
        {/* Lonceng notifikasi interaktif user: HANYA bila login dan di luar halaman /dashboard (sudah ada di header dashboard) */}
        {mounted && session?.user && !isDashboardRoute && <UserNotificationBell />}

        {/* Shopping Cart Button: Bersih menyatu dengan header */}
        {mounted && (
          <button
            onClick={openCart}
            className="relative w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 hover:text-brand-accent transition-colors flex items-center justify-center shrink-0 cursor-pointer"
            title="Keranjang Belanja"
            aria-label="Keranjang Belanja"
          >
            <ShoppingBag size={17} />
            {cartCount > 0 && (
              <span
                key={cartCount}
                className="animate-number-pop absolute top-0 right-0 min-w-4 h-4 px-1 rounded-full bg-brand-accent text-white text-[9px] font-mono font-bold tabular-nums flex items-center justify-center shadow-xs"
              >
                {cartCount > 99 ? "99+" : cartCount}
              </span>
            )}
          </button>
        )}

        {/* Light / Dark Mode Quick Toggle */}
        <button
          onClick={() => setStudioTheme(isLight ? "obsidian" : "gallery")}
          className="max-[379px]:hidden w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 hover:text-slate-950 dark:hover:text-white transition-colors flex items-center justify-center shrink-0 cursor-pointer"
          title={mounted ? (isLight ? "Mode Gelap (Obsidian)" : "Mode Terang (Gallery)") : "Ganti Tema"}
          aria-label="Toggle Light/Dark Mode"
          suppressHydrationWarning
        >
          {mounted ? (
            isLight ? <Moon size={16} className="text-slate-700" /> : <Sun size={16} className="text-brand-accent" />
          ) : (
            <Sun size={16} className="text-brand-accent" />
          )}
        </button>

        {/* Admin Quick Jump Pill / Mode Pelanggan Switcher — Selaras palet Slate/Cobalt */}
        {mounted && isAdmin && (
          adminViewMode === "admin" ? (
            <Link
              href="/admin"
              className="group h-9 flex items-center gap-1.5 px-3 rounded-full font-sans text-xs font-semibold whitespace-nowrap border transition-colors active:scale-[0.97]
                bg-slate-900 text-white border-slate-900 hover:bg-slate-800
                dark:bg-white/10 dark:text-white dark:border-white/15 dark:hover:bg-white/20 shrink-0"
              title="Buka Dashboard Admin & Workshop DTF"
            >
              <ShieldCheck size={13} className="text-emerald-400 shrink-0" />
              <span>Admin</span>
            </Link>
          ) : (
            <button
              onClick={() => setAdminViewMode("admin")}
              className="group h-9 flex items-center gap-1.5 px-3 rounded-full font-sans text-xs font-semibold border transition-colors active:scale-[0.97]
                bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100
                dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/40 shrink-0 cursor-pointer"
              title="Sedang dalam mode pratinjau pembeli. Klik untuk kembali ke Mode Admin."
            >
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
              <span>Mode Pembeli</span>
            </button>
          )
        )}

        {/* User Account: Langsung ke Dashboard saat login, atau buka modal saat belum login */}
        {mounted && session?.user ? (
          <Link
            href="/dashboard/orders"
            className="h-9 flex items-center gap-1.5 px-3 rounded-full font-sans text-xs font-semibold border bg-slate-50 dark:bg-white/5 border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:border-brand-accent/50 hover:text-brand-accent transition-colors shrink-0 cursor-pointer"
            title={`Dashboard Pesanan: ${session.user.name}`}
            aria-label="Buka Dashboard Pesanan"
          >
            <UserIcon size={14} className="text-brand-accent shrink-0" />
            <span className="hidden sm:inline normal-case tracking-normal">
              {session.user.name?.split(" ")[0]}
            </span>
          </Link>
        ) : (
          <button
            onClick={() => setIsAuthOpen(true)}
            className="h-9 flex items-center gap-1.5 px-3.5 rounded-full font-sans text-xs font-semibold border bg-white dark:bg-white/5 border-slate-200 dark:border-white/15 text-slate-800 dark:text-slate-100 hover:border-slate-300 dark:hover:border-white/30 transition-colors shrink-0 cursor-pointer"
            title="Masuk / Daftar Akun"
            aria-label="Masuk Akun Pengguna"
          >
            <UserIcon size={14} />
            <span className="hidden sm:inline normal-case tracking-normal">
              Masuk
            </span>
          </button>
        )}

        {/* Tablet / Mobile hamburger */}
        <button
          onClick={() => setIsMenuOpen((v) => !v)}
          className="lg:hidden w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 text-slate-700 dark:text-slate-300 transition-colors flex items-center justify-center"
          aria-label={isMenuOpen ? "Tutup menu" : "Buka menu"}
          aria-expanded={isMenuOpen}
        >
          {isMenuOpen ? <X size={17} /> : <Menu size={17} />}
        </button>

        {/* Enter 3D Studio */}
        <Link
          href="/studio"
          className="hidden sm:inline-flex items-center justify-center h-9 px-4 rounded-full font-sans text-xs font-semibold bg-brand-accent text-white shadow-xs hover:brightness-110 active:scale-[0.97] transition-[filter,transform] shrink-0"
          aria-label="Buka Studio 3D"
        >
          <span>Studio 3D</span>
        </Link>
      </div>
    </div>

    {/* Mobile / Tablet dropdown menu (100% solid anti tembus pandang) */}
      {isMenuOpen && (
        <nav
          className="lg:hidden absolute top-full left-0 right-0 bg-white dark:bg-[#0B0C10] border-b border-border-strong px-4 py-4 flex flex-col gap-1.5 font-sans text-sm shadow-2xl z-50"
          aria-label="Mobile navigation"
        >
          {/* Link Studio 3D primer di mobile menu agar mudah diakses di layar ponsel */}
          <Link
            href="/studio"
            onClick={() => setIsMenuOpen(false)}
            className="px-3.5 py-2.5 rounded-xl text-white bg-brand-accent font-sans font-bold text-sm transition-[color,background-color,border-color,opacity,transform,box-shadow] flex items-center justify-between mb-1 shadow-sm"
          >
            <span>Studio 3D Mockup</span>
            <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/20 font-bold uppercase tracking-wider">3D</span>
          </Link>

          {mounted && isAdmin && (
            <Link
              href="/admin"
              onClick={() => setIsMenuOpen(false)}
              className="px-3 py-2.5 rounded-xl text-amber-400 bg-amber-500/10 border border-amber-500/30 font-sans font-medium text-sm normal-case tracking-normal transition-colors flex items-center justify-between mb-1"
            >
              <span className="flex items-center gap-2">
                <ShieldCheck size={15} />
                Admin Panel & Workshop
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500 text-black font-sans font-bold">OPS</span>
            </Link>
          )}
          {[
            { href: "/", label: "Beranda" },
            { href: "/#etalase", label: "Katalog" },
            { href: "/#tentang-kami", label: "Tentang Kami" },
            ...(mounted && session?.user ? [{ href: "/dashboard/orders", label: "Pesanan Saya" }] : []),
          ].map((l) => (
            <Link
              key={l.href}
              href={l.href}
              onClick={() => setIsMenuOpen(false)}
              className="px-3.5 py-2.5 rounded-xl text-text-muted hover:text-text-primary hover:bg-surface/60 font-medium text-sm transition-colors"
            >
              {l.label}
            </Link>
          ))}
          <a
            href={APK_DOWNLOAD_URL}
            target="_blank"
            rel="noopener noreferrer"
            download="kaos-kami.apk"
            onClick={() => setIsMenuOpen(false)}
            className="mt-1 px-3 py-2.5 rounded-xl text-brand-accent bg-brand-accent/10 border border-brand-accent/30 font-sans font-medium text-sm normal-case tracking-normal transition-colors flex items-center gap-2"
          >
            <Smartphone size={14} />
            <span>Download Android App</span>
            <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-brand-accent/15 text-brand-accent border border-brand-accent/25 leading-none">
              BETA
            </span>
          </a>
        </nav>
      )}
    </header>
    </div>

    {/* Cart Drawer */}
    <CartDrawer />

    {/* Auth Dialog Modal */}
    <AuthModal isOpen={isAuthOpen} onClose={() => setIsAuthOpen(false)} />
    </>
  );
};
