import { METAL, isClosePacked, letterAt } from '@/lib/physics/crystal';
import { NAME, crystalSim, type CrystalParams } from '@/lib/sim/crystal.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import { rowVerdict, type Scene } from './labels';

/** Görünümün metinleri (saf): ekran okuyucu adı, durulunca okunan özet, tablo ve tuval yazıları. */
export const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(crystalSim, q, id);

/** Kat dizisi (istif sırası), alttan üste */
export const sequenceText = ({ structure, layers }: CrystalParams): string => Array.from({ length: layers }, (_, k) => letterAt(structure, k)).join('');

export function stageLabel(p: CrystalParams, q: SimQuantities, locked: boolean): string {
  if (locked) return 'Alttan aydınlatılmış camın üstünde iki bilye katı, tepeden ve yandan. Üst üste kat koymak ve yapıyı değiştirmek tahminden sonra açılır.';
  const light = (q.open as number) > 0 ? 'bilyelerin arasından ışık geçiyor' : 'ışık bütünüyle kesik';
  const verdict = rowVerdict(p);
  const side = verdict ? `eğik bilye sırası ${verdict}` : isClosePacked(p.structure) ? 'üst kat alttakinin çukurlarında' : 'aynı kattaki bilyeler birbirine değmiyor';
  const cell = p.cell ? ` Yanında birim hücre: ${p.structure === 'sph' ? 'altıgen prizma' : 'küp'}.` : '';
  return `Alttan aydınlatılmış camın üstünde ${NAME[p.structure]} dizili bilyeler, ${say(q, 'layers')} kat. Tepeden: ${light}. Yandan: ${p.layers === 1 ? 'tek kat' : side}.${cell} Değerler tabloda.`;
}

export function summaryText(p: CrystalParams, q: SimQuantities, locked: boolean): string {
  const given = `${NAME[p.structure]}, ${say(q, 'layers')} kat`;
  if (locked) return `${given}.`;
  return `${given}, dizi ${sequenceText(p)}: ışık geçen alan ${say(q, 'open')}, komşu sayısı ${say(q, 'neighbors')}, doluluk oranı ${say(q, 'packing')}.${p.cell ? ' Birim hücre görünüyor.' : ''}`;
}

interface ReadoutRow {
  id: string;
  label: string;
  /** Adın yanında soluk yazılan açıklama */
  note: string;
  value: string;
}

export function readoutRows(p: CrystalParams, q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, note = '', value = say(q, id)): ReadoutRow => ({ id, label, note, value: locked ? HIDDEN : value });
  return [
    row('structure', 'Yapı', '', `${NAME[p.structure]} (ör. ${METAL[p.structure].name})`),
    row('sequence', 'Kat dizisi', '', sequenceText(p)),
    row('open', 'Işık geçen alan'),
    row('neighbors', 'Komşu sayısı', '(büyük kristal)'),
    row('packing', 'Doluluk oranı', '(büyük kristal)'),
    row('planes', 'Sıkı kat yönü', '', (q.planes as number) > 0 ? say(q, 'planes') : 'yok'),
  ];
}

/** Tuvalin durumu. Kilitliyken iki katlı açılış yığını durur: üçüncü kat ve hiçbir değer çizilmez. */
export const sceneState = (p: CrystalParams, q: SimQuantities, locked: boolean): Scene =>
  locked ? { structure: 'sph', layers: 2, openText: null } : { structure: p.structure, layers: p.layers, openText: say(q, 'open') };
