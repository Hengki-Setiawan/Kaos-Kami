import { create } from "zustand";
import {
  PRODUCT_COLORS,
  APPAREL_CATALOG,
  type ApparelType,
  type StudioTheme,
  type MaterialFinish,
  type LightingPreset,
  type CameraViewPreset,
  type DecalLayer,
  type DecalTargetSide,
  type SavedMockupDesign,
} from "@/lib/constants";
import { calculate6VariablePrice, materialFinishToPricing } from "@/lib/pricingEngine";
import { collectDecalMasters } from "@/lib/imageEditPipeline";

export type ViewMode = "story" | "studio";
export type InteractionTool = "rotate" | "pan";
export type DrawerPosition = "right" | "left";


export type TestLabMode =
  | "none"
  | "stretch"
  | "flashlight"
  | "windtunnel"
  | "ghost_walk"
  | "ghost_run"
  | "fold"
  | "stitch"
  | "heatmap";
export type SpecialInkEffect = "standard" | "reflective3m" | "glow" | "goldfoil" | "holographic";
export type StretchDirection = "horizontal" | "vertical" | "biaxial";
export type WindDirection = "front" | "side" | "up";

// Ariyan preset (genP/genS) + Afilah multi-part hooks
export const LOGO_POSITION_PRESETS = [-0.075, 0, 0.075] as const;
export const LOGO_SCALE_PRESETS = [0.09, 0.12, 0.17] as const;
export type LogoPresetIndex = 0 | 1 | 2;

interface ConfiguratorState {
  // Navigation & Mockup Mode
  viewMode: ViewMode;
  activePhase: number;
  isHideWebsiteUI: boolean; // Fullscreen clean mockup mode

  // Drawer Panel Docking & Minimize State
  isDrawerCollapsed: boolean;
  drawerPosition: DrawerPosition;
  interactionTool: InteractionTool;

  // Apparel Model Selection
  activeApparel: ApparelType;
  selectedColor: string;
  activeColorName: string;
  selectedSize: string;

  // Model Sandbox Transform Offsets (Controlled bounds: -0.75 to 0.75)
  modelPosX: number;
  modelPosY: number;
  modelScale: number;
  modelRotY: number; // 0 to 360 degrees manual rotation

  // Multi-Decal Sandbox Layers
  decals: DecalLayer[];
  selectedDecalId: string | null;

  // Multi-part coloring (Afilah) — body/sleeves/hood per-part
  partColors: Record<string, string>;
  activeColorMode: "single" | "multi-part";

  // Ariyan mobile + preset indices
  logoPresetPos: LogoPresetIndex;
  logoPresetScale: LogoPresetIndex;
  isMobile: boolean;

  // Saved Designs Suite
  savedDesigns: SavedMockupDesign[];

  // Legacy Decal Stubs
  frontGraphicUrl: string | null;
  backGraphicUrl: string | null;

  // Sandbox Studio Controls
  studioTheme: StudioTheme;
  materialFinish: MaterialFinish;
  lightingPreset: LightingPreset;
  // M2.9: toggle "akurat warna" pre-cetak — true = matikan Bloom+Vignette
  // (SMAA tetap) + exposure sudah kunci 1.0, agar mockup = warna cetak.
  isAccurateColor: boolean;
  isWireframe: boolean;
  isRotating: boolean;
  cameraPreset: CameraViewPreset | null;
  activeViewSide: DecalTargetSide;
  isStudio3DReady: boolean;
  studioLoadProgress: number;

  // Mode Tampilan Admin vs Pelanggan (Simulasi / Pratinjau Pembeli)
  adminViewMode: "admin" | "customer";
  setAdminViewMode: (mode: "admin" | "customer") => void;

  // Actions
  setIsStudio3DReady: (ready: boolean) => void;
  setStudioLoadProgress: (progress: number) => void;
  setActiveViewSide: (side: DecalTargetSide) => void;
  setViewMode: (mode: ViewMode) => void;
  setActivePhase: (phase: number) => void;
  setIsHideWebsiteUI: (hide: boolean) => void;
  toggleHideWebsiteUI: () => void;

  // Drawer & Tool Actions
  setIsDrawerCollapsed: (collapsed: boolean) => void;
  toggleDrawerCollapsed: () => void;
  setDrawerPosition: (pos: DrawerPosition) => void;
  toggleDrawerPosition: () => void;
  setInteractionTool: (tool: InteractionTool) => void;

  setActiveApparel: (apparel: ApparelType) => void;
  setSelectedColor: (hex: string, name?: string) => void;
  setSelectedSize: (size: string) => void;

  // Transform Actions
  setModelPosX: (x: number) => void;
  setModelPosY: (y: number) => void;
  setModelScale: (scale: number) => void;
  setModelRotY: (deg: number) => void;
  alignModel: (alignment: "left" | "center" | "right") => void;
  nudgeModel: (deltaX: number, deltaY: number) => void;
  resetModelTransform: () => void;

