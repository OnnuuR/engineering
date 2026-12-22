/**
 * Statik çizim dilinin saf geometrisi: ok, moment yayı, yazı kutusu. Simülasyondan bağımsızdır;
 * ikinci kullanıcısı moment ve kuvvet çifti sayfasıdır (ok ve yay), sonra kafes ve kiriş (mesnetler).
 * Ekran koordinatı: x sağa, y aşağı. Yön (ux, uy) birim vektördür.
 */
export interface Pt {
  x: number;
  y: number;
}
export interface ArrowShape {
  tail: Pt;
  tip: Pt;
  head: string;
  /** Gövdenin bittiği yer: ucun içine girmez */
  neck: Pt;
}
const HEAD = 11;
const HALF = 5.5;

/** `at` noktasından geçen ok. `anchor`: ok bu noktadan çıkar (çeker) ya da bu noktaya varır (iter). */
export function arrow(at: Pt, ux: number, uy: number, length: number, anchor: 'tail' | 'tip'): ArrowShape {
  const tail = anchor === 'tail' ? at : { x: at.x - ux * length, y: at.y - uy * length };
  const tip = anchor === 'tail' ? { x: at.x + ux * length, y: at.y + uy * length } : at;
  const h = Math.min(HEAD, length * 0.7);
  const w = (HALF * h) / HEAD;
  const neck = { x: tip.x - ux * h, y: tip.y - uy * h };
  const f = (p: Pt) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  return { tail, tip, neck, head: `M${f(tip)}L${f({ x: neck.x - uy * w, y: neck.y + ux * w })}L${f({ x: neck.x + uy * w, y: neck.y - ux * w })}Z` };
}
