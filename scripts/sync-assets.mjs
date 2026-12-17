import fs from 'fs';
import path from 'path';

const srcModelsDir = path.resolve('kaos-kami-web/public/models');
const destModelsDir = path.resolve('kaos-kami-mobile/public/models');
const androidModelsDir = path.resolve('kaos-kami-mobile/android/app/src/main/assets/public/models');

// SOFT-DISABLE DRACO 14 Sep 2026 (keputusan owner, paritas web non-Draco):
// JANGAN salin varian Draco (*.draco.glb), decoder, atau model web-only/duplikat ke mobile.
const EXCLUDE_PATTERNS = [
  /\.draco\.glb$/i,
  /^mannequin.*\.glb$/i,
  /^outfits$/i,
  /^hoodie\.glb$/i,
  /^jacket\.lod1\.glb$/i,
];

function syncFolder(srcDir, dstMobile, dstAndroid) {
  if (!fs.existsSync(dstMobile)) fs.mkdirSync(dstMobile, { recursive: true });
  if (dstAndroid && !fs.existsSync(dstAndroid) && fs.existsSync(path.resolve('kaos-kami-mobile/android'))) {
    fs.mkdirSync(dstAndroid, { recursive: true });
  }
  const files = fs.readdirSync(srcDir);
  let count = 0;
  let androidCount = 0;
  for (const file of files) {
    if (EXCLUDE_PATTERNS.some((re) => re.test(file))) {
      continue;
    }
    const srcFile = path.join(srcDir, file);
    if (fs.statSync(srcFile).isDirectory()) {
      const subRes = syncFolder(
        srcFile,
        path.join(dstMobile, file),
        dstAndroid ? path.join(dstAndroid, file) : null
      );
      count += subRes.count;
      androidCount += subRes.androidCount;
    } else if (fs.statSync(srcFile).isFile()) {
      fs.copyFileSync(srcFile, path.join(dstMobile, file));
      count++;
      if (dstAndroid && fs.existsSync(dstAndroid)) {
        fs.copyFileSync(srcFile, path.join(dstAndroid, file));
        androidCount++;
      }
    }
  }
  return { count, androidCount };
}

if (fs.existsSync(srcModelsDir)) {
  const { count, androidCount } = syncFolder(srcModelsDir, destModelsDir, androidModelsDir);
  console.log(`[Sync Assets] Berhasil menyinkronkan ${count} file 3D model ke kaos-kami-mobile/public/models!`);
  if (androidCount > 0) {
    console.log(`[Sync Assets] Berhasil menyinkronkan ${androidCount} file 3D model ke android assets!`);
  }
} else {
  console.warn(`[Sync Assets] Direktori sumber ${srcModelsDir} tidak ditemukan.`);
}
