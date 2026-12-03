import * as THREE from 'three';

export interface QcGrazingPreset {
  id: string;
  deg: number;
  label: string;
}

export const QC_GRAZING_PRESETS: QcGrazingPreset[] = [
  { id: 'g15', deg: 15, label: 'Raking 15° · serat & permukaan' },
  { id: 'g30', deg: 30, label: 'Raking 30° · retak & kerut' },
  { id: 'g45', deg: 45, label: 'Raking 45° · detail cetak' },
  { id: 'diffuse', deg: 90, label: 'Difus 90° · warna jujur' },
];

export const QC_LAMP_CD = 7.2;

export function grazingToOffset(
  grazingDeg: number,
  dist: number = 1.6,
  azimuthDeg: number = 90
): THREE.Vector3 {
  const g = Number.isFinite(grazingDeg) ? Math.max(0, Math.min(90, grazingDeg)) : 90;
  const d = Number.isFinite(dist) && dist > 0 ? dist : 1.6;
  const a = Number.isFinite(azimuthDeg) ? (azimuthDeg * Math.PI) / 180 : Math.PI / 2;
  const gr = (g * Math.PI) / 180;
  const horiz = Math.cos(gr) * d;
  return new THREE.Vector3(horiz * Math.cos(a), horiz * Math.sin(a), Math.sin(gr) * d);
}

export function estimateLux(intensityCd: number, distM: number = 1.6): number {
  const I = Number.isFinite(intensityCd) ? Math.max(0, intensityCd) : 0;
  const d = Number.isFinite(distM) && distM > 0 ? distM : 1.6;
  const BOOTH_K = 1500 / (QC_LAMP_CD / (1.6 * 1.6));
  return Math.round(BOOTH_K * (I / (d * d)));
}

export function MOBILE_WIND_GUST(t: number): number {
  if (!Number.isFinite(t)) return 0.6;
  return 0.6 + 0.4 * Math.sin(t * 1.7) * Math.sin(t * 0.6 + 1.3);
}
