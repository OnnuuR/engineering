import { formatNumber, parseUserNumber } from '@/lib/format';
import { inputOf, outputOf, type Member, type Turns } from '@/lib/physics/planetary';
import { formatById } from '@/lib/sim/display';
import { MEMBER_NAMES, planetarySim, type PlanetaryParams } from '@/lib/sim/planetary.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { quartersOf } from './geometry';

/**
 * Görünümün metinleri (saf). Kapı kilitliyken turlar ve oran yazılmaz: planetin turu kapının cevabıdır. Tabloda ve
 * tuvalde yönü işaret söyler (artı: saat yönünün tersi), ekran okuyucuya sözle söylenir.
 */
const HIDDEN = '—';
type Part = Member | 'planet';

/** Dışarıdan görülen tur, birimiyle: "2,00 tur" */
export const turnOf = (q: SimQuantities, id: Part): string => formatById(planetarySim, q, id);
/** Yalnızca sayısı: "2,00" */
export const countOf = (q: SimQuantities, id: Part): string => turnOf(q, id).split('\u202f')[0]!;
export const ratioOf = (q: SimQuantities): string => formatById(planetarySim, q, 'ratio');

const shown = (q: SimQuantities, id: Part): number => parseUserNumber(countOf(q, id))!;
/**
 * Üyenin kola göre turu. Yazılan toplamdan yazılan kol turunun farkıdır: "0,84 + (−2,29) = −1,45" toplamı ekranda
 * her durumda tutar; ayrı ayrı yuvarlansaydı son basamak kimi durumda bir şaşardı.
 */
export const relativeOf = (q: SimQuantities, id: Part): string => formatNumber(shown(q, id) - shown(q, 'arm'), 2);

export const READOUT_HEADS = ['Kolla', 'Kola göre', 'Dışarıdan'] as const;

interface ReadoutRow {
  id: Part;
  label: string;
  /** Kolla, kola göre ve dışarıdan (ikisinin toplamı) */
  cells: readonly [string, string, string];
}

const capital = (text: string): string => text.charAt(0).toLocaleUpperCase('tr') + text.slice(1);

export const readoutRows = (q: SimQuantities, locked: boolean): ReadoutRow[] =>
  (['sun', 'planet', 'ring', 'arm'] as const).map((id) => ({
    id,
    label: capital(MEMBER_NAMES[id]),
    cells: locked ? [HIDDEN, HIDDEN, HIDDEN] : [countOf(q, 'arm'), relativeOf(q, id), countOf(q, id)],
  }));

/** Tablonun son satırı */
export const ratioCell = (q: SimQuantities, locked: boolean): string => (locked ? HIDDEN : ratioOf(q));

/** Tablonun altındaki satır: oranın hangi iki üyenin hızı olduğu ve ne yaptığı */
export function ratioLine({ held }: PlanetaryParams, q: SimQuantities, locked: boolean): string {
  const sign = 'Artı tur saat yönünün tersinedir.';
  if (locked) return sign;
  const ratio = q.ratio as number;
  const size = Math.abs(ratio);
  const speed = size >= 1 ? `${formatNumber(size, 2)} kat yavaş` : `${formatNumber(1 / size, 2)} kat hızlı`;
  return `${sign} i = ${MEMBER_NAMES[inputOf(held)]} ÷ ${MEMBER_NAMES[outputOf(held)]}: çıkış ${ratio < 0 ? 'ters' : 'aynı'} yöne, girişten ${speed} döner.`;
}

/** "saat yönünde 2,00 tur": işaret sözle */
function turnWords(q: SimQuantities, id: Part): string {
  const value = q[id] as number;
  const size = turnOf({ ...q, [id]: Math.abs(value) }, id);
  return value === 0 ? size : `${value > 0 ? 'saat yönünün tersine' : 'saat yönünde'} ${size}`;
}

const DIRECTIONS = ['yukarı', 'sol üste', 'sola', 'sol alta', 'aşağı', 'sağ alta', 'sağa', 'sağ üste'] as const;
/** Boyalı okun baktığı yön; başlangıçta yukarı bakar. */
function facing(turns: number): string {
  const eighths = 8 * (turns - Math.floor(turns));
  const nearest = Math.round(eighths);
  const exact = Math.abs(eighths - nearest) < 0.08;
  return `${exact ? '' : 'yaklaşık '}${DIRECTIONS[nearest % 8]!}`;
}

const PLACES = ['üstte', 'solda', 'altta', 'sağda'] as const;
export const turnsOf = (q: SimQuantities): Turns => ({ sun: q.sun as number, arm: q.arm as number, ring: q.ring as number, planet: q.planet as number });
/** İzler sırasıyla: "solda aşağı, altta yukarı, sağda aşağı" */
const ghostWords = (q: SimQuantities): string =>
  quartersOf(turnsOf(q))
    .map(({ quarter, turns }) => `${PLACES[quarter % 4]!} ${facing(turns)}`)
    .join(', ');

const scenery = (q: SimQuantities): string =>
  `Önden görülen planet dişli takımı: ortada güneş (${formatById(planetarySim, q, 'zs')} diş), dışta çember (${formatById(planetarySim, q, 'zr')} diş), aralarında planet (${formatById(planetarySim, q, 'zp')} diş). Kol planetin milini taşır.`;

export function stageLabel({ held }: PlanetaryParams, q: SimQuantities, locked: boolean): string {
  const scene = `${scenery(q)} ${capital(MEMBER_NAMES[held])} tutulu.`;
  if (locked) return `${scene} İzler ve turlar tahminden sonra çizilir.`;
  const arrow = `Planete boyalı ok ${facing(q.planet as number)} bakıyor`;
  if (q.turns === 0) return `${scene} Henüz hiçbir üye dönmedi. ${arrow}.`;
  const [input, output] = [inputOf(held), outputOf(held)];
  const turned = `${capital(MEMBER_NAMES[input])} ${turnWords(q, input)}, ${MEMBER_NAMES[output]} ${turnWords(q, output)}, planet ${turnWords(q, 'planet')} döndü.`;
  const trail = held === 'arm' ? 'Kol durduğu için planet dolanmadı, izi yok.' : `Soluk izlerde ok ${ghostWords(q)} bakıyor.`;
  return `${scene} ${turned} ${arrow}. ${trail}`;
}

export function summaryText({ held }: PlanetaryParams, q: SimQuantities, locked: boolean): string {
  const count = (id: 'zs' | 'zp' | 'zr') => formatById(planetarySim, q, id);
  const head = `${capital(MEMBER_NAMES[held])} tutulu; güneş ${count('zs')}, planet ${count('zp')}, çember ${count('zr')} diş. Giriş ${MEMBER_NAMES[inputOf(held)]}, ${turnWords(q, inputOf(held))}`;
  if (locked) return `${head}.`;
  return `${head}; çıkış ${MEMBER_NAMES[outputOf(held)]}, ${turnWords(q, outputOf(held))}. Planet ${turnWords(q, 'planet')}: kolla ${countOf(q, 'arm')}, kola göre ${relativeOf(q, 'planet')}. Çevrim oranı ${ratioOf(q)}.`;
}
