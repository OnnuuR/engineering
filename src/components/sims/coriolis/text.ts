import { coriolisSim, type CoriolisParams } from '@/lib/sim/coriolis.sim';
import { formatById } from '@/lib/sim/display';
import type { SimQuantities } from '@/lib/sim/types';
import type { Tone } from './labels';

/** Görünümün metinleri (saf). Kapı kilitliyken ivmeler ve yan kuvvet (kapının cevabı) yazılmaz. */
const text = (q: SimQuantities, id: string): string => formatById(coriolisSim, q, id);

export const HIDDEN = '—';

/** Coriolis ivmesinin yönü, sözle. */
export const directionOf = (q: SimQuantities): string => (q.along ? 'dönme yönünde' : q.against ? 'dönmeye ters' : 'yok');

export interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, value: string): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  if (!q.grooved) {
    return [
      row('sideForce', 'Diske etkiyen yatay kuvvet', '', text(q, 'sideForce')),
      row('acceleration', 'İvmesi, sabit gözlemciye göre', '', '0,00\u202fm/s²'),
      row('fixedSpeed', 'Hızı, sabit gözlemciye göre', '', text({ ...q, relativeSpeed: Math.abs(q.v as number) }, 'relativeSpeed')),
      row('relativeSpeed', 'Hızı, tablaya göre', '', text(q, 'relativeSpeed')),
    ];
  }
  return [
    row('coriolis', 'Coriolis ivmesi', '2ωv', text(q, 'coriolis')),
    row('direction', 'Yönü', '', directionOf(q)),
    row('centripetal', 'Merkezcil ivme', 'ω²r', text(q, 'centripetal')),
    row('sideForce', 'Yan duvarın kuvveti', 'N', text(q, 'sideForce')),
  ];
}

type Line = { text: string; tone: Tone };

/** Tuvalin değer satırları. */
export function bandLines(q: SimQuantities): Line[] {
  if (!q.grooved) return [{ text: 'yatay kuvvet yok', tone: 'coriolis' }];
  return [
    { text: `Coriolis = ${text(q, 'coriolis')}`, tone: 'coriolis' },
    { text: `merkezcil = ${text(q, 'centripetal')}`, tone: 'centripetal' },
  ];
}

/** "İki yarı" çizimlerinin başlıkları. */
export const panelLines = (q: SimQuantities): [string, string] =>
  q.v === 0 ? ['v = 0', 'ωr sabit'] : ['v döner', q.along ? 'ωr büyür' : 'ωr küçülür'];

/** Serbest diski iki gözlemci nasıl görür? */
export function observerLines(q: SimQuantities): Line[] {
  const still = q.v === 0;
  return [
    { text: `yerden: ${still ? 'duruyor' : 'düz yol'}`, tone: 'fixed' },
    { text: `tabladan: ${still ? 'çember' : 'eğri yol'}`, tone: 'table' },
  ];
}

const motionOf = (p: CoriolisParams): string => {
  const speed = `${Math.abs(p.v).toFixed(1).replace('.', ',')}\u202fm/s`;
  return p.v === 0 ? 'merkez doğrusunda yer değiştirmiyor' : `merkez doğrusunda ${speed} ile ${p.v > 0 ? 'dışa' : 'içe'} gidiyor`;
};

export function stageLabel(p: CoriolisParams, q: SimQuantities, locked: boolean): string {
  const scene = p.guide === 'groove' ? 'Üstten görülen, dönen bir tabla; radyal oluğunda bir blok.' : 'Üstten görülen, dönen bir tabla; üstünde serbest bir disk.';
  if (locked) return `${scene} Oklar ve değerler tahminden sonra görünür.`;
  const what = p.guide === 'groove' ? 'Blok' : 'Disk';
  const state = `${scene} ${what} merkezden ${text(q, 'r')} uzakta ve ${motionOf(p)}.`;
  if (p.guide === 'free') {
    return `${state} Yatay kuvvet yok: sabit gözlemciye göre ${p.v === 0 ? 'duruyor, tablaya göre çember çiziyor' : 'düz gidiyor, tablaya göre eğri çiziyor'}.`;
  }
  const coriolis = p.v === 0 ? 'Coriolis oku yok' : `Coriolis oku yana, ${directionOf(q)}`;
  return `${state} ${coriolis}; merkezcil ok merkeze doğru. Değerler tabloda.`;
}

export function summaryText(p: CoriolisParams, q: SimQuantities, locked: boolean): string {
  const head = `Uzaklık ${text(q, 'r')}, açısal hız ${text(q, 'omega')}, kütle ${text(q, 'mass')}; ${p.guide === 'groove' ? 'blok' : 'serbest disk'} ${motionOf(p)}`;
  if (locked) return `${head}.`;
  if (p.guide === 'free') return `${head}: yatay kuvvet yok, tablaya göre hızı ${text(q, 'relativeSpeed')}.`;
  const direction = p.v === 0 ? '' : ` ${directionOf(q)}`;
  return `${head}: Coriolis ivmesi ${text(q, 'coriolis')}${direction}, merkezcil ivme ${text(q, 'centripetal')}, yan kuvvet ${text(q, 'sideForce')}.`;
}

