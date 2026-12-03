"use client";

import React, { useEffect, useState } from 'react';
import { Package, Clock, ExternalLink, RefreshCw, ChevronRight, CheckCircle2, Truck, Printer } from 'lucide-react';
import { GlassCard, Badge, HapticButton } from '@/components/ui';
import { haptic } from '@/lib/bridge/haptics';
import { mobileApiClient } from '@/lib/api/mobileApiClient';

export interface LocalOrderEntry {
  id: string;
  orderNumber: string;
  totalIdr: number;
  itemCount: number;
  deliveryMethod: string;
  status: string;
  createdAt: string;
  /**
   * Fallback review (kolom reviewNote BELUM ADA di server 21 Sep 2026):
   * diisi bila pemanggil punya note string-match [REVIEW...]/[DITOLAK...]
   * dari OrderStatusEvent; null = tak ada info tambahan.
   */
  reviewNote?: string | null;
  reviewKind?: 'REVIEW' | 'APPROVED' | 'REJECTED' | null;
}

/**
 * Label manusiawi status riwayat incl. REVIEW/ditolak/disetujui.
 * Polling tak ada di file ini (render-only) — murni label.
 */
export function humanizeHistoryStatus(entry: Pick<LocalOrderEntry, 'status' | 'reviewKind' | 'reviewNote'>): { label: string; variant: 'success' | 'warning' | 'production' | 'neutral' } {
  const note = entry.reviewNote || '';
  if (entry.reviewKind === 'REJECTED' || /(\[DITOLAK|ditolak|REJECTED)/i.test(note) || entry.status === 'REJECTED') {
    return { label: 'Ditolak', variant: 'neutral' };
  }
  if (entry.reviewKind === 'REVIEW' || /(\[REVIEW|REVIEW:|OVERSELL|triase)/i.test(note)) {
    return { label: 'Review Admin', variant: 'warning' };
  }
  if (
    entry.reviewKind === 'APPROVED' ||
    entry.status === 'PENDING_PAYMENT' ||
    /(disetujui|diterima|siap dibayar)/i.test(note)
  ) {
    return { label: 'Siap Dibayar', variant: 'warning' };
  }
  if (entry.status === 'COMPLETED') return { label: 'Selesai', variant: 'success' };
  if (entry.status === 'CANCELLED' || entry.status === 'REFUNDED') return { label: 'Dibatalkan', variant: 'neutral' };
  return { label: 'Diproses', variant: 'production' };
}

export function UserOrderHistory({
  onSelectOrder,
  onNewOrder,
}: {
  onSelectOrder: (orderId: string) => void;
  onNewOrder?: () => void;
}) {
  const [orders, setOrders] = useState<LocalOrderEntry[]>([]);

  const loadHistory = async () => {
    try {
      const raw = localStorage.getItem('kaoskami_order_history');
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          setOrders(parsed);
        }
      }
    } catch {}

    // Prioritaskan riwayat nyata dari Turso saat akun login (/api/mobile/orders).
    try {
      const remote = await mobileApiClient.getMyOrders();
      if (remote.ok && Array.isArray(remote.orders) && remote.orders.length > 0) {
        const mapped: LocalOrderEntry[] = remote.orders.map((o: any) => ({
          id: String(o.id),
          orderNumber: String(o.orderNumber || o.id),
          totalIdr: Number(o.totalIdr || 0),
          itemCount: Array.isArray(o.items)
            ? o.items.reduce((acc: number, it: any) => acc + Number(it?.quantity || 0), 0) || 1
            : 1,
          deliveryMethod: String(o.deliveryMethod || 'PICKUP'),
          status: String(o.status || 'DESIGN_REVIEW'),
          createdAt: String(o.createdAt || new Date().toISOString()),
          reviewNote: typeof o.reviewNote === 'string' ? o.reviewNote : null,
        }));
        setOrders(mapped);
        try {
          localStorage.setItem('kaoskami_order_history', JSON.stringify(mapped.slice(0, 30)));
        } catch {}
        return;
      }
    } catch {}

    // Fallback jujur: order aktif yg belum masuk history ditandai LOKAL
    // (total/status tak dikarang — diklik untuk muat status server).
    try {
      const hasAny = Boolean(localStorage.getItem('kaoskami_order_history'));
      const activeOid = localStorage.getItem('kaoskami_active_order');
      if (!hasAny && activeOid) {
        setOrders([
          {
            id: activeOid,
            orderNumber: `#${activeOid.slice(-8).toUpperCase()} (lokal)`,
            totalIdr: 0,
            itemCount: 1,
            deliveryMethod: '-',
            status: 'MENUNGGU_STATUS_SERVER',
            createdAt: new Date().toISOString(),
          } as any,
        ]);
      }
    } catch {}
  };

  useEffect(() => {
    void loadHistory();
  }, []);

  if (orders.length === 0) {
    return (
      <GlassCard className="p-6 text-center space-y-3 select-none">
        <div className="w-12 h-12 rounded-2xl bg-orange-500/10 text-[#FF6B35] flex items-center justify-center mx-auto">
          <Package className="w-6 h-6" />
        </div>
        <div>
          <h3 className="text-sm font-bold text-white font-sans">Belum Ada Riwayat Pesanan</h3>
          <p className="text-[11px] text-zinc-400 mt-1">
            Pesanan sablon DTF yang Anda selesaikan akan otomatis tercatat dan tersimpan rapi di HP.
          </p>
        </div>
        {onNewOrder && (
          <HapticButton
            variant="primary"
            onClick={onNewOrder}
            className="w-full py-2.5 text-xs font-bold"
          >
            Mulai Desain Kaos
          </HapticButton>
        )}
      </GlassCard>
    );
  }

  return (
    <div className="space-y-2.5 select-none">
      <div className="flex items-center justify-between px-1">
        <span className="text-xs font-bold text-white font-sans">
          Riwayat ({orders.length} Pesanan)
        </span>
        <button
          onClick={() => {
            haptic.tap();
            void loadHistory();
          }}
          className="text-[11px] text-zinc-400 hover:text-white flex items-center gap-1"
        >
          <RefreshCw className="w-3 h-3" /> Segarkan
        </button>
      </div>

      <div className="space-y-2">
        {orders.map((ord) => {
          const dateStr = (() => {
            try {
              return new Date(ord.createdAt).toLocaleDateString('id-ID', {
                day: 'numeric',
                month: 'short',
                year: 'numeric',
              });
            } catch {
              return ord.createdAt;
            }
          })();

          return (
            <GlassCard
              key={ord.id}
              interactive
              onClick={() => {
                haptic.tap();
                onSelectOrder(ord.id);
              }}
              className="p-3.5 space-y-2"
            >
              <div className="flex items-center justify-between border-b border-zinc-800/80 pb-2">
                <span className="text-xs font-extrabold text-white font-mono">{ord.orderNumber}</span>
                {(() => {
                  const h = humanizeHistoryStatus(ord);
                  return <Badge variant={h.variant}>{h.label}</Badge>;
                })()}
              </div>

              {/* Alasan tolak / catatan review (teks admin, fallback string-match). */}
              {(() => {
                const h = humanizeHistoryStatus(ord);
                if ((h.label === 'Ditolak' || h.label === 'Review Admin') && ord.reviewNote) {
                  return (
                    <p className={`text-[11px] leading-snug rounded-xl px-2.5 py-2 border ${h.label === 'Ditolak' ? 'bg-red-500/10 border-red-500/25 text-red-300' : 'bg-amber-500/10 border-amber-500/25 text-amber-300'}`}>
                      {h.label === 'Ditolak' ? 'Alasan admin: ' : 'Catatan: '}{ord.reviewNote}
                    </p>
                  );
                }
                return null;
              })()}

              {/* Tombol bayar bila approved (PENDING_PAYMENT ter-ACC) → tracker. */}
              {humanizeHistoryStatus(ord).label === 'Siap Dibayar' && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    haptic.tapHeavy();
                    onSelectOrder(ord.id);
                  }}
                  className="w-full py-2 rounded-xl bg-emerald-500 text-white text-xs font-bold"
                >
                  Bayar Sekarang
                </button>
              )}

              <div className="flex items-center justify-between text-xs">
                <div>
                  <p className="text-[11px] text-zinc-300 font-medium">
                    {ord.itemCount} Kaos • {ord.deliveryMethod}
                  </p>
                  <p className="text-[10px] text-zinc-500 mt-0.5">{dateStr}</p>
                </div>
                <div className="text-right">
                  {ord.totalIdr > 0 && (
                    <span className="font-bold text-[#FF6B35] block">
                      Rp {ord.totalIdr.toLocaleString('id-ID')}
                    </span>
                  )}
                  <span className="text-[10px] text-zinc-400 flex items-center justify-end gap-0.5 mt-0.5">
                    Pantau Live <ChevronRight className="w-3 h-3 text-[#FF6B35]" />
                  </span>
                </div>
              </div>
            </GlassCard>
          );
        })}
      </div>
    </div>
  );
}
