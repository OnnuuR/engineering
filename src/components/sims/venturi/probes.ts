import { formatPressure, joinValue } from '@/lib/format';
import { PROFILE, type VenturiInput, type VenturiResult } from '@/lib/physics/venturi';
import { venturiSim } from '@/lib/sim/venturi.sim';
import type { Box } from '../shared/canvas';
import { radiusAt, xToPx, type Layout } from './geometry';

/**
 * Ölçme tüpleri (sayfa düzeyindeki `probes` seçeneği): her kesitte iki üstü açık tüp. Solda
 * çepere açılan küçük delikten yükselen tüp (su önünden akıp geçer: statik basınç), sağda ucu
 * akışa bakan tüp (su ucunda durur: durma basıncı). Hidrostatik bu sayfanın ön koşuludur;
 * öğrenci tüpteki suyun yüksekliğini p/ρg diye okur. Çizim bu yüzden fiziksel bir sütundur:
 *
 * - Gösterge basıncının sıfırı (atmosfer), giriş kesitinin üst çeperinin hizasıdır. Suyun o
 *   çizgiden yüksekliği gösterge basıncıyla doğru orantılıdır.
 * - Ölçek sabittir: grafiğin tepesi, sayfada ulaşılabilen en büyük durma basıncının biraz
 *   üstüdür. Boğaz daralırken durma düzeyi yerinde kalır, giriş hızı artınca yükselir.
 * - Basınç sıfırın altındaysa açık tüp onu okuyamaz: statik tüp boştur, durma tüpünün
 *   turuncusu sıfır çizgisinde kesik biter.
 *
 * Bu dosyadaki hesaplar saftır; tuvalsiz birim testlerinde sınanır (`venturi-probes.test.ts`).
 */

/** Ölçeğin, en büyük durma basıncının üstünde bırakılan payı (kesir). Dar ekranda çizginin adı iki satır olur ve bu paya sığar. */
export const PROBE_HEADROOM = 0.12;
/** Statik tüp boşken dibindeki taralı vakum işaretinin boyu [px]. */
export const VACUUM_MARK = 10;
/** Kesik ucun dişlerinin yüksekliği [px]. */
const CUT_DEPTH = 3;

/** Sayfanın giriş hızı aralığının üst ucu: simülasyon tanımından okunur, elle yazılmaz. */
const V1_MAX = venturiSim.range('v1', {}).max;

/**
 * Sayfada ulaşılabilen en büyük durma basıncı [Pa]: p₁ + ½ρv₁,max². Ölçeme tüpleri olan sayfada
 * p₁ ve akışkan sabittir (içerik doğrulayıcısı denetler); öğrencinin değiştirebildiği A₂ ve v₁
 * bu değeri etkilemez.
 */
export function stagnationCeiling(input: VenturiInput): number {
  return input.p1Gauge + 0.5 * input.fluid.density * V1_MAX ** 2;
}

/** Tüplerin düşey ölçeği. */
export interface ProbeScale {
  /** Gösterge basıncının sıfırı: giriş kesitinin üst çeperi [px] */
  zeroY: number;
  /** Grafiğin üst kenarı [px] */
  topY: number;
  /** Üst kenardaki gösterge basıncı [Pa] */
  full: number;
}

export function probeScale(layout: Layout, input: VenturiInput): ProbeScale {
  return {
    zeroY: layout.centerY - radiusAt(layout, PROFILE.station1, input),
    topY: layout.topY,
    full: Math.max(1, stagnationCeiling(input)) * (1 + PROBE_HEADROOM),
  };
}

/** Basıncın düzeyi [px]; sınırlanmaz (eksi basınç sıfır çizgisinin altına düşer). */
export function probeY(scale: ProbeScale, pa: number): number {
  return scale.zeroY - (pa / scale.full) * (scale.zeroY - scale.topY);
}

export interface Span {
  top: number;
  bottom: number;
}

/** Bir kesitteki iki tüpün yeri ve içindeki su. */
export interface ProbePair {
  /** Çiftin kapladığı kutu: tüplerin ağzından durma tüpünün eksendeki koluna */
  box: Box;
  /** Statik tüpün ve durma tüpünün düşey ekseni [px] */
  staticX: number;
  pitotX: number;
  /** Tüplerin iç genişliği [px] */
  bore: number;
  /** Çeperdeki delik: statik tüpün alt ucu [px] */
  tapY: number;
  /** Akışa bakan ucun yüksekliği (boru ekseni) ve kolun kalınlığı [px] */
  axisY: number;
  leg: number;
  /** Akışa bakan ucun sol kenarı [px] */
  mouthX: number;
  /** Statik tüpteki su; basınç sıfırın altındaysa `null` (tüp boş) */
  water: Span | null;
  /** Boş statik tüpün dibindeki taralı işaret */
  vacuum: Span | null;
  /** Durma tüpünde statik basınca kadar olan (mavi) kısım; basınç sıfırın altındaysa `null` */
  pitotStatic: Span | null;
  /** Durma tüpünün turuncu kısmı (½ρv²) */
  pitotDynamic: Span;
  /** Turuncu sıfır çizgisinde kesik mi biter (devamı atmosferin altında, gösterilemez) */
  cut: boolean;
}

/** Tüplerin iç genişliği [px]: sütunların yerindeki `barWidth` genişliğindeki kutudan. */
function boreOf(barWidth: number): { gap: number; tube: number; bore: number } {
  const gap = Math.max(4, barWidth * 0.18);
  const tube = (barWidth - gap) / 2;
  return { gap, tube, bore: Math.max(4, Math.min(10, tube - 4)) };
}

