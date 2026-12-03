"use client";

import React, { useState } from 'react';
import { Eye, EyeOff, LogIn, ExternalLink } from 'lucide-react';
import { BottomSheet, HapticButton } from '@/components/ui';
import { mobileApiClient, API_BASE_URL } from '@/lib/api/mobileApiClient';
import { openInAppBrowser } from '@/lib/bridge/browser';
import { haptic } from '@/lib/bridge/haptics';
import { setStoredUserId } from '@/lib/offline/persistentKeys';
import { refreshPushTokenBinding } from '@/lib/bridge/push';

export interface MobileCustomerAuthSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAuthSuccess?: (user: { id: string; name: string; email: string; role: string }) => void;
  onNotify?: (msg: string) => void;
}

export function MobileCustomerAuthSheet({
  open,
  onOpenChange,
  onAuthSuccess,
  onNotify,
}: MobileCustomerAuthSheetProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [oauthBusy, setOauthBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handlePasswordLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    haptic.tapMedium();
    try {
      const res = await mobileApiClient.customerSignIn(identifier, password);
      if (!res.ok || !res.user) {
        setError(res.error || 'Email/WA atau password salah.');
        haptic.warning();
        return;
      }
      await setStoredUserId(res.user.id).catch(() => {});
      void refreshPushTokenBinding(res.user.id).catch(() => {});
      try {
        window.dispatchEvent(new Event('kaoskami:auth-updated'));
      } catch {}
      haptic.success();
      onNotify?.(`Masuk sebagai ${res.user.name || res.user.email}.`);
      onAuthSuccess?.(res.user);
      onOpenChange(false);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleLogin = async () => {
    setError(null);
    setOauthBusy(true);
    haptic.tapMedium();
    try {
      const res = await mobileApiClient.startGoogleOAuth();
      if (!res.ok || !res.url) {
        setError(res.error || 'Gagal memulai login Google.');
        return;
      }
      await openInAppBrowser(res.url);
    } finally {
      setOauthBusy(false);
    }
  };

  return (
    <BottomSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Masuk Akun Kaos Kami"
      description="Masuk untuk checkout, simpan desain 3D cloud, dan lacak pesanan lintas perangkat."
    >
      <div className="space-y-4 py-2 pb-6">
        <HapticButton
          variant="glass"
          hapticStyle="tapMedium"
          disabled={oauthBusy}
          onClick={handleGoogleLogin}
          className="w-full flex items-center justify-center gap-2.5 py-3 border-zinc-700/80 hover:border-[#FF6B35]/60 text-xs font-bold"
        >
          <span>{oauthBusy ? 'Membuka Google…' : 'Masuk / Daftar Cepat dengan Google'}</span>
        </HapticButton>

        <div className="flex items-center gap-2">
          <div className="h-px flex-1 bg-zinc-800" />
          <span className="text-[10px] text-zinc-500 uppercase font-mono">atau Email / WA</span>
          <div className="h-px flex-1 bg-zinc-800" />
        </div>

        <form onSubmit={handlePasswordLogin} className="space-y-3">
          <div>
            <label className="text-xs font-semibold text-zinc-300 block mb-1">
              Email, Username, atau No. WA
            </label>
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="nama@email.com atau 0812..."
              autoComplete="username"
              className="w-full px-3.5 py-3 rounded-xl bg-zinc-900 border border-zinc-700/80 text-white text-sm outline-none focus:border-[#FF6B35]"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-zinc-300 block mb-1">Password</label>
            <div className="relative">
              <input
                type={showPass ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 6 karakter"
                autoComplete="current-password"
                className="w-full px-3.5 py-3 pr-11 rounded-xl bg-zinc-900 border border-zinc-700/80 text-white text-sm outline-none focus:border-[#FF6B35]"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Sembunyikan password' : 'Lihat password'}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-zinc-400 hover:text-white"
              >
                {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}

          <HapticButton
            type="submit"
            variant="primary"
            disabled={loading || !identifier.trim() || password.length < 6}
            className="w-full py-3.5 text-xs font-bold flex items-center justify-center gap-2"
          >
            <LogIn className="w-4 h-4" />
            <span>{loading ? 'Memverifikasi Sesi…' : 'Masuk ke Akun'}</span>
          </HapticButton>
        </form>

        <button
          type="button"
          onClick={() => {
            haptic.tap();
            void openInAppBrowser(`${API_BASE_URL}/dashboard`);
          }}
          className="w-full py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-[11px] text-zinc-300 hover:text-white flex items-center justify-center gap-1.5"
        >
          <span>Daftar Akun Baru via Web (Email OTP)</span>
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>
    </BottomSheet>
  );
}
