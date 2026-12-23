import { tieUnits } from '@/lib/format';
import { formatById } from '@/lib/sim/display';
import { ROTOR, balancingSim, type BalancingParams } from '@/lib/sim/balancing.sim';
import type { SimQuantities } from '@/lib/sim/types';
import { SLOW_MOTION } from './geometry';

/**
 * Görünümün metinleri (saf). Kapı kilitliyken yalnızca soruda yazanlar açıktır: rotorun duruşu ve statik dengesi.
 * Yatakların çekişi, yönü ve dinamik denge gizlidir.
 */

/** Gizli ya da olmayan değer */
const HIDDEN = '—';
const say = (q: SimQuantities, id: string): string => formatById(balancingSim, q, id);
const presence = (value: unknown): string => (value === true ? 'var' : 'yok');

/** İki yatağın çekişi arasındaki açı; çekiş yoksa değeri de yoktur (birimi tek başına kalmasın). */
const spreadText = (q: SimQuantities): string => (Number.isFinite(q.spread) ? say(q, 'spread') : HIDDEN);

/** İki yatağın çekişinin birbirine göre yönü; ara açıda sayısıyla */
function sense(q: SimQuantities): 'none' | 'same' | 'opposite' | 'between' {
  const angle = spreadText(q);
  return angle === HIDDEN ? 'none' : angle === '0°' ? 'same' : angle === '180°' ? 'opposite' : 'between';
}

interface ReadoutRow {
  id: string;
  label: string;
  symbol: string;
  value: string;
}

const weightOf = (q: SimQuantities, method: BalancingParams['method']): string =>
  method === 'none' ? 'yok' : method === 'one' ? say(q, 'weight') : `2 × ${say(q, 'weight')}`;

export function readoutRows(q: SimQuantities, { method }: BalancingParams, locked: boolean): ReadoutRow[] {
  const row = (id: string, label: string, symbol: string, value: string): ReadoutRow => ({ id, label, symbol, value: locked ? HIDDEN : value });
  return [
    row('weight', 'Takılan ağırlık', '', weightOf(q, method)),
    row('static', 'Statik denge', '', presence(q.statically)),
    row('dynamic', 'Dinamik denge', '', presence(q.dynamically)),
    row('pull', 'Bir fazlalığın çekişi', 'F', say(q, 'pull')),
    row('couple', 'Kuvvet çifti', 'M', say(q, 'couple')),
    row('spread', 'İki yatağın çekişi arasındaki açı', '', spreadText(q)),
    row('bearing', 'Her yataktaki çekiş', 'R', say(q, 'bearing')),
  ];
}

/** Tuvale yazılanlar; değerler tablodakiyle aynı biçimdedir. */
export interface SceneTexts {
  static: string;
  dynamic: string;
  angle: string;
  speed: string;
  /** Ağırlık seçilmediyse yazı yoktur */
  weight: string | null;
  bearing: string;
  /** Kapı kilitliyken yazı yoktur */
  sense: string | null;
}

export function sceneTexts(q: SimQuantities, { speed, method }: BalancingParams, locked: boolean): SceneTexts {
  const senses = { none: 'çekiş yok', same: 'aynı yöne', opposite: 'zıt yönlere', between: `${spreadText(q)} arayla` };
  return {
    static: `statik denge: ${presence(q.statically)}`,
    dynamic: `dinamik denge: ${locked ? '?' : presence(q.dynamically)}`,
    angle: `φ = ${say(q, 'angle')}`,
    speed: speed === 0 ? 'duruyor' : say(q, 'speed'),
    weight: method === 'none' ? null : `takılan ${weightOf(q, method)}`,
    bearing: locked ? '?' : say(q, 'bearing'),
    sense: locked ? null : senses[sense(q)],
  };
}

export const LEGEND = [
  { swatch: 'excess', text: tieUnits(`Fazlalık: her diskte ${ROTOR.excess} g, eksenden ${ROTOR.radius} mm uzakta. Dolu daire sol diskte, halka sağ diskte`) },
  { swatch: 'weight', text: 'Taktığın dengeleme ağırlığı. Dolu kare solda ya da ortada, boş kare sağda' },
  { swatch: 'pull', text: 'Milin yatağı çekişi. Ok, yandan görünen düşey parçasıdır; soluk şeridin yarısı ve yatakta yazan sayı çekişin tamamıdır' },
  { swatch: 'mass', text: 'Kütle merkezi. Eksenden kaçıklığı çok büyütülmüştür' },
] as const;
/** Lejantın renksiz son satırı */
export const SLOW_NOTE = `Hareket ${SLOW_MOTION} kat yavaşlatılmıştır`;

const SCENE = tieUnits(`Aynı rotorun uçtan ve yandan görünüşü: iki yatağın arasında iki disk, her birinde ${ROTOR.excess} g fazlalık.`);

const controls = (q: SimQuantities, { speed, method }: BalancingParams): string => {
  const weight = say(q, 'weight');
  // Karşılıklı fazlalıkların toplamı sıfırdır: seçilse de ortaya takılacak bir ağırlık yoktur.
  const single = Math.round(q.weight as number) === 0 ? `ortaya takılacak tek ağırlığın kütlesi ${weight}` : `milin ortasında ${weight}'lık bir dengeleme ağırlığı var`;
  return (
    `${speed === 0 ? 'Rotor duruyor' : `Rotor ${say(q, 'speed')} ile dönüyor`}, fazlalıkların arasındaki açı ${say(q, 'angle')}, ` +
    { none: 'dengeleme ağırlığı yok', one: single, two: `her diskte ${weight}'lık bir dengeleme ağırlığı var` }[method]
  );
};

const balance = (q: SimQuantities): string => `statik denge ${presence(q.statically)}, dinamik denge ${presence(q.dynamically)}`;

export function stageLabel(q: SimQuantities, params: BalancingParams, locked: boolean): string {
  const start = `${SCENE} ${controls(q, params)}.`;
  if (locked) return `${start} Yatakların çekişi tahminden sonra çizilir.`;
  const both = `Her yatak ${say(q, 'bearing')} ile çekiliyor`;
  const turning = 'çekişin yönü rotorla birlikte döner';
  const pulls = {
    none: params.speed > 0 ? 'Yataklarda çekiş yok.' : q.statically === true ? 'Rotor hangi konumda bırakılırsa orada kalır.' : 'Rotorun ağır yanı altta durur.',
    same: `${both}, ikisi aynı yöne; ${turning}.`,
    opposite: `${both}, ikisi zıt yönlere; ${turning}.`,
    between: `${both}, iki çekişin arasında ${spreadText(q)} var; ${turning}.`,
  };
  const state = balance(q);
  return `${start} ${state.charAt(0).toLocaleUpperCase('tr')}${state.slice(1)}. ${pulls[sense(q)]} Değerler tabloda.`;
}

export function summaryText(q: SimQuantities, params: BalancingParams, locked: boolean): string {
  if (locked) return `${controls(q, params)}.`;
  const pulls = { none: 'yataklarda çekiş yok', same: 'aynı yöne', opposite: 'zıt yönlere', between: `iki çekişin arasında ${spreadText(q)}` }[sense(q)];
  return `${controls(q, params)}: ${balance(q)}, ${sense(q) === 'none' ? pulls : `her yataktaki çekiş ${say(q, 'bearing')}, ${pulls}`}.`;
}