  // Decal Management
  addDecal: (decal: Omit<DecalLayer, "id">) => string;
  updateDecal: (id: string, partial: Partial<DecalLayer>) => void;
  removeDecal: (id: string) => void;
  // Bulk-load (dipakai inspector admin): ganti seluruh layers sekaligus.
  loadDecals: (decals: DecalLayer[]) => void;
  setSelectedDecalId: (id: string | null) => void;
  setFrontGraphicUrl: (url: string | null) => void;
  setBackGraphicUrl: (url: string | null) => void;

  // Saved Designs Actions
  editingDesignId: string | null;
  editingDesignTitle: string | null;
  setEditingDesign: (id: string | null, title?: string | null) => void;
  saveCurrentDesign: (
    title?: string,
    previewUrl?: string,
    overrideId?: string,
    previewBackUrl?: string
  ) => string;
  /** Sinkron 1 entri lokal ke server; kembalikan serverId / status kuota jujur. */
  syncDesignToServer: (localId: string) => Promise<{
    serverId?: string;
    quotaExceeded?: boolean;
    error?: string;
  }>;
  loadSavedDesign: (id: string) => void;
  duplicateSavedDesign: (id: string) => string;
  deleteSavedDesign: (id: string) => void;
  // Status autosave (indikator UI): idle | saving | saved | error.
  syncStatus: "idle" | "saving" | "saved" | "error";
  setSyncStatus: (s: "idle" | "saving" | "saved" | "error") => void;

  // Studio Environment Actions
  setStudioTheme: (theme: StudioTheme) => void;
  setMaterialFinish: (finish: MaterialFinish) => void;
  setLightingPreset: (preset: LightingPreset) => void;
  setAccurateColor: (v: boolean) => void;
  setIsWireframe: (wireframe: boolean) => void;
  toggleWireframe: () => void;
  setIsRotating: (rotating: boolean) => void;
  toggleRotating: () => void;
  setCameraPreset: (preset: CameraViewPreset | null) => void;

  // Afilah multi-part + Ariyan preset
  setPartColor: (partId: string, hex: string) => void;
  setColorMode: (mode: "single" | "multi-part") => void;
  resetPartColors: () => void;
  setLogoPresetPos: (idx: LogoPresetIndex) => void;
  setLogoPresetScale: (idx: LogoPresetIndex) => void;
  setIsMobile: (v: boolean) => void;
  applyLogoPreset: (posIndex?: LogoPresetIndex) => void;
  isGizmoDragging: boolean;
  setGizmoDragging: (v: boolean) => void;
  isGizmoVisible: boolean;
  setIsGizmoVisible: (v: boolean) => void;
  toggleGizmoVisible: () => void;
  isSizeGuideOpen: boolean;
  setIsSizeGuideOpen: (open: boolean) => void;
  toggleSizeGuide: () => void;
  isClothLabOpen: boolean;
  setIsClothLabOpen: (open: boolean) => void;
  toggleClothLab: () => void;
  isExportModalOpen: boolean;
  setIsExportModalOpen: (open: boolean) => void;
  toggleExportModal: () => void;
  animationPreset: "static" | "wind" | "walking" | "knit";
  animationSpeed: number;
  setAnimationPreset: (p: "static" | "wind" | "walking" | "knit") => void;
  setAnimationSpeed: (s: number) => void;

  // 3D Test Lab Suite (Uji Tarik, Senter 3D & 3M, Terowongan Angin)
  testLabMode: TestLabMode;
  setTestLabMode: (mode: TestLabMode) => void;
  preLabTheme: StudioTheme | null;
  resetClothLab: () => void;
  specialInkEffect: SpecialInkEffect;
  setSpecialInkEffect: (effect: SpecialInkEffect) => void;
  windTunnelSpeed: number;
  setWindTunnelSpeed: (speed: number) => void;
  windDirection: WindDirection;
  setWindDirection: (dir: WindDirection) => void;
  stretchIntensity: number;
  setStretchIntensity: (intensity: number) => void;
  foldProgress: number;
  setFoldProgress: (progress: number) => void;
  stretchDirection: StretchDirection;
  setStretchDirection: (dir: StretchDirection) => void;
  flashlightFocus: number;
  setFlashlightFocus: (focus: number) => void;
  isStretchDragging: boolean;
  setIsStretchDragging: (dragging: boolean) => void;
  // Titik grip tarikan di ruang lokal garmen (ditulis raycast controller, dibaca shader).
  stretchCenterXY: [number, number];
  setStretchCenterXY: (xy: [number, number]) => void;
  // QC senter: sudut grazing dari permukaan (15/30/45/90), sisi inspeksi, azimuth, lux estimasi.
  qcGrazingDeg: number;
  setQcGrazingDeg: (d: number) => void;
  qcSide: DecalTargetSide;
  setQcSide: (s: DecalTargetSide) => void;
  qcAzimuth: number;
  setQcAzimuth: (a: number) => void;
  qcLux: number;
  setQcLux: (v: number) => void;
  // Mode inspeksi desain (toggle murni, tak ubah data): turntable | bleed X-ray |
  // grid simetri laser | glaze kilau tinta DTF | macro | mood | bounds.
  inspectMode: "none" | "turntable" | "bleed" | "grid" | "glaze" | "macro" | "mood" | "bounds";
  setInspectMode: (m: "none" | "turntable" | "bleed" | "grid" | "glaze" | "macro" | "mood" | "bounds") => void;
  showMannequin: boolean;
  setShowMannequin: (v: boolean) => void;
  toggleShowMannequin: () => void;
  mannequinGender: "male" | "female";
  setMannequinGender: (g: "male" | "female") => void;
  npcClip:
    | "idle"
    | "walk"
    | "inspect"
    | "relaxed"
    | "jog"
    | "sprint"
    | "jump"
    | "dance"
    | "sit"
    | "backrest"
    | "crouch"
    | "roll"
    | "ragdoll";
  setNpcClip: (
    clip:
      | "idle"
      | "walk"
      | "inspect"
      | "relaxed"
      | "jog"
      | "sprint"
      | "jump"
      | "dance"
      | "sit"
      | "backrest"
      | "crouch"
      | "roll"
      | "ragdoll"
  ) => void;
  mannequinSkin: "studio_clay" | "matte_obsidian" | "titanium" | "warm_sand";
  setMannequinSkin: (s: "studio_clay" | "matte_obsidian" | "titanium" | "warm_sand") => void;
  mannequinColorHex: string | null;
  setMannequinColorHex: (hex: string | null) => void;
  npcLayeringEnabled: boolean;
  setNpcLayeringEnabled: (v: boolean) => void;
  npcBodyMorphs: {
    tall: number;
    broadChest: number;
    bellyWeight: number;
    muscular: number;
    slim: number;
  };
  setNpcBodyMorph: (key: "tall" | "broadChest" | "bellyWeight" | "muscular" | "slim", value: number) => void;
  applyNpcBodyPreset: (preset: "standard" | "slim" | "broad" | "athletic" | "tall") => void;
  resetNpcBodyMorphs: () => void;
  ragdollImpulseNonce: number;
  triggerRagdollPoke: () => void;
  isArModalOpen: boolean;
  setIsArModalOpen: (v: boolean) => void;
}

