# Kaos Kami 3D Asset Regeneration Pipeline (Commercially Safe & Low-Spec Friendly)

Pipeline ini memisahkan **pembuatan/simulasi berat** (Google Colab T4 gratis) dari **finishing/export `.glb`** (Blender Headless) dan **kompresi runtime** (`gltf-transform` `Meshopt` + `KTX2`), lalu menaruh `.glb` final statis di `kaos-kami-web/public/models/`.

## Lisensi Komersial (Terverifikasi 2026)
- **Manekin:** `MPFB2` (aset `CC0` Public Domain) / `Anny` (NAVER LABS, `Apache-2.0`). **Jangan gunakan `SMPL-X`** (non-komersial).
- **Pola & Simulasi Kain:** `GarmentCode` (`MIT`).
- **Runtime Web & Mobile:** `Three.js` + `three-mesh-bvh` + `MeshoptDecoder`.

## Alur Eksekusi
1. Buka `kaoskami_colab_garmentcode_pipeline.ipynb` di Google Colab (GPU T4 gratis) untuk menghasilkan `.obj` pakaian berlipatan kain XPBD sesuai ukuran ritel cm (`scaleCalibration.ts`).
2. Jalankan `blender_headless_finisher.py` (di Colab atau Blender 3.6.9 Portable lokal dengan `--background`) untuk *BVH clearance >= +4.5 mm*, *KD-Tree weight transfer*, *Gate 1–2 audit*, dan ekspor `.glb`.
3. Kompresi akhir dengan `@gltf-transform/cli` (`npx gltf-transform optimize in.glb out.glb --compress meshopt`) lalu jalankan `node scripts/sync-assets.mjs` untuk menyinkronkan ke mobile.
