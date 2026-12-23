import { formatNumber, joinValue, tieUnits } from '@/lib/format';
import { cutAt, findForce, HEIGHT, LOAD, reactions, shearAt, type BarKind } from '@/lib/physics/truss';
import type { NumberRange, SimDefinition, SimParams, SimQuantities } from './types';

/**
 * Kafes köprüde kesim yöntemi (`physics/truss.ts`). Öğrenci kesimin hangi çaprazdan geçtiğini, hangi çubuğu aradığını
 * ve yükün hangi alt düğümde olduğunu seçer: 6 × 3 × 3 = 54 durum. Köprünün ölçüleri ve yük sabittir. Model her durumda
 * geçerlidir (statikçe belirli kafesin dengesi): uyarı bölgesi yoktur.
 */
const RANGES: Readonly<Record<'cut' | 'a', NumberRange>> = {
  /** Uçtaki iki çapraz yok: oradan geçen kesim üst başlığı kesmez */
  cut: { min: 2, max: 7, step: 1 },
  a: { min: 3, max: 9, step: 3 },
};
const KINDS = ['top', 'diagonal', 'bottom'] as const satisfies readonly BarKind[];
export interface TrussParams {
  /** Kesilen çapraz, soldan sayılır */
  cut: number;
  /** Aranan çubuk */
  seek: BarKind;
  /** Yükün sol mesnetten uzaklığı [m] */
  a: number;
}
const DEFAULTS: TrussParams = { cut: 2, seek: 'diagonal', a: 6 };

const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const isKind = (value: unknown): value is BarKind => KINDS.some((known) => known === value);
const settle = (value: number, { min, max, step }: NumberRange): number => min + Math.round((Math.min(max, Math.max(min, value)) - min) / step) * step;
/** Kayan nokta artığı (22,499999999999996) atılır; −0 yazılmaz. */
const clean = (value: number): number => Math.round(value * 1e9) / 1e9 + 0;

/** HESAP yolu: eksik parametre varsayılanla tamamlanır, verilen değer kırpılmaz, köprüde olmayan yer hata verir. */
export function parseTrussParams(params: SimParams): TrussParams {
  const bad = (id: string): never => {
    throw new TypeError(`truss: "${id}" geçersiz (gelen: ${JSON.stringify(params[id])})`);
  };
  const { cut = DEFAULTS.cut, seek = DEFAULTS.seek, a = DEFAULTS.a } = params;
  const onStep = (value: unknown, range: NumberRange): value is number => isFiniteNumber(value) && settle(value, range) === value;
  return { cut: onStep(cut, RANGES.cut) ? cut : bad('cut'), seek: isKind(seek) ? seek : bad('seek'), a: onStep(a, RANGES.a) ? a : bad('a') };
}

const number = (label: string, symbol: string, unit: string) => ({ kind: 'number', label, symbol, unit, digits: 1, trimZeros: true }) as const;
const flag = (label: string) => ({ kind: 'flag', label, symbol: '' }) as const;

export const trussSim: SimDefinition = {
  key: 'truss',
  params: [
    {
      id: 'cut',
      kind: 'number',
      label: 'Kesilen çapraz',
      symbol: '',
      unit: '',
      digits: 0,
      valueText: (value) => `soldan ${formatNumber(value, 0)}. çapraz`,
      hint: 'Soldan sayılır. Kesim üst ve alt başlıktan da geçer.',
    },
    {
      id: 'seek',
      kind: 'choice',
      label: 'Aranan çubuk',
      symbol: '',
      options: [
        { value: 'top', label: 'Üst başlık' },
        { value: 'diagonal', label: 'Çapraz' },
        { value: 'bottom', label: 'Alt başlık' },
      ],
    },
    {
      id: 'a',
      kind: 'number',
      label: 'Yükün yeri',
      symbol: 'a',
      unit: 'm',
      digits: 0,
      valueText: (value) => `sol mesnetten ${joinValue({ value: formatNumber(value, 0), unit: 'm' })} uzakta`,
      hint: tieUnits('Sol mesnetten ölçülür. Göz 3 m, yükseklik 2 m, yük 24 kN.'),
    },
  ],
  quantities: {
    cut: { kind: 'number', label: 'Kesilen çapraz', symbol: '', digits: 0 },
    a: number('Yükün yeri', 'a', 'm'),
    load: number('Yük', 'P', 'kN'),
    height: number('Köprünün yüksekliği', 'h', 'm'),
    ra: number('Sol tepki', 'R_A', 'kN'),
    rb: number('Sağ tepki', 'R_B', 'kN'),
    v: number('Sol parçadaki dış kuvvetlerin düşey toplamı', 'V', 'kN'),
    /** Çapraz aranırken raptiye yoktur: yeri ve ona göre moment `NaN` */
    pin: number('Raptiyenin sol mesnetten uzaklığı', '', 'm'),
    m: number('Sol parçadaki dış kuvvetlerin raptiyeye göre momenti, saat yönünde', 'M', 'kN·m'),
    n: number('Aranan çubuğun kuvveti', 'N', 'kN'),
    size: number('Aranan çubuğun kuvvetinin büyüklüğü', '', 'kN'),
    tension: flag('Aranan çubuk çekmeye çalışıyor'),
    outside: flag('Raptiye sol parçanın dışında'),
  },
  highlights: [],
  defaults: () => ({ ...DEFAULTS }),
  range(id) {
    if (id === 'cut' || id === 'a') return RANGES[id];
    throw new Error(`truss: "${id}" sayısal bir parametre değil`);
  },
  /** ETKİLEŞİM yolu: bozuk değeri önceki değerle onarır, aralığa ve adıma oturtur. */
  normalize(patch, previous) {
    const pick = (id: 'cut' | 'a'): number => settle([patch[id], previous?.[id]].find(isFiniteNumber) ?? DEFAULTS[id], RANGES[id]);
    return { cut: pick('cut'), seek: [patch.seek, previous?.seek].find(isKind) ?? DEFAULTS.seek, a: pick('a') };
  },
  solve(params): SimQuantities {
    const { cut, seek, a } = parseTrussParams(params);
    const x = cutAt(cut);
    const { force, pin, moment } = findForce(x, a, seek);
    const { left, right } = reactions(a);
    return {
      cut,
      a,
      load: LOAD,
      height: HEIGHT,
      ra: clean(left),
      rb: clean(right),
      v: clean(shearAt(x, a)),
      pin: pin ? clean(pin.x) : Number.NaN,
      m: moment === null ? Number.NaN : clean(moment),
      n: clean(force),
      size: clean(Math.abs(force)),
      tension: force > 0,
      outside: pin !== null && pin.x > x,
    };
  },
};