/**
 * Durma tüpünün eksendeki kolunun kalınlığı [px]. Kol borunun içine sığmalı: kalınlığı yerel
 * yarıçapın yarısını geçmez. Tutamaç ve hız okları bu koldan uzak durur (`handlePosition`, `arrowLaneY`).
 */
export function probeLeg(layout: Layout, input: VenturiInput, station: number): number {
  return Math.max(3, Math.min(boreOf(layout.barWidth).bore, radiusAt(layout, station, input) * 0.5));
}

/**
 * Kolun cam duvarının eksenden uzaklığı [px]: kolun yarı kalınlığı, duvarla dolgu arasındaki
 * 1 px ve 1,5 px'lik çizginin yarısı.
 */
export function legReach(layout: Layout, input: VenturiInput, station: number): number {
  return probeLeg(layout, input, station) / 2 + 1 + 0.75;
}

/**
 * Durağan çizimde hız okunun yüksekliği [px]. Okun yeri borunun ekseniydi; orada durma tüpünün
 * kolu onu örterdi. Ok, kolun üst duvarı ile borunun üst çeperinin ortasından geçer.
 */
export function arrowLaneY(layout: Layout, input: VenturiInput, station: number): number {
  const radius = radiusAt(layout, station, input);
  return layout.centerY - (radius + legReach(layout, input, station)) / 2;
}

/**
 * Bir kesitteki tüp çifti. `p` statik, `total` durma basıncıdır [Pa, gösterge]; çift,
 * sütunların yerindeki `barWidth` genişliğindeki kutuya yerleşir.
 */
export function probePair(
  layout: Layout,
  input: VenturiInput,
  scale: ProbeScale,
  station: number,
  p: number,
  total: number,
): ProbePair {
  const { barWidth, topY, centerY } = layout;
  const left = xToPx(layout, station) - barWidth / 2;
  const { tube, bore } = boreOf(barWidth);
  const radius = radiusAt(layout, station, input);
  const leg = probeLeg(layout, input, station);
  const staticX = left + tube / 2;
  const pitotX = left + barWidth - tube / 2;
  const mouthX = pitotX - Math.min(barWidth * 0.9, (layout.pipeRight - layout.pipeLeft) * 0.05);
  const tapY = centerY - radius;
  const level = (pa: number) => Math.min(scale.zeroY, Math.max(topY, probeY(scale, pa)));
  const empty = p < 0;
  const yTotal = level(total);
  return {
    box: { left: Math.min(left, mouthX), right: left + barWidth, top: topY, bottom: centerY + leg / 2 + 1 },
    staticX,
    pitotX,
    bore,
    tapY,
    axisY: centerY,
    leg,
    mouthX,
    water: empty ? null : { top: Math.max(topY, probeY(scale, p)), bottom: tapY },
    vacuum: empty ? { top: scale.zeroY - VACUUM_MARK, bottom: scale.zeroY } : null,
    pitotStatic: empty ? null : { top: Math.max(topY, probeY(scale, p)), bottom: centerY + leg / 2 },
    pitotDynamic: { top: yTotal, bottom: empty ? scale.zeroY : Math.max(yTotal, Math.max(topY, probeY(scale, p))) },
    cut: empty,
  };
}

/**
 * Kesik ucun çizgisi: `left`ten `right`a, `y` çevresinde inip çıkan dişler. Turuncunun
 * devamının çizilmediğini söyler; düz bir alt kenar "turuncu burada biter" diye okunurdu.
 */
export function cutEdge(left: number, right: number, y: number): Array<[number, number]> {
  const teeth = Math.max(2, Math.round((right - left) / 4));
  const points: Array<[number, number]> = [];
  for (let i = 0; i <= teeth * 2; i++) {
    points.push([left + ((right - left) * i) / (teeth * 2), y + (i % 2 === 0 ? 0 : -CUT_DEPTH)]);
  }
  return points;
}

const pressure = (pa: number) => joinValue(formatPressure(pa));

/**
 * Tuvalin ekran okuyucu metni: tüpler ve boğazdaki iki okuma. Değerler modelin sayısıdır;
 * statik tüp boşken sayı yerine atmosferin ne kadar altında olduğu söylenir.
 */
export function probesLabel(result: VenturiResult): string {
  const throat = result.cavitating
    ? `Boğazda kavitasyon var: sol tüp boş, model geçerli değil; sağ tüp ${pressure(result.total2)} gösteriyor.`
    : result.unphysical
      ? `Boğazda mutlak basınç sıfırın altında: sol tüp boş, model geçerli değil; sağ tüp ${pressure(result.total2)} gösteriyor.`
      : result.p2Gauge < 0
        ? `Boğazda sol tüp boş: statik basınç atmosferin ${pressure(-result.p2Gauge)} altında; sağ tüp ${pressure(result.total2)} gösteriyor.`
        : `Boğazda sol tüp ${pressure(result.p2Gauge)}, sağ tüp ${pressure(result.total2)} gösteriyor; aradaki fark ${pressure(result.dyn2)}.`;
  return (
    'Venturi borusu ve her kesitte iki üstü açık tüp: soldaki çepere açılan küçük delikten statik basıncı, ' +
    `sağdaki akışa bakan ucuyla durma basıncını gösterir. ${throat} Güncel değerler tabloda.`
  );
}
