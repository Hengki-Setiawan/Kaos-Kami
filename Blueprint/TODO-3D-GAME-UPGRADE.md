# TODO MAKSIMAL — PERBAIKAN BUG 3D & UPGRADE ARSITEKTUR KELAS GAME (`Kaos Kami`)

> **Dibuat:** 28 November 2026 · **Dasar Fakta:** Hasil stress-test 20 screenshot (`stress-01` s/d `stress-20`), inspeksi binary `mannequin-rigged.glb` (`11.555 KB`), inspeksi kode studio & shader, serta riset arsitektur Three.js r180+ / Ready Player Me / CLO3D / Rapier3D.
> **Aturan Status (`AGENTS.md` #10):** AI DILARANG mencentang `[x]`. Status maksimum AI saat eksekusi adalah `🟡 KODE DIUBAH — MENUNGGU VERIFIKASI FISIK OWNER`. Hanya Owner yang berhak mencentang `[x]` setelah uji layar langsung.
> **Keputusan Arsitektur Inti:** Tetap gunakan `WebGLRenderer` (`@react-three/fiber` + `three ^0.180.0`) — **JANGAN** mengaktifkan `WebGPURenderer` sebelum seluruh shader `onBeforeCompile` (`BodyZone`, angin, stretch) siap ditulis ulang ke TSL (`NodeMaterial`), karena `WebGPURenderer` membuang `onBeforeCompile` sepenuhnya. Jangan pindah ke Unreal/Unity/Godot Web demi menjaga Cloudflare Worker `< 3 MB` (`< 1.2 MB` ideal) & kecepatan load e-commerce mobile.

---

## RINGKASAN STATUS BASELINE SAAT INI (`28 Nov 2026`)

| Area | Temuan Terverifikasi | Bukti / Lokasi |
| :--- | :--- | :--- |
| **Shader `Celana`** | Badan atas (kepala, torso, lengan) hilang total di mode `Celana` akibat V-flip glTF pada `uv1.y` (`0.0 -> 1.0 >= 0.68`) + celah segitiga selangkangan | `stress-14`, `MannequinModel.tsx:134-135`, `build_apose_mannequin_hd.py:250-294` |
| **Animasi `Sprint_Loop`** | Track translasi pada `root` & `DEF-hips` menyebabkan manekin berlari keluar kamera `Depan` | `stress-16`, `mannequin-rigged.glb` (`Rig\|Sprint_Loop_Rig`) |
| **Mobile `390×844`** | Setelah ragdoll/resize, manekin tidak tampak di area atas bottom-sheet | `stress-19`, `CameraRig.tsx:75-110`, `npcRagdollPhysics.ts:111` |
| **Clipping & Proporsi** | Pelipis & 1 titik dada Hoodie (`stress-09`); bahu Sweater kotak (`stress-07`); 3 pita `M_Joints` + tudung terlalu tinggi + lengan sempit di Jaket (`stress-10`); keliman depan kaos bergerigi (`stress-05`); cincin putih pergelangan pada Obsidian Ragdoll (`stress-18`) | `stress-05`, `07`, `09`, `10`, `18` |
| **UI & Loading** | Banner toast `.GLB` (`top-15`) menindih pill status AR & pakai ikon peringatan; transisi ganti baju cepat sempat tampilkan canvas blank sesaat; ukuran `mannequin-rigged.glb` **11.555 KB** belum modular/Meshopt/KTX2 | `stress-03`, `04`, `08`, `20`, `ARViewerModal.tsx:497`, `public/models/` |

---

## PHASE 1 — P0: BERANTAS SEMUA BUG KRITIS & VISUAL HASIL TES (WAJIB #1)

- [ ] **1.1 Fix Shader Occlusion `Celana` (V-Flip UV1) & Celah Selangkangan**
  - **Target:** `kaos-kami-web/src/components/3d/MannequinModel.tsx` (`bodyMaskZoneForApparel` + fragment discard lines `130-136`), `build_apose_mannequin_hd.py` (`tag_body_zones` + `fit_bottom`), `kaos-kami-mobile`.
  - **Detail:** Kalibrasi nilai `vBodyZone.y` aktual setelah V-flip ekspor glTF (`Blender 0.0 -> Three.js 1.0`, `hips 0.50 -> 0.50`, `shins 0.85 -> 0.15`) agar `uBodyHideZone.w > 1.5` **hanya** membuang pinggul/paha (`0.35..0.68`) dan betis/lutut (`0.06..0.34`), serta **tidak pernah** menyentuh `vBodyZone.y > 0.70` (kepala/torso/lengan/kaki bawah). Tambahkan *ease* lipatan dalam selangkangan `Outfit_pants` agar celah segitiga belakang tertutup rapat.
  - **Kriteria Lolos:** Screenshot `Celana` Depan & Belakang menampilkan manekin utuh berkepala/berlengan penuh dengan celana cargo rapi dan 0% celah selangkangan.

- [ ] **1.2 Lock Root-Motion `Sprint_Loop` (dan Audit Track Semua Animasi Lari/Jalan/Lompat)**
  - **Target:** `build_apose_mannequin_hd.py` + `kaos-kami-web/public/models/mannequin-rigged.glb` + (opsional pengaman runtime) `MannequinModel.tsx`.
  - **Detail:** Hapus atau nol-kan translasi X/Z pada channel animasi `root` dan `DEF-hips` untuk `Rig|Sprint_Loop_Rig` (serta audit `Walk_Loop`, `Jog_Fwd_Loop`, `Jump_Loop`, `Dance_Loop`) agar NPC berlari *in-place* tetap tepat di titik pusat panggung `(0, -0.84, 0)`.
  - **Kriteria Lolos:** Screenshot `stress-16` (`Lari Sprint` + `Obsidian` + modal ditutup) menampilkan manekin berlari tepat di tengah frame kamera `Depan`.

- [ ] **1.3 Fix Framing Kamera Mobile `390×844` & Batas Ground Ragdoll**
  - **Target:** `kaos-kami-web/src/components/3d/CameraRig.tsx`, `kaos-kami-web/src/lib/3d/npcRagdollPhysics.ts`, `kaos-kami-web/src/components/3d/CanvasStage.tsx`.
  - **Detail:** Audit arah & besar `targetPixelOffsetY` / `ResizeObserver` saat berpindah ke viewport mobile (`390×844`) dengan bottom-sheet terbuka, serta sesuaikan batas `targetDrop` ragdoll + auto-recenter saat resize agar karakter (baik berdiri maupun terkapar ragdoll) tetap berada di paruh atas layar dan tidak tenggelam di balik bottom-sheet.
  - **Kriteria Lolos:** Screenshot `390×844` saat `Idle` maupun `Ragdoll Jatuh` memperlihatkan manekin utuh di area canvas di atas bottom-sheet.

- [ ] **1.4 Perbaiki 5 Cacat Visual Fitting & Pensiunkan Manekin Robot Lama (`mannequin.glb`)**
  - **Target:** `build_apose_mannequin_hd.py`, `kaos-kami-web/public/models/`, `MannequinModel.tsx`.
  - **Keputusan Desain (Owner):** Pensiunkan manekin robot bersendi `mannequin.glb` (bahu kotak deltoid + 3 garis `M_Joints` torso + rest T-Pose bermasalah) dan gantikan dengan **Manekin Manusia *Seamless* Minimalis Studio (A-Pose Alami)** — proporsi anatomi manusia mulus tanpa wajah detail & tanpa rambut, **1 material seragam polos** yang bisa diubah-ubah warnanya bebas (*Clay Studio, Obsidian, Titanium, Warm Sand*, dll.), dipetakan ke skeleton `DEF-*` & 18 animasi studio.
  - **Detail Tambahan Phase 1 Sambil Transisi:**
    1. Hilangkan cincin putih di pergelangan pada mode `Obsidian` (`stress-18`).
    2. Longgarkan bukaan tudung `Outfit_hoodie` terhadap pelipis/pipi (`stress-09`), haluskan bahu `Outfit_crewneck` (`stress-07`), rapikan tudung & bisep `Outfit_jacket` (`stress-10`), serta keliman bawah `Outfit_tshirt` (`stress-05`).
  - **Kriteria Lolos:** Seluruh 8 produk menempel rapi di atas tubuh manekin *seamless* baru tanpa pita sendi hitam di dada/leher/pinggang, bebas tembus kulit di `Clay Studio` & `Obsidian`.

- [ ] **1.5 Fix Overlay Banner AR & Jeda Transition Ganti Model**
  - **Target:** `kaos-kami-web/src/components/studio/ARViewerModal.tsx:496-503`, `ApparelMeshRenderer.tsx` / `MannequinModel.tsx`.
  - **Detail:** Ganti kelas posisi toast `top-15` menjadi jarak aman di bawah header AR (mis. `top-16`), dan bedakan ikon sukses hijau (`CheckCircle2` saat `exportStatus` berhasil) vs ikon peringatan kuning (`AlertCircle` saat error). Tambahkan preload/transisi halus agar pergantian antar produk di Studio tidak sempat berkedip blank (`stress-03`, `04`, `08`).
  - **Kriteria Lolos:** Toast ekspor `.GLB` tampil rapi di bawah pill status AR tanpa menumpuk di `390×844`; screenshot gonta-ganti 8 model konsisten tampil penuh.

---

## PHASE 2 — P1: ARSITEKTUR MODULAR (`< 2 MB`), KOMPRESI & OUTFIT LAYERING

- [ ] **2.1 Pecah `mannequin-rigged.glb` (`11.555 KB`) Menjadi Arsitektur Modular**
  - **Target:** Script generator Blender, `kaos-kami-web/public/models/`, `MannequinModel.tsx`, `kaos-kami-mobile`.
  - **Detail:** Pisahkan aset menjadi:
    - 1 file **`mannequin-base.glb`** (manekin *seamless* + skeleton `DEF-*` + seluruh klip animasi terkompresi).
    - 8 file **`outfit-*.glb`** terpisah yang sudah ter-rig ke nama tulang `DEF-*` yang identik.
    - Di runtime (`MannequinModel.tsx`), mount 1 skeleton induk lalu pasang/lepas `SkinnedMesh` pakaian yang dipilih dengan binding ke `skeleton` induk (`shared skeleton rebinding`), sehingga user hanya men-download item yang dipilih (`~300–600 KB`/baju).
  - **Kriteria Lolos:** Total payload initial NPC mode turun signifikan dari `11,5 MB`; ganti produk tetap mulus + decal tetap menempel mengikuti tulang.

- [ ] **2.2 Pipeline Kompresi `gltf-transform` (`Meshopt` + `Quantization` + `KTX2`)**
  - **Target:** `scripts/` (pipeline sinkronisasi aset) + `package.json` (`@gltf-transform/cli`, `meshoptimizer` sudah terpasang) + `useDeviceTier.ts` / loader R3F (`KTX2Loader` + `MeshoptDecoder`).
  - **Detail:** Kompres seluruh GLB memakai `EXT_meshopt_compression` + `KHR_mesh_quantization` (lebih cepat didekode di HP dibanding Draco) serta tekstur di-encode ke **KTX2 Basis Universal** (`ETC1S` untuk peta warna/AO, `UASTC` untuk normal map) dengan *transcoder* lokal di `public/decoders/`.
  - **Kriteria Lolos:** Tidak ada tekstur 2K mentah memakan VRAM HP; loading GLB + sinkronisasi ke `kaos-kami-mobile` & Android APK sukses tanpa console error.

- [ ] **2.3 Sistem Outfit Layering (Hentikan Tampilan Manekin Setengah Telanjang)**
  - **Target:** `MannequinModel.tsx`, `MobileApparelMeshRenderer.tsx`.
  - **Detail:** Tambahkan *under-layer* netral non-produk (mis. celana dasar pendek/jogger netral gelap saat menampilkan Atasan `tshirt`/`longsleeve`/`crewneck`/`hoodie`/`jacket`; dan kaos polos netral dasar saat menampilkan `pants`/`shorts`/`cap`), dengan flag toggle bila user ingin melihat potongan solo.
  - **Kriteria Lolos:** Semua screenshot NPC tampak berpakaian lengkap layaknya lookbook/game streetwear, bukan manekin bertelanjang dada/kaki.

- [ ] **2.4 Sistem Kustomisasi Tubuh Karakter ala Game (*Body Sliders* + Auto-Fit Pakaian & Sablon)**
  - **Target:** Blender asset pipeline (`Surface Deform / Shrinkwrap -> Shape Keys`), `useConfiguratorStore.ts`, `NpcLabControls.tsx`, `MannequinModel.tsx`, `skinnedDecal.ts`, `clothMorphDriver.ts`, `kaos-kami-mobile`.
  - **Detail:**
    1. **Manekin Base Bershape-Key (CC0 Seamless):** Buat 5–6 *Shape Keys* baku di tubuh manekin baru: `Body_Tall` (atau bone spine/leg height scaling), `Body_BroadChest` (lebar bahu & dada), `Body_BellyWeight` (lingkar perut & pinggang), `Body_Muscular` (atletis/lengan), dan `Body_Slim` + preset cepat (`Ramping 165cm`, `Standar 173cm`, `Berisi/Big 180cm`).
    2. **Transfer Shape Key ke Seluruh 8 Pakaian:** Di Blender, transfer seluruh shape key tubuh ke tiap `outfit-*.glb` lewat `Surface Deform` / `Shrinkwrap + Corrective Smooth` dengan **nama shape key identik** agar baju & celana otomatis melebar/mengecil mengikuti postur tanpa tembus kulit.
    3. **Sinkronisasi Morph Target pada Sablon DTF (`skinnedDecal.ts`):** Salin juga `morphAttributes.position` pada potongan mesh sablon (`SkinnedDecalItem`) dan sinkronkan `morphTargetInfluences` secara real-time di `useFrame` agar sablon ikut mengembang bersama dada/perut saat slider digeser (tidak tenggelam ke dalam kain!).
    4. **UI Kustomisasi Tubuh & Warna Manekin Bebas:** Slider interaktif (`Tinggi`, `Dada/Bahu`, `Postur/Perut`, `Otot`, `Ramping`) + preset warna manekin (*Clay Studio, Obsidian, Titanium, Warm Sand*) plus **color picker warna bebas** untuk 1 material manekin polos di tab `NPC`.
  - **Kriteria Lolos:** Menggeser slider postur & tinggi mengubah tubuh manekin, ke-8 pakaian, **dan** sablon DTF secara mulus 60 FPS tanpa *clipping* di desktop & mobile.

- [ ] **2.5 Paritas Mobile & Guard Cloudflare Worker `< 3 MB`**
  - **Target:** `kaos-kami-mobile/`, `scripts/sync-assets`, `next build` + inspeksi ukuran `.open-next/`.
  - **Detail:** Jalankan `npm run sync:assets`, pastikan komponen mobile (`MobileApparelMeshRenderer`, `CanvasStageMobile`) mendukung skema modular/masking yang sama, dan pastikan tidak ada library 3D/WASM masuk ke server Worker (`< 1.2 MB`).

---

## PHASE 3 — P2: REALISME VISUAL STUDIO, ASET BAKING & SABLON DTF

- [ ] **3.1 Re-drape / Pembuatan Ulang Pola Aset Standar + Bake Normal/AO/Roughness per Produk**
  - **Target:** Sumber 3D master (CLO3D / Marvelous Designer / Blender Cloth di atas 1 tubuh induk *seamless*), tekstur per produk.
  - **Detail:** Simulasikan ke-8 item langsung di atas **1 proporsi manekin baku** lalu *bake* peta **Tangent-Space Normal Map** (lipatan siku, jahitan bahu, resleting, saku kanguru, lipatan rib) dan **Cavity/AO Map** 1K khusus per produk (`KTX2`), menggantikan ketergantungan pada tambalan model acak internet.
  - **Kriteria Lolos:** Kerah, jahitan, resleting, dan lipatan kain tampak tajam & realistis pada jarak dekat tanpa menambah poligon berat di HP.

- [ ] **3.2 Shader Penyatuan Tinta DTF pada Serat & Lipatan Kain**
  - **Target:** `kaos-kami-web/src/lib/3d/skinnedDecal.ts`, `kaos-kami-web/src/lib/materials/clothPhysicalMaterial.ts`.
  - **Detail:** Salurkan `bakedAoMap` & *micro-weave normal* kain agar ikut mengalikan bayangan lipatan ke atas permukaan sablon (`SkinnedDecalItem`) serta sesuaikan specular/clearcoat tipis tinta DTF terhadap bahan Cotton Combed 24s vs Fleece 300 GSM.
  - **Kriteria Lolos:** Sablon DTF terlihat menyatu mengikuti lekuk bayangan lipatan baju, bukan tampak seperti tempelan stiker datar.

- [ ] **3.3 Visualisasi Ukuran Nyata `S / M / L / XL / XXL` via Morph Targets**
  - **Target:** `kaos-kami-web/src/lib/3d/clothMorphDriver.ts`, mesh pakaian di Blender/CLO3D.
  - **Detail:** Sediakan *morph target / blendshape* kelonggaran dada, panjang hem, dan lebar bahu sesuai size chart `S`–`XXL`, sehingga klik tombol ukuran di Studio langsung memvisualisasikan beda *oversized/slim* pada tubuh manekin.

- [ ] **3.4 Post-Processing Studio Terkalibrasi Desktop-Only (`N8AO`)**
  - **Target:** `kaos-kami-web/src/components/3d/CanvasStage.tsx`, `StudioLighting.tsx` (memakai `@react-three/postprocessing` yang sudah terpasang).
  - **Detail:** Aktifkan **N8AO lembut + antialiasing** hanya saat `tier === "high"` (desktop), **tanpa** *color grading*, *vignette*, atau *bloom* berlebih agar `toneMappingExposure = 1.0` dan akurasi warna kain/DTF tetap identik cetak nyata. Nonaktif otomatis di mobile.

---

## PHASE 4 — P2/P3: FISIKA RAGDOLL NYATA, GERAK SEKUNDER KAIN & AR OCCLUSION

- [ ] **4.1 Upgrade Ragdoll ke `@dimforge/rapier3d-compat` (Lazy Client-Only)**
  - **Target:** `kaos-kami-web/src/lib/3d/npcRagdollPhysics.ts`, `MannequinModel.tsx`, `next.config` (async WASM jika diperlukan).
  - **Detail:** Muat WASM Rapier **secara dinamis hanya saat user membuka fitur NPC/Ragdoll** (0 byte di landing & server Worker). Buat kapsul collider per segmen tulang utama (`hips`, `spine`, `head`, `upper_arm`, `forearm`, `thigh`, `shin`), *spherical/cone joint limits* anatomis, serta bidang lantai studio `y = -0.84` agar saat jatuh ragdoll benar-benar tertahan lantai dan anggota badan tidak saling menembus. Pertahankan fallback solver lama bila WASM gagal/offline.

- [ ] **4.2 Gerak Sekunder Kain (`SpringBone / Verlet Chain` + XPBD Terbatas Keliman)**
  - **Target:** Module baru di `kaos-kami-web/src/lib/3d/` (kompatibel penuh dengan `WebGLRenderer`).
  - **Detail:** Tambah rantai *SpringBone / Verlet* untuk bagian menggantung (tali hoodie, dua sisi bawah jaket resleting terbuka, dan keliman bawah kaos/hoodie terhadap kapsul collider panggul/paha) dengan budget CPU ringan (maks ~60–150 vertex bagian tepi, nonaktif otomatis di `tier === "low"`).

- [ ] **4.3 AR Virtual Try-On dengan Hand/Arm Occlusion (`MediaPipe Segmentation`)**
  - **Target:** `kaos-kami-web/src/lib/3d/useArPoseTracking.ts`, `kaos-kami-web/src/components/studio/ARViewerModal.tsx`, `kaos-kami-mobile/src/components/3d/ARPreviewStage.tsx`.
  - **Detail:** Aktifkan `outputSegmentationMasks` / foreground limb composite di MediaPipe Pose (dijalankan di resolusi hemat / Web Worker) sehingga ketika tangan atau lengan user lewat di depan dada di kamera nyata, tangan user merender **di depan** pakaian 3D (tidak tertimpa baju). Wajib diuji langsung pada webcam laptop & kamera HP asli oleh Owner.

---

## PHASE 5 — VERIFIKASI MENYELURUH & GERBANG PERSETUJUAN OWNER

- [ ] **5.1 Automated Verification Gate (Tanpa Deploy/Push)**
  - Jalankan setelah tiap fase selesai:
    - `cd kaos-kami-web && npx tsc --noEmit` (`0 error`)
    - `cd kaos-kami-web && npm test` (seluruh suite Vitest 100% pass)
    - `cd kaos-kami-web && npm run build` (Next.js production build + audit ukuran Worker `< 3 MB`)
    - `cd kaos-kami-mobile && npm run typecheck` (`0 error`)
    - Playwright multi-viewport (`1280×800` & `390×844`) pada server temporary (`0 pageErrors`, `0 consoleErrors`, cek semua 8 model + 3 animasi ekstrem + AR modal).

- [ ] **5.2 Verifikasi Fisik Owner di Layar (`http://localhost:3000` & HP Asli)**
  - Owner mengecek langsung: `Celana` utuh atas-bawah, `Sprint` di tempat, Ragdoll menyentuh lantai alami, Outfit Layering rapi, transisi cepat tidak blank, dan AR Virtual Try-On kamera depan asli + hand occlusion bekerja stabil.
  - **Hanya Owner yang mencentang `[x]` pada dokumen ini.**

---

## LOG STATUS EKSEKUSI TERKINI (V5 — MENUNGGU VERIFIKASI FISIK OWNER)

> **Aturan Mutlak (`AGENTS.md` #10):** Semua kotak centang di atas tetap `[ ]` sampai Owner memverifikasi langsung di browser & perangkat nyata. Status di bawah adalah laporan fakta apa adanya pasca build V5 (MakeHuman CC0 `base.obj` 13.380 *pure quads* + `EL4CTEO` *Cloth* & *Cycles Normal/AO Bake* + `Meshopt` + `three-vrm-springbone` + *multi-limb Rapier3D*) & uji visual `v5-01` s/d `v5-12`.

| Item | Status Jujur | Fakta Terverifikasi | Catatan / Kesenjangan |
| :--- | :--- | :--- | :--- |
| **Skill & Pipeline Baru (`.agents/skills/`)** | 🟢 TUNTAS DI FILE | Tersedia 7 skill Blender dari `EL4CTEO/blender-skills` (`blender-clothing`, `blender-texture-baking`, `blender-character-rigging`, `blender-pbr-materials`, `blender-asset-qa`, `blender-retopology-uv`, `blender-simulation`), `threejs-cloth-material/SKILL.md`, serta `blender-apparel-designer/SKILL.md` (melarang `VOXEL REMESH` & wajib MakeHuman quad + Cycles bake) | `GarmentCodeRC` (MIT) sudah ter-clone di `scratch/repos/garmentcoderc` untuk opsi pola lanjutan |
| **Phase 1 & 2 (Manekin MakeHuman CC0 + Modular GLB + Morphs)** | 🟡 KODE DIUBAH (MENUNGGU VERIFIKASI OWNER) | `mannequin-base.glb` (`986 KB`) memakai MakeHuman CC0 `base.obj` `13.380` vertices / `13.378` pure quads (`tris=0`), `male-young` proporsi atletis + wajah mulus minimalis tanpa bola mata, 12 klip berdiri *in-place*, 5 *real* `.target.gz` shape keys, + 8 `outfit-*.glb` terkompresi `EXT_meshopt_compression` (`161 KB – 1.079 KB`), tersinkron ke `kaos-kami-mobile` & Android (`19 file`); `v5-01..12` membuktikan `Celana` utuh atas-bawah (`v5-06/07`), paha tanpa celah di bawah `Underlay_shorts` (`v5-01/03/10`), dan `Sprint Shorts` bebas tembus lutut (`v5-09`) | Tepi lingkar kerah atasan (`v5-01`, `v5-03`) masih menyisakan sedikit tepi bergerigi piksel 1–2px dari potongan kotak grid leher; masih memakai PNG tertanam di dalam GLB (`KTX2 BasisU` belum aktif karena `sharp/libvips` Windows error saat konversi) |
| **Phase 3 (`Cycles Normal/AO Bake` + `MeshPhysicalMaterial` + `N8AO`)** | 🟡 KODE DIUBAH (MENUNGGU VERIFIKASI OWNER) | Seluruh 8 outfit di-bake `512x512` Cycles Tangent-Space Normal & AO terisolasi (`T_*_N/AO.png` tanpa bercak bayangan objek lain) dan terhubung dinamis ke `ModularGarmentMount` -> `createClothPhysicalMaterial` (`uv1` + `bakedNormalMap` + `bakedAoMap` + Charlie sheen + `SkinnedDecalItem`) | `v5-01` lengan bawah masih menampakkan garis halus tipis transisi batas zona (`uv1.x`); ukuran nyata `S`–`XXL` morphs (`3.3`) belum dipisah jadi shape key terpisah |
| **Phase 4 (`Multi-Limb Rapier3D` + `SpringBone` + `AR`)** | 🟡 PARSIAL (MENUNGGU VERIFIKASI OWNER) | `NpcRagdollSolver` di-upgrade ke 11 rigid body kapsul (`hips`, `torso`, `head`, `upper_arm.L/R`, `forearm.L/R`, `thigh.L/R`, `shin.L/R`) dengan 10 `Spherical` `ImpulseJoint` + lantai studio (`y=-0.02`) + impuls tekuk lutut; `@pixiv/three-vrm-springbone` (`VRMSpringBoneManager`) terpasang pada `DEF-spine.003` di `MannequinModel.tsx` | Dalam jendela `2.4s` headless (`v5-10`), manekin membungkuk & lengan terentang namun panggul belum terjatuh rebah penuh ke lantai akibat inisialisasi WASM asinkron & batas `targetDrop=-0.44`; AR webcam & HP asli wajib diuji langsung Owner |
| **Phase 5 (`5.1` Verifikasi Otomatis Lokal)** | 🟡 TERVERIFIKASI LOKAL | `tsc --noEmit` web (`0` error), `mobile:typecheck` (`0` error), `vitest run` (`44/44` file, `290/290` test pass), `web:build` (`0` error, First Load JS `105 kB`, `/studio` `107 kB`), Playwright V5 `12/12` screenshot (`0 pageErrors`, `0 consoleErrors`, `0 badStatus`), port `3099` ditutup (`0` listener) | Belum deploy/push (`AGENTS.md` #7); ukuran akhir bundle `.open-next/` Worker belum dicek terpisah via `preview` |
