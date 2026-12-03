import { describe, it, expect, beforeEach } from "vitest";
import { useCartStore } from "./useCartStore";

describe("useCartStore multi-pending QRIS", () => {
  beforeEach(() => {
    useCartStore.getState().clearPendingQrisOrders();
  });

  it("stores multiple pending QRIS orders newest-first and deduplicates by orderId", () => {
    const future = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
    const store = useCartStore.getState();

    store.addPendingQrisOrder({
      orderId: "ord_1",
      orderNumber: "KK-1001",
      amountIdr: 10000,
      qrString: "00020101...",
      expiredAt: future,
      cancelToken: "tok1",
    });

    store.addPendingQrisOrder({
      orderId: "ord_2",
      orderNumber: "KK-1002",
      amountIdr: 120000,
      qrString: "00020102...",
      expiredAt: future,
      cancelToken: "tok2",
    });

    // Re-adding ord_1 moves it to the top without duplicating
    store.addPendingQrisOrder({
      orderId: "ord_1",
      orderNumber: "KK-1001",
      amountIdr: 10000,
      qrString: "00020101-updated",
      expiredAt: future,
      cancelToken: "tok1",
    });

    const list = useCartStore.getState().pendingQrisOrders;
    expect(list).toHaveLength(2);
    expect(list[0]?.orderId).toBe("ord_1");
    expect(list[0]?.qrString).toBe("00020101-updated");
    expect(list[1]?.orderId).toBe("ord_2");
  });

  it("prunes expired orders on add and removes single orders cleanly", () => {
    const future = new Date(Date.now() + 3600_000).toISOString();
    const past = new Date(Date.now() - 10_000).toISOString();
    const store = useCartStore.getState();

    store.addPendingQrisOrder({
      orderId: "ord_old",
      orderNumber: "KK-OLD",
      amountIdr: 10000,
      expiredAt: past,
    });
    store.addPendingQrisOrder({
      orderId: "ord_keep",
      orderNumber: "KK-KEEP",
      amountIdr: 10000,
      expiredAt: future,
    });
    store.addPendingQrisOrder({
      orderId: "ord_del",
      orderNumber: "KK-DEL",
      amountIdr: 20000,
      expiredAt: future,
    });

    expect(useCartStore.getState().pendingQrisOrders.map((o) => o.orderId)).toEqual(["ord_del", "ord_keep"]);
    useCartStore.getState().removePendingQrisOrder("ord_del");
    expect(useCartStore.getState().pendingQrisOrders.map((o) => o.orderId)).toEqual(["ord_keep"]);
  });
});
