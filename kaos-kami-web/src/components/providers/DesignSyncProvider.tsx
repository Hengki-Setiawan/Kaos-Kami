"use client";
import { useEffect, useRef } from "react";
import { useConfiguratorStore } from "@/store/useConfiguratorStore";
import { scheduleAutosave, hydrateFromServer, claimGuestDesigns } from "@/lib/designSync";
import { useSession } from "@/lib/auth-client";

export const DesignSyncProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { data: session } = useSession();
  const sessionUserId = session?.user?.id || null;
  const decals = useConfiguratorStore((s) => s.decals);
  const activeApparel = useConfiguratorStore((s) => s.activeApparel);
  const selectedColor = useConfiguratorStore((s) => s.selectedColor);
  const selectedSize = useConfiguratorStore((s) => s.selectedSize);
  const viewMode = useConfiguratorStore((s) => s.viewMode);
  const lastUserIdRef = useRef<string | null | undefined>(undefined);

  // Hydrate & claim saat mount serta setiap kali status login berubah (login modal tanpa reload)
  useEffect(() => {
    if (lastUserIdRef.current === sessionUserId) return;
    lastUserIdRef.current = sessionUserId;
    (async () => {
      if (sessionUserId) {
        await claimGuestDesigns();
      }
      await hydrateFromServer();
    })();
  }, [sessionUserId]);

  // Autosave debounce 1.5s when in studio mode and decals/color/size changes
  useEffect(() => {
    if (viewMode !== "studio") return;
    // Don't autosave empty state on initial load
    if (decals.length === 0 && activeApparel === "tshirt") return;
    scheduleAutosave();
  }, [decals, activeApparel, selectedColor, selectedSize, viewMode]);

  return <>{children}</>;
};
