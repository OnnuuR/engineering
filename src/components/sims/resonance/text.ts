import { formatById } from '@/lib/sim/display';
import { resonanceSim } from '@/lib/sim/resonance.sim';
import type { SimQuantities } from '@/lib/sim/types';

/**
 * Görünümün metinleri (saf). Kapı kilitliyken o anki genlik oranı ve faz (kapının cevabı) hiçbirinde
 * yazılmaz; yalnız sönüme bağlı satırlar açık kalır.
 */
const text = (q: SimQuantities, id: string): string => formatById(resonanceSim, q, id);

export const HIDDEN = '—';

/** Kütlenin kuvvete göre hareketi, sözle; sınırlar yuvarlanmış açıya bakar, tabloyla çelişmez. */
export function phaseWords(q: SimQuantities): string {
  const degrees = Math.round(q.phase as number);
  if (degrees <= 30) return 'kuvvetle neredeyse birlikte';
  if (degrees === 90) return 'kuvvetin çeyrek tur gerisinde';
  if (degrees >= 150) return 'kuvvete neredeyse zıt';
  return degrees < 90 ? 'kuvvetin çeyrek turdan az gerisinde' : 'kuvvetin çeyrek turdan çok gerisinde';
}

export interface ReadoutRow {
  id: 'ratio' | 'phase' | 'peak' | 'resonant';
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  return [
    { id: 'ratio', label: 'Genlik oranı', symbol: 'M', value: locked ? HIDDEN : text(q, 'ratio') },
    { id: 'phase', label: 'Faz açısı', symbol: 'φ', value: locked ? HIDDEN : text(q, 'phase') },
    { id: 'peak', label: 'Eğrinin tepesi', symbol: '', value: q.hasPeak ? `r = ${text(q, 'peakR')}` : 'tepe yok' },
    { id: 'resonant', label: 'r = 1 iken genlik oranı', symbol: '1/(2ζ)', value: text(q, 'resonantRatio') },
  ];
}

export const sceneTexts = (q: SimQuantities): { ratio: string; phase: string } => ({ ratio: text(q, 'ratio'), phase: text(q, 'phase') });

const SCENERY = 'Yay ve sönümleyici üstünde duran, düşey bir kuvvetle zorlanan kütle; yanında faz kadranı, genlik ve faz eğrilerinin eksenleri.';

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) return `${SCENERY} Okumalar tahminden sonra görünür.`;
  return (
    `Yay ve sönümleyici üstünde duran, düşey bir kuvvetle zorlanan kütle. Frekans oranı ${text(q, 'r')}, sönüm oranı ${text(q, 'zeta')}. ` +
    `Kütle ${phaseWords(q)} hareket eder. Kadranda kuvvetin uzun ibresi ile kütlenin kısa ibresi arasındaki açı faz açısıdır; ` +
    'eğrilerde o anki frekans bir noktayla işaretlidir. Değerler tabloda.'
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  const head = `Frekans oranı ${text(q, 'r')}, sönüm oranı ${text(q, 'zeta')}`;
  return locked ? `${head}.` : `${head}: genlik oranı ${text(q, 'ratio')}, faz açısı ${text(q, 'phase')}; kütle ${phaseWords(q)}.`;
}
