import { STRAIGHT, motionAt } from '@/lib/physics/curvilinear';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Eğrisel hareket: kuş bakışı bir yolda araba, yolun kıyısında onu izleyen radar. Üç kaydırıcı tek bir anı kurar:
 * konum s arabayı yolda başka yere koyar (hızlandırmaz), sürat ve teğetsel ivme o anın değerleridir.
 *
 * `axes` yalnızca çizimdir: ivme okunun hangi eksenlere bölündüğü. Sayfada kaydırıcı ya da "Gelişmiş" kontrolü
 * değildir, düğmelerini görünüm kendisi çizer; hazır ayarlar bu yüzden onu her zaman verir.
 */
const S_RANGE: NumberRange = { min: 0, max: 142, step: 2 };
const V_RANGE: NumberRange = { min: 6, max: 16, step: 0.5 };
const AT_RANGE: NumberRange = { min: -4, max: 4, step: 0.5 };

export type Axes = 'nt' | 'polar';
export interface CurvilinearParams {
  s: number;
  v: number;
  at: number;
  axes: Axes;
}

const DEFAULTS: CurvilinearParams = { s: 0, v: 15, at: 0, axes: 'polar' };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isAxes = (value: unknown): value is Axes => value === 'nt' || value === 'polar';
const settle = (value: number, { min, max, step }: NumberRange): number =>
  // `+ 0`: eksi sıfır "−0,00" yazılmasın.
  Math.round((min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step) * 1e6) / 1e6 + 0;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, anlamsız değer hata verir. */
export function parseCurvilinearParams(params: SimParams): CurvilinearParams {
  const bad = (id: string): never => {
    throw new TypeError(`curvilinear: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { s = DEFAULTS.s, v = DEFAULTS.v, at = DEFAULTS.at, axes = DEFAULTS.axes } = params;
  return {
    s: isFiniteNumber(s) && s >= 0 ? s : bad('s'),
    v: isFiniteNumber(v) && v >= 0 ? v : bad('v'),
    at: isFiniteNumber(at) ? at : bad('at'),
    axes: isAxes(axes) ? axes : bad('axes'),
  };
}

/** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
function applyPatch(patch: SimParams, previous?: SimParams): CurvilinearParams {
  const base = previous ? applyPatch(previous) : DEFAULTS;
  return {
    s: settle(isFiniteNumber(patch.s) ? patch.s : base.s, S_RANGE),
    v: settle(isFiniteNumber(patch.v) ? patch.v : base.v, V_RANGE),
    at: settle(isFiniteNumber(patch.at) ? patch.at : base.at, AT_RANGE),
    axes: isAxes(patch.axes) ? patch.axes : base.axes,
  };
}

const magnitude = (value: number): string => `${Math.abs(value).toFixed(1).replace('.', ',')}\u202fm/s²`;

export const curvilinearSim: SimDefinition = {
  key: 'curvilinear',
  params: [
    {
      id: 's',
      kind: 'number',
      label: 'Yoldaki konum',
      symbol: 's',
      unit: 'm',
      digits: 0,
      valueText: (value) => `${Math.round(value)}\u202fm, ${value > STRAIGHT ? 'virajda' : 'düz yolda'}`,
    },
    { id: 'v', kind: 'number', label: 'Sürat', symbol: 'v', unit: 'm/s', digits: 1 },
    {
      id: 'at',
      kind: 'number',
      label: 'Teğetsel ivme (+ gaz)',
      symbol: 'v̇',
      unit: 'm/s²',
      digits: 2,
      valueText: (value) => (value === 0 ? 'sıfır, sürat sabit' : `${magnitude(value)}, araba ${value > 0 ? 'hızlanıyor' : 'yavaşlıyor'}`),
    },
    {
      id: 'axes',
      kind: 'choice',
      label: 'İvme okunu böl',
      symbol: '',
      options: [
        { value: 'nt', label: 'Yola göre: n\u2011t' },
        { value: 'polar', label: 'Radara göre: r\u2011θ' },
      ],
    },
  ],
  quantities: {
    s: { kind: 'number', label: 'Yoldaki konum', symbol: 's', unit: 'm', digits: 0 },
    v: { kind: 'number', label: 'Sürat', symbol: 'v', unit: 'm/s', digits: 1 },
    at: { kind: 'number', label: 'Teğetsel ivme', symbol: 'v̇', unit: 'm/s²', digits: 2 },
    an: { kind: 'number', label: 'Normal ivme', symbol: 'v²/ρ', unit: 'm/s²', digits: 2 },
    total: { kind: 'number', label: 'Toplam ivme', symbol: 'a', unit: 'm/s²', digits: 2 },
    r: { kind: 'number', label: 'Radardan uzaklık', symbol: 'r', unit: 'm', digits: 1 },
    rDot: { kind: 'number', label: 'Uzaklığın değişme hızı', symbol: 'ṙ', unit: 'm/s', digits: 2 },
    omega: { kind: 'number', label: 'Radarın baktığı yönün açısal hızı', symbol: 'ω', unit: 'rad/s', digits: 2 },
    rDotDot: { kind: 'number', label: 'Uzaklığın ikinci türevi', symbol: 'r̈', unit: 'm/s²', digits: 2 },
    spin: { kind: 'number', label: 'Bakış yönünün dönmesinden gelen terim', symbol: 'r·ω²', unit: 'm/s²', digits: 2 },
    radial: { kind: 'number', label: 'Radyal ivme', symbol: 'r̈ − r·ω²', unit: 'm/s²', digits: 2 },
    transverse: { kind: 'number', label: 'Enine ivme', symbol: 'r·α + 2·ṙ·ω', unit: 'm/s²', digits: 2 },
    /** Araba virajda (düz parçayı geçti) */
    curve: { kind: 'flag', label: 'Araba virajda', symbol: '' },
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 's') return S_RANGE;
    if (id === 'v') return V_RANGE;
    if (id === 'at') return AT_RANGE;
    throw new Error(`curvilinear: "${id}" sayısal bir parametre değil`);
  },
  normalize(patch, previous) {
    return { ...applyPatch(patch, previous) };
  },
  solve(params): SimQuantities {
    const { s, v, at } = parseCurvilinearParams(params);
    const m = motionAt(s, v, at);
    return {
      s,
      v,
      at,
      an: m.normalPart,
      total: m.total,
      r: m.r,
      rDot: m.rDot,
      omega: m.omega,
      rDotDot: m.rDotDot,
      spin: m.spin,
      radial: m.radial,
      transverse: m.transverse,
      curve: m.curvature > 0,
    };
  },
};
