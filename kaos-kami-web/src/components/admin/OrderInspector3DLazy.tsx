"use client";

import dynamic from "next/dynamic";
import type { OrderInspector3DProps } from "./OrderInspector3D";

const OrderInspector3DLazy = dynamic<OrderInspector3DProps>(
  () => import("./OrderInspector3D"),
  {
    ssr: false,
    loading: () => (
      <div className="h-[320px] w-full rounded-xl bg-surface-elevated border border-border-subtle animate-pulse flex items-center justify-center text-xs text-text-muted">
        Memuat Inspektur 3D...
      </div>
    ),
  }
);

export default OrderInspector3DLazy;
