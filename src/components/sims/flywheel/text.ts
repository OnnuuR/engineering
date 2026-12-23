import { tieUnits } from '@/lib/format';
import { PERIOD, STROKE } from '@/lib/physics/flywheel';
import { formatById } from '@/lib/sim/display';
import { flywheelSim } from '@/lib/sim/flywheel.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { SLOW_MOTION } from './geometry';

/** Görünümün metinleri (saf). Kapı kilitliyken yalnızca soruda yazanlar ve öğrencinin seçtikleri açıktır. */
const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(flywheelSim, q, id);

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

export function readoutRows(q: SimQuantities, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : say(q, id) });
  return [
    row('stored', 'Vuruştan önce volandaki enerji', 'E'),
    row('taken', 'Vuruşun volandan aldığı enerji', 'ΔE'),
    row('slowest', 'Vuruşun sonundaki hız', 'ω_min'),
    row('fluctuation', 'Hız dalgalanması', 'δ'),
    row('strokePower', 'Vuruşun gücü', ''),
    row('motorPower', 'Motorun gücü', 'P'),
  ];
}

/** Tuvale yazılanlar; değerler tablodakiyle aynı biçimdedir. */
export interface SceneTexts {
  before: string;
  inertia: string;
  stroke: string;
  strokeEnd: string;
  period: string;
  /** Vuruşun gücü [kW]: yazısının yeri */
  strokeKw: number;
  /** `null`: kapı kilitli */
  live: { after: string; bucket: string; delta: string; motor: string; slowest: number; motorKw: number } | null;
}

const seconds = (time: number): string => tieUnits(`${String(time).replace('.', ',')} s`);

export function sceneTexts(q: SimQuantities, locked: boolean): SceneTexts {
  return {
    before: say(q, 'speed'),
    inertia: `I = ${say(q, 'inertia')}`,
    stroke: `vuruş ${say(q, 'strokePower')}`,
    strokeEnd: seconds(STROKE),
    period: seconds(PERIOD),
    strokeKw: q.strokePower as number,
    live: locked
      ? null
      : {
          after: say(q, 'slowest'),
          bucket: `kova ${say(q, 'taken')}`,
          delta: `δ = ${say(q, 'fluctuation')}`,
          motor: `motor ${say(q, 'motorPower')}`,
          slowest: q.slowest as number,
          motorKw: q.motorPower as number,
        },
  };
}

export const LEGEND = [
  { swatch: 'store', text: 'Volan ve deposu: tabanı I, derinliği hızın karesi, suyu saklanan enerji' },
  { swatch: 'stroke', text: 'Vuruş ve volandan aldığı kova; güç grafiğinde de alan enerjidir' },
  { swatch: 'motor', text: 'Motor ve verdiği güç' },
] as const;
/** Lejantın renksiz son satırı */
export const SLOW_NOTE = `Hareket ${SLOW_MOTION} kat yavaşlatılmıştır`;

const controls = (q: SimQuantities): string =>
  `Volanın atalet momenti ${say(q, 'inertia')}, vuruştan önceki hız ${say(q, 'speed')}, bir vuruşun işi ${say(q, 'work')}`;

export function stageLabel(q: SimQuantities, locked: boolean): string {
  if (locked) {
    return (
      `Üstünde volan dönen pres, volanın enerjisini gösteren su deposu ve bir saniyelik güç grafiği. ${controls(q)}; vuruşun gücü ${say(q, 'strokePower')}. ` +
      'Motorun gücü ve vuruşun depodan aldığı tahminden sonra çizilir.'
    );
  }
  return (
    `Üstünde volan dönen pres, volanın enerjisini gösteren su deposu ve bir saniyelik güç grafiği. ${controls(q)}. ` +
    `Vuruş depodan ${say(q, 'taken')} alır, hız ${say(q, 'slowest')} olur, hız dalgalanması ${say(q, 'fluctuation')}. ` +
    `Grafikte vuruş 0,1 saniye süren ${say(q, 'strokePower')}'lık bir kule, motor bütün saniye süren ${say(q, 'motorPower')}'lık ince bir şerittir; ikisinin alanı eşittir. Değerler tabloda.`
  );
}

export function summaryText(q: SimQuantities, locked: boolean): string {
  if (locked) return `${controls(q)}.`;
  return `${controls(q)}: vuruşun sonundaki hız ${say(q, 'slowest')}, hız dalgalanması ${say(q, 'fluctuation')}, motorun gücü ${say(q, 'motorPower')}.`;
}