const LS_DESIGNS_V1 = "kaos_kami_saved_designs_v1";
const LS_DESIGNS_LEGACY = "kaoskami_saved_designs";
const MAX_LOCAL_DESIGNS = 20;

function readStoredDesigns(): SavedMockupDesign[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(LS_DESIGNS_V1);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.v === 1 && Array.isArray(parsed.items)) return parsed.items;
    }
    const legacy = localStorage.getItem(LS_DESIGNS_LEGACY);
    if (legacy) {
      const arr = JSON.parse(legacy);
      if (Array.isArray(arr)) {
        writeStoredDesigns(arr);
        try {
          localStorage.removeItem(LS_DESIGNS_LEGACY);
        } catch {}
        return arr.slice(0, MAX_LOCAL_DESIGNS);
      }
    }
  } catch {}
  return [];
}

function writeStoredDesigns(items: SavedMockupDesign[]) {
  try {
    localStorage.setItem(LS_DESIGNS_V1, JSON.stringify({ v: 1, items: items.slice(0, MAX_LOCAL_DESIGNS) }));
  } catch {
    try {
      localStorage.setItem(
        LS_DESIGNS_V1,
        JSON.stringify({ v: 1, items: items.slice(0, Math.floor(MAX_LOCAL_DESIGNS / 2)) })
      );
    } catch {}
  }
}

function revokeBlobDecals(decals: { url?: string }[]) {
  for (const l of decals || []) {
    try {
      if (typeof l?.url === "string" && l.url.startsWith("blob:")) URL.revokeObjectURL(l.url);
    } catch {}
  }
}

const getInitialSavedDesigns = (): SavedMockupDesign[] => readStoredDesigns();

// P0 fondasi tema (single default "gallery"): persist lokal agar tak flash,
// DB tetap menang saat login (hydrateFromServer menimpa dari server).
export const STUDIO_THEME_KEY = "kaos-studio-theme";
function readStoredTheme(): StudioTheme {
  try {
    const v = localStorage.getItem(STUDIO_THEME_KEY);
    if (v === "gallery" || v === "obsidian" || v === "concrete") return v;
  } catch {}
  return "gallery";
}
function persistTheme(theme: StudioTheme) {
  try {
    localStorage.setItem(STUDIO_THEME_KEY, theme);
  } catch {}
  if (typeof document !== "undefined") {
    document.documentElement.setAttribute("data-theme", theme);
  }
}

export const useConfiguratorStore = create<ConfiguratorState>((set, get) => ({
  viewMode: "story",
  activePhase: 1,
  isHideWebsiteUI: false,

  isDrawerCollapsed: false,
  drawerPosition: "left",
  interactionTool: "rotate",

  activeApparel: "tshirt",
  selectedColor: PRODUCT_COLORS[0]?.hex ?? "#FFFFFF",
  activeColorName: PRODUCT_COLORS[0]?.name ?? "Chalk White",
  selectedSize: "L",

  modelPosX: 0,
  modelPosY: 0,
  modelScale: 1.0,
  modelRotY: 0,

  decals: [],
  selectedDecalId: null,
  savedDesigns: getInitialSavedDesigns(),

  partColors: {},
  activeColorMode: "single",
  logoPresetPos: 1 as LogoPresetIndex,
  logoPresetScale: 1 as LogoPresetIndex,
  isMobile: false,
  isGizmoDragging: false,
  isGizmoVisible: true,
  isSizeGuideOpen: false,
  isClothLabOpen: false,
  isExportModalOpen: false,
  animationPreset: "static" as const,
  animationSpeed: 1.0,

  testLabMode: "none" as TestLabMode,
  specialInkEffect: "standard" as SpecialInkEffect,
  windTunnelSpeed: 35,
  windDirection: "front" as WindDirection,
  stretchIntensity: 0,
  foldProgress: 0,
  stretchDirection: "horizontal" as StretchDirection,
  flashlightFocus: 0.45,
  isStretchDragging: false,
  showMannequin: false,
  mannequinGender: "male" as const,
  npcClip: "idle" as const,
  mannequinSkin: "studio_clay" as const,
  mannequinColorHex: null as string | null,
  npcLayeringEnabled: true,
  npcBodyMorphs: {
    tall: 0,
    broadChest: 0,
    bellyWeight: 0,
    muscular: 0,
    slim: 0,
  },
  ragdollImpulseNonce: 0,
  isArModalOpen: false,


  frontGraphicUrl: null,
  backGraphicUrl: null,

  studioTheme: readStoredTheme(),
  materialFinish: "combed-cotton",
  lightingPreset: "editorial",
  isAccurateColor: false,
  isWireframe: false,
  isRotating: false,
  cameraPreset: null,
  activeViewSide: "front",
  isStudio3DReady: false,
  studioLoadProgress: 15,
  adminViewMode: (typeof window !== "undefined" && (localStorage.getItem("kaoskami_admin_view_mode") as any)) || "admin",
  setAdminViewMode: (mode) => {
    try {
      localStorage.setItem("kaoskami_admin_view_mode", mode);
    } catch {}
    set({ adminViewMode: mode });
  },

  setIsStudio3DReady: (ready) => set({ isStudio3DReady: ready }),
  setStudioLoadProgress: (progress) =>
    set((state) => ({
      studioLoadProgress: Math.max(
        progress <= 20 ? progress : state.studioLoadProgress,
        Math.min(100, Math.round(progress))
      ),
    })),
  setActiveViewSide: (side) => set({ activeViewSide: side }),
  setViewMode: (mode) => set({ viewMode: mode }),
  setActivePhase: (phase) => set({ activePhase: phase }),
  setIsHideWebsiteUI: (hide) => set({ isHideWebsiteUI: hide }),
  toggleHideWebsiteUI: () => set((state) => ({ isHideWebsiteUI: !state.isHideWebsiteUI })),

  setIsDrawerCollapsed: (collapsed) => set({ isDrawerCollapsed: collapsed }),
  toggleDrawerCollapsed: () => set((state) => ({ isDrawerCollapsed: !state.isDrawerCollapsed })),
  setDrawerPosition: (pos) => set({ drawerPosition: pos }),
  toggleDrawerPosition: () =>
    set((state) => ({ drawerPosition: state.drawerPosition === "right" ? "left" : "right" })),
  setInteractionTool: (tool) => set({ interactionTool: tool }),

  setActiveApparel: (apparel) => {
    const info = APPAREL_CATALOG[apparel];
    const hasHood = apparel === "hoodie";
    const hasSleeves = !["cap", "pants", "shorts"].includes(apparel);
    set((state) => ({
      activeApparel: apparel,
      isStudio3DReady: false,
      studioLoadProgress: 25,
      selectedSize: info.sizes[0] ?? "L",
      modelPosX: 0,
      modelPosY: 0,
      modelScale: 1.0,
      modelRotY: 0,
      decals: state.decals.map((d) => {
        if (d.targetSide === "hood" && !hasHood) return { ...d, targetSide: "front" as const };
        if ((d.targetSide === "left_sleeve" || d.targetSide === "right_sleeve") && !hasSleeves) {
          return { ...d, targetSide: "front" as const };
        }
        return d;
      }),
    }));
  },

  setSelectedColor: (hex, name) => {
    const matched = PRODUCT_COLORS.find((c) => c.hex.toLowerCase() === hex.toLowerCase());
    set({
      selectedColor: hex,
      activeColorName: name ?? matched?.name ?? "Custom Tint",
      activeColorMode: "single",
    });
  },

  setSelectedSize: (size) => set({ selectedSize: size }),

  setModelPosX: (x) => set({ modelPosX: Math.max(-0.85, Math.min(0.85, x)) }),
  setModelPosY: (y) => set({ modelPosY: Math.max(-0.85, Math.min(0.85, y)) }),
  setModelScale: (scale) => set({ modelScale: Math.max(0.6, Math.min(1.8, scale)) }),
  setModelRotY: (deg) => set({ modelRotY: ((deg % 360) + 360) % 360 }),

  alignModel: (alignment) => {
    if (alignment === "left") {
      set({ modelPosX: -0.45, modelPosY: 0 });
    } else if (alignment === "right") {
      set({ modelPosX: 0.45, modelPosY: 0 });
    } else {
      set({ modelPosX: 0, modelPosY: 0 });
    }
  },

  nudgeModel: (deltaX, deltaY) =>
    set((state) => ({
      modelPosX: Math.max(-0.85, Math.min(0.85, state.modelPosX + deltaX)),
      modelPosY: Math.max(-0.85, Math.min(0.85, state.modelPosY + deltaY)),
    })),

  resetModelTransform: () =>
    set({
      modelPosX: 0,
      modelPosY: 0,
      modelScale: 1.0,
      modelRotY: 0,
      cameraPreset: "front",
    }),

  addDecal: (decalData) => {
    const id = `decal-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const newDecal: DecalLayer = { ...decalData, id };
    set((state) => ({
      decals: [...state.decals, newDecal],
      selectedDecalId: id,
    }));
    return id;
  },

  updateDecal: (id, partial) => {
    set((state) => ({
      decals: state.decals.map((d) => (d.id === id ? { ...d, ...partial } : d)),
    }));
  },

  removeDecal: (id) => {
    const state = get();
    const target = state.decals.find((d) => d.id === id);
    if (target && target.url.startsWith("blob:")) {
      URL.revokeObjectURL(target.url);
    }
    set({
      decals: state.decals.filter((d) => d.id !== id),
      selectedDecalId: state.selectedDecalId === id ? null : state.selectedDecalId,
    });
  },

  loadDecals: (decals) => set({ decals, selectedDecalId: null }),
  syncStatus: "idle",
  setSyncStatus: (s) => set({ syncStatus: s }),

  setSelectedDecalId: (id) => set({ selectedDecalId: id }),

  setFrontGraphicUrl: (url) => {
    const state = get();
    if (url) {
      const existing = state.decals.find((d) => d.name === "Front Primary");
      if (existing) {
        state.updateDecal(existing.id, { url });
      } else {
        const isJacket = state.activeApparel === "shirt";
        state.addDecal({
          name: "Front Primary",
          url,
          targetSide: "front",
          x: isJacket ? -0.11 : 0, // Jaket open-front: taruh di dada kiri agar menempel di kain, bukan melayang di lubang tengah!
          y: isJacket ? 0.04 : 0.02,
          scale: isJacket ? 0.08 : 0.11, // Logo dada jaket proporsional (~10-12cm DTF / bordir)
          rotation: 0,
          opacity: 1,
        });
      }
    } else {
      const existing = state.decals.find((d) => d.name === "Front Primary");
      if (existing) state.removeDecal(existing.id);
    }
    set({ frontGraphicUrl: url });
  },

  setBackGraphicUrl: (url) => {
    const state = get();
    if (url) {
      const existing = state.decals.find((d) => d.name === "Back Primary");
      if (existing) {
        state.updateDecal(existing.id, { url });
      } else {
        state.addDecal({
          name: "Back Primary",
          url,
          targetSide: "back",
          x: 0,
          y: 0.0,
          scale: 0.15, // A3 poster (~27.8 cm)
          rotation: 0,
          opacity: 1,
        });
      }
    } else {
      const existing = state.decals.find((d) => d.name === "Back Primary");
      if (existing) state.removeDecal(existing.id);
    }
    set({ backGraphicUrl: url });
  },

  editingDesignId: null,
  editingDesignTitle: null,
  setEditingDesign: (id, title) => set({ editingDesignId: id, editingDesignTitle: title ?? null }),

  saveCurrentDesign: (title, previewUrl, overrideId, previewBackUrl) => {
    const state = get();
    const targetId = overrideId || state.editingDesignId;
    const existingIndex = targetId
      ? state.savedDesigns.findIndex((d) => d.id === targetId || d.serverId === targetId)
      : -1;
    const existingItem = existingIndex >= 0 ? state.savedDesigns[existingIndex] : undefined;
    const id = existingItem ? existingItem.id : (targetId || `saved-${Date.now()}`);
    const existingServerId =
      existingItem
        ? existingItem.serverId
        : (targetId && !targetId.startsWith("saved-") ? targetId : undefined);

    // K-E: harga tersimpan = SSOT 6-variabel (pigmen + kain + aspek + volume),
    // selaras drawer & struk — bukan legacy yang buta kain/aspek/diskon.
    const matchedColor = PRODUCT_COLORS.find(
      (c) => c.hex.toLowerCase() === state.selectedColor.toLowerCase()
    );
    const matPricing = materialFinishToPricing(state.materialFinish);
    const pricing = calculate6VariablePrice({
      apparelSlug: state.activeApparel,
      fabricThicknessSlug: matPricing.fabricThicknessSlug,
      size: state.selectedSize,
      colorHex: state.selectedColor,
      isSpecialPigment: !!matchedColor?.isSpecialPigment,
      decals: state.decals,
      quantity: 1,
    });

    const finalTitle =
      title?.trim() ||
      (existingItem ? existingItem.title : `${APPAREL_CATALOG[state.activeApparel].name} - ${state.activeColorName}`);

    const savedEntry: SavedMockupDesign = {
      id,
      serverId: existingServerId,
      title: finalTitle,
      apparel: state.activeApparel,
      colorHex: state.selectedColor,
      colorName: state.activeColorName,
      size: state.selectedSize,
      theme: state.studioTheme,
      materialFinish: state.materialFinish,
      decals: [...state.decals],
      savedAt: new Date().toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
      calculatedPriceIdr: pricing.totalPriceIdr,
      previewUrl: previewUrl || (existingItem ? existingItem.previewUrl : undefined),
      previewBackUrl: previewBackUrl || (existingItem ? existingItem.previewBackUrl : undefined),
    };

    let updated: SavedMockupDesign[];
    if (existingIndex >= 0) {
      updated = [...state.savedDesigns];
      updated[existingIndex] = savedEntry;
    } else {
      updated = [savedEntry, ...state.savedDesigns].slice(0, MAX_LOCAL_DESIGNS);
    }

    set({
      savedDesigns: updated,
      editingDesignId: existingServerId || id,
      editingDesignTitle: finalTitle,
    });
    writeStoredDesigns(
      updated.map((d) => ({
        ...d,
        decals: d.decals.map((l) => (l.url.startsWith("blob:") ? { ...l, url: "" } : l)),
      })) as SavedMockupDesign[]
    );

    // Backend sync: POST /api/designs untuk baru atau PATCH /api/designs untuk yang diedit
    try {
      void get().syncDesignToServer(id).catch(() => {});
    } catch {}
    return id;
  },

  syncDesignToServer: async (localId) => {
    const st = get();
    const entry = st.savedDesigns.find((d) => d.id === localId);
    if (!entry) return { error: "Desain tidak ditemukan di koleksi lokal." };

    const serverId = entry.serverId || (!entry.id.startsWith("saved-") ? entry.id : undefined);

    // Harga dihitung ulang SSOT 6-variabel (cermin saveCurrentDesign).
    const matched = PRODUCT_COLORS.find(
      (c) => c.hex.toLowerCase() === entry.colorHex.toLowerCase()
    );
    const matPricing = materialFinishToPricing(entry.materialFinish);
    const pricing = calculate6VariablePrice({
      apparelSlug: entry.apparel,
      fabricThicknessSlug: matPricing.fabricThicknessSlug,
      size: entry.size,
      colorHex: entry.colorHex,
      isSpecialPigment: !!matched?.isSpecialPigment,
      decals: entry.decals,
      quantity: 1,
    });

    // KONTRAK masterAssetUrl B-03 (cermin saveCurrentDesign): https-only.
    let masterAssetUrl: string | undefined;
    try {
      const raw = localStorage.getItem("kaoskami_master_assets") || "{}";
      const all = JSON.parse(raw) as Record<string, unknown>;
      const mine: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(all)) {
        if (k.startsWith(`${entry.apparel}:`)) mine[k.slice(entry.apparel.length + 1)] = v;
      }
      try {
        const decalMasters: Record<string, string> = collectDecalMasters();
        const now = new Date().toISOString();
        for (const [id, url] of Object.entries(decalMasters)) {
          if (typeof url === "string" && /^https?:\/\//.test(url)) {
            mine[`decal:${id}`] = { url, at: now };
          }
        }
      } catch {}
      if (Object.keys(mine).length > 0) masterAssetUrl = JSON.stringify(mine);
    } catch {}

    try {
      if (serverId) {
        // PERBARUI DESAIN TERSIMPAN VIA PATCH /api/designs
        const res = await fetch("/api/designs", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: serverId,
            title: entry.title,
            colorHex: entry.colorHex,
            colorName: entry.colorName,
            size: entry.size,
            materialFinishSlug: entry.materialFinish,
            decals: entry.decals,
            studioTheme: entry.theme,
            previewImageFrontUrl: entry.previewUrl,
            previewImageBackUrl: entry.previewBackUrl,
            masterAssetUrl,
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          return {
            error: String((body as any)?.error || `Server menolak pembaruan (${res.status}).`),
          };
        }
        return { serverId };
      } else {
        // BUAT DESAIN BARU VIA POST /api/designs
        const res = await fetch("/api/designs", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: entry.title,
            apparelSlug: entry.apparel,
            colorHex: entry.colorHex,
            colorName: entry.colorName,
            size: entry.size,
            materialFinishSlug: entry.materialFinish,
            decals: entry.decals,
            studioTheme: entry.theme,
            calculatedPriceIdr: entry.calculatedPriceIdr,
            priceBreakdown: pricing,
            previewImageFrontUrl: entry.previewUrl,
            previewImageBackUrl: entry.previewBackUrl,
            masterAssetUrl,
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          return {
            quotaExceeded: (body as any)?.quotaExceeded === true,
            error: String((body as any)?.error || `Server menolak (${res.status}).`),
          };
        }
        const createdServerId = String((body as any)?.design?.id || "");
        if (createdServerId) {
          const updated = get().savedDesigns.map((d) =>
            d.id === localId ? { ...d, serverId: createdServerId } : d
          );
          set({ savedDesigns: updated, editingDesignId: createdServerId });
          try {
            writeStoredDesigns(updated);
          } catch {}
          return { serverId: createdServerId };
        }
        return { error: "Respons server tak dikenal." };
      }
    } catch (e: any) {
      return { error: e?.message || "Gagal menghubungi server." };
    }
  },

  loadSavedDesign: (id) => {
    const state = get();
    const found = state.savedDesigns.find((d) => d.id === id || d.serverId === id);
    if (!found) return;

    // Revoke blob lama sebelum diganti (anti bocor memori, audit #41).
    revokeBlobDecals(state.decals);
    set({
      editingDesignId: found.serverId || found.id,
      editingDesignTitle: found.title,
      activeApparel: found.apparel,
      selectedColor: found.colorHex,
      activeColorName: found.colorName,
      selectedSize: found.size,
      studioTheme: found.theme,
      materialFinish: found.materialFinish,
      decals: [...found.decals],
    });

    persistTheme(found.theme);
  },

  duplicateSavedDesign: (id) => {
    const state = get();
    const found = state.savedDesigns.find((d) => d.id === id);
    if (!found) return "";
    const newId = `saved-${Date.now()}`;
    const duplicated: SavedMockupDesign = {
      ...found,
      id: newId,
      title: `${found.title} (Salinan)`,
      savedAt: new Date().toLocaleDateString("id-ID", {
        day: "numeric",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }),
    };
    const updated = [duplicated, ...state.savedDesigns].slice(0, MAX_LOCAL_DESIGNS);
    set({ savedDesigns: updated });
    writeStoredDesigns(updated);
    return newId;
  },

  deleteSavedDesign: (id) => {
    const state = get();
    const target = state.savedDesigns.find((d) => d.id === id);
    if (target) revokeBlobDecals(target.decals as { url?: string }[]);
    const updated = state.savedDesigns.filter((d) => d.id !== id);
    set({ savedDesigns: updated });
    writeStoredDesigns(updated);
  },

  setStudioTheme: (theme) => {
    persistTheme(theme);
    set({ studioTheme: theme });
  },

  setMaterialFinish: (finish) => set({ materialFinish: finish }),
  setLightingPreset: (preset) => set({ lightingPreset: preset }),
  setAccurateColor: (v) => set({ isAccurateColor: v }),
  setIsWireframe: (wireframe) => set({ isWireframe: wireframe }),
  toggleWireframe: () => set((state) => ({ isWireframe: !state.isWireframe })),
  setIsRotating: (rotating) => set({ isRotating: rotating }),
  toggleRotating: () => set((state) => ({ isRotating: !state.isRotating })),
  setCameraPreset: (preset) => {
    let side: DecalTargetSide | null = null;
    if (preset === "front" || preset === "collar") side = "front";
    else if (preset === "back") side = "back";
    else if (preset === "left") side = "left_sleeve";
    else if (preset === "right") side = "right_sleeve";
    set({
      cameraPreset: preset,
      ...(side ? { activeViewSide: side } : {}),
    });
  },

  setPartColor: (partId, hex) =>
    set((s) => ({ partColors: { ...s.partColors, [partId]: hex } })),
  setColorMode: (mode) => set({ activeColorMode: mode }),
  resetPartColors: () => set({ partColors: {} }),
  setLogoPresetPos: (idx) => set({ logoPresetPos: idx }),
  setLogoPresetScale: (idx) => set({ logoPresetScale: idx }),
  setIsMobile: (v) => set({ isMobile: v }),
  setGizmoDragging: (v) => set({ isGizmoDragging: v }),
  setIsGizmoVisible: (v) => set({ isGizmoVisible: v }),
  toggleGizmoVisible: () => set((state) => ({ isGizmoVisible: !state.isGizmoVisible })),
  setIsSizeGuideOpen: (open) => set({ isSizeGuideOpen: open }),
  toggleSizeGuide: () => set((state) => ({ isSizeGuideOpen: !state.isSizeGuideOpen })),
  setIsClothLabOpen: (open) => set({ isClothLabOpen: open }),
  toggleClothLab: () => set((state) => ({ isClothLabOpen: !state.isClothLabOpen })),
  setIsExportModalOpen: (open) => set({ isExportModalOpen: open }),
  toggleExportModal: () => set((state) => ({ isExportModalOpen: !state.isExportModalOpen })),
  setAnimationPreset: (p) => set({ animationPreset: p }),
  setAnimationSpeed: (s) => set({ animationSpeed: s }),
  preLabTheme: null as StudioTheme | null,
  setTestLabMode: (mode) =>
    set((state) => {
      let nextTheme = state.studioTheme;
      let nextPreLab = state.preLabTheme;
      if (mode === "flashlight") {
        if (!nextPreLab && state.studioTheme !== "obsidian") {
          nextPreLab = state.studioTheme;
        } else if (!nextPreLab) {
          nextPreLab = state.studioTheme;
        }
        nextTheme = "obsidian";
      } else if (state.testLabMode === "flashlight" && state.preLabTheme) {
        nextTheme = state.preLabTheme;
        nextPreLab = null;
      }
      return {
        testLabMode: mode,
        foldProgress: mode === "fold" ? (state.foldProgress > 0.05 ? state.foldProgress : 1) : 0,
        studioTheme: nextTheme,
        preLabTheme: nextPreLab,
      };
    }),
  resetClothLab: () =>
    set((state) => ({
      testLabMode: "none" as TestLabMode,
      stretchIntensity: 0,
      foldProgress: 0,
      animationPreset: "static" as const,
      animationSpeed: 1,
      inspectMode: "none" as const,
      showMannequin: false,
      npcClip: "idle" as const,
      lightingPreset: "editorial" as LightingPreset,
      isWireframe: false,
      specialInkEffect: "standard" as SpecialInkEffect,
      studioTheme: state.preLabTheme ?? state.studioTheme,
      preLabTheme: null,
    })),
  setSpecialInkEffect: (effect) => set({ specialInkEffect: effect }),
  setWindTunnelSpeed: (speed) => set({ windTunnelSpeed: Math.max(0, Math.min(100, speed)) }),
  setWindDirection: (dir) => set({ windDirection: dir }),
  setStretchIntensity: (intensity) => set({ stretchIntensity: Math.max(0, Math.min(1, intensity)) }),
  setFoldProgress: (progress) => set({ foldProgress: Math.max(0, Math.min(1, progress)) }),
  setStretchDirection: (dir) => set({ stretchDirection: dir }),
  setFlashlightFocus: (focus) => set({ flashlightFocus: Math.max(0.15, Math.min(0.85, focus)) }),
  setIsStretchDragging: (dragging) => set({ isStretchDragging: dragging }),
  stretchCenterXY: [0, 0],
  setStretchCenterXY: (xy) => set({ stretchCenterXY: xy }),
  qcGrazingDeg: 30,
  setQcGrazingDeg: (d) => set({ qcGrazingDeg: [15, 30, 45, 90].includes(d) ? d : 30 }),
  qcSide: "front" as DecalTargetSide,
  setQcSide: (s) => set({ qcSide: s }),
  qcAzimuth: 90,
  setQcAzimuth: (a) => set({ qcAzimuth: Number.isFinite(a) ? Math.max(0, Math.min(360, a)) : 90 }),
  qcLux: 0,
  setQcLux: (v) => set({ qcLux: Number.isFinite(v) ? Math.max(0, Math.round(v)) : 0 }),
  inspectMode: "none" as "none" | "turntable" | "bleed" | "grid" | "glaze" | "macro" | "mood" | "bounds",
  setInspectMode: (m) => set({ inspectMode: m }),
  setShowMannequin: (v) => set({ showMannequin: v }),
  toggleShowMannequin: () => set((state) => ({ showMannequin: !state.showMannequin })),
  setMannequinGender: (g) => set({ mannequinGender: g }),
  setNpcClip: (clip) => set({ npcClip: clip }),
  setMannequinSkin: (s) => set({ mannequinSkin: s, mannequinColorHex: null }),
  setMannequinColorHex: (hex) => set({ mannequinColorHex: hex }),
  setNpcLayeringEnabled: (v) => set({ npcLayeringEnabled: v }),
  setNpcBodyMorph: (key, value) =>
    set((s) => ({
      npcBodyMorphs: {
        ...s.npcBodyMorphs,
        [key]: Math.max(0, Math.min(1, value)),
      },
    })),
  applyNpcBodyPreset: (preset) => {
    const map = {
      standard: { tall: 0, broadChest: 0, bellyWeight: 0, muscular: 0, slim: 0 },
      slim: { tall: 0.1, broadChest: 0, bellyWeight: 0, muscular: 0, slim: 0.85 },
      broad: { tall: 0.25, broadChest: 0.78, bellyWeight: 0.52, muscular: 0.18, slim: 0 },
      athletic: { tall: 0.35, broadChest: 0.55, bellyWeight: 0, muscular: 0.85, slim: 0.1 },
      tall: { tall: 0.9, broadChest: 0.22, bellyWeight: 0.1, muscular: 0.25, slim: 0.2 },
    } as const;
    set({ npcBodyMorphs: { ...map[preset] } });
  },
  resetNpcBodyMorphs: () =>
    set({ npcBodyMorphs: { tall: 0, broadChest: 0, bellyWeight: 0, muscular: 0, slim: 0 } }),
  triggerRagdollPoke: () => set((state) => ({ ragdollImpulseNonce: state.ragdollImpulseNonce + 1 })),
  setIsArModalOpen: (v) => set({ isArModalOpen: v }),

  applyLogoPreset: (posIndex?: LogoPresetIndex) => {
    const s = get();
    const pos = posIndex !== undefined ? posIndex : s.logoPresetPos;
    if (posIndex !== undefined && s.logoPresetPos !== posIndex) {
      set({ logoPresetPos: posIndex });
    }
    const active = s.decals.find((d) => d.id === s.selectedDecalId) ?? s.decals[0];
    if (!active) return;
    const isPocket = pos === 0 || pos === 2;
    const posX = pos === 0 ? -0.065 : pos === 2 ? 0.065 : 0;
    const posY = isPocket ? 0.04 : 0.0;
    const targetScale = isPocket ? Math.min(active.scale, 0.11) : active.scale;
    s.updateDecal(active.id, {
      x: posX,
      y: posY,
      targetSide: "front",
      scale: targetScale,
    });
  },
}));
