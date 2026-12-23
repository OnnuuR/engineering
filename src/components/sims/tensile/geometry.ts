import { NECK_FRACTURE, NECK_SHARE, diameterRatio, neckedAt, pullTo, type Curve } from '@/lib/physics/tensile';
import type { View } from '@/lib/sim/tensile.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: üstte gerilme-şekil değiştirme eğrisi, altında çubuk. Düşey eksen iki bakışta da aynıdır,
 * yatay eksenin iki sabit ölçeği vardır. Akma yakınında alttaki, çubuğun yalnızca sağ ucudur ve eksenle aynı ölçekte
 * uzar: ucu her zaman noktanın tam altındadır. Bütün eğride çubuğun tamamı görünür, uzaması büyütülmez.
 */
export type Pixel = readonly [x: number, y: number];
/** Eğri düzleminde bir nokta: birim uzama [%], gerilme [MPa] */
export type State = readonly [strain: number, stress: number];

export const X_AXIS: Readonly<Record<View, { max: number; ticks: readonly number[] }>> = {
  near: { max: 2, ticks: [0, 0.5, 1, 1.5, 2] },
  whole: { max: 28, ticks: [0, 5, 10, 15, 20, 25] },
};
export const Y_AXIS = { max: 750, ticks: [0, 200, 400, 600] } as const;

/** Eksenin altındaki şerit [px]: sayılar, çubuk (yakında ucu, bütün eğride ilk çapı) ve çubuğun yazısı */
export const TICK_ROW = 24;
export const BAR: Readonly<Record<View, number>> = { near: 34, whole: 46 };
const BELOW = TICK_ROW + BAR.whole + 25;
/** Kopan çubuğun iki parçası arasındaki boşluk ve uçlarındaki çeneler [px] */
export const BREAK_GAP = 10;
export const GRIP = 20;

export interface Layout {
  width: number;
  height: number;
  view: View;
  font: number;
  plot: { x: number; y: number; w: number; h: number; bottom: number };
  /** Çubuk şeridinin üst ve alt kenarı */
  bar: { top: number; bottom: number };
  /** Bütün eğride çubuğun ince bölümü: sol ucu ve ilk uzunluğu */
  gauge: { x: number; length: number };
}

export function computeLayout(width: number, height: number, view: View): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const x = compact ? 46 : 56;
  const bottom = height - BELOW;
  const top = bottom + TICK_ROW;
  const length = Math.min(360, (width - x - GRIP - BREAK_GAP - 6) / 1.265);
  return {
    width,
    height,
    view,
    font: compact ? 12 : 13,
    plot: { x, y: 36, w: width - x - (compact ? 12 : 20), h: bottom - 36, bottom },
    bar: { top, bottom: top + BAR[view] },
    gauge: { x, length },
  };
}

export const strainX = (l: Layout, percent: number): number => l.plot.x + (l.plot.w * percent) / X_AXIS[l.view].max;
const strainAt = (l: Layout, x: number): number => ((x - l.plot.x) * X_AXIS[l.view].max) / l.plot.w;
export const stressY = (l: Layout, stress: number): number => l.plot.bottom - (l.plot.h * stress) / Y_AXIS.max;
export const place = (l: Layout, [strain, stress]: State): Pixel => [strainX(l, strain), stressY(l, stress)];

/** Eğrideki gerilme [MPa]; kopmadan sonrası için kopma noktasınınki */
const stressOn = (c: Curve, percent: number): number =>
  pullTo(c, Math.min(Math.max(0, percent) / 100, c.fracture.strain))!.stress;

/** Eğrinin `from` ile `to` [%] arasındaki parçası; akma köşesi ve tepe kendi noktalarıdır. */
export function curveBetween(c: Curve, from: number, to: number, samples = 40): State[] {
  const [corner, peak, last] = [100 * c.yield.strain, 100 * c.peak.strain, Math.min(to, 100 * c.fracture.strain)];
  if (from >= last) return [];
  const steps = Array.from({ length: samples + 1 }, (_, i) => i / samples);
  const at = (percent: number): State => [percent, stressOn(c, percent)];
  const points: State[] = from < corner ? [at(from)] : [];
  if (last <= corner) return [...points, at(last)];
  if (from < peak) {
    const [a, b] = [Math.max(from, corner), Math.min(last, peak)];
    // Eğri akmanın hemen ardında en çok bükülür: noktalar orada sıktır.
    points.push(...steps.map((t) => at(a + (b - a) * t * t)));
  }
  if (last <= peak) return points;
  // Tepeden sonra adım boyundaki gerçek uzamadır: her noktada ters işlev aranmaz.
  const [a, b] = [from, last].map((percent) => Math.min(NECK_FRACTURE, pullTo(c, Math.max(percent, peak) / 100)?.neck ?? NECK_FRACTURE)) as [number, number];
  return [...points, ...steps.map((t): State => {
    const { strain, stress } = neckedAt(c, a + (b - a) * t);
    return [100 * strain, stress];
  })];
}

/** `left` ile `right` [px] arasında eğrinin en yüksek ve en alçak noktasının y'si */
export function curveSpan(l: Layout, c: Curve, left: number, right: number): { top: number; bottom: number } {
  const clamp = (x: number) => Math.min(X_AXIS[l.view].max, Math.max(0, strainAt(l, x)));
  const [a, b, peak] = [clamp(left), clamp(right), 100 * c.peak.strain];
  const ends = [stressOn(c, a), stressOn(c, b)];
  return { top: stressY(l, stressOn(c, Math.min(Math.max(peak, a), b))), bottom: stressY(l, Math.min(...ends)) };
}

/** Çubuğun biçimi: boynun dışındaki birim uzama, en ince kesitteki gerçek uzama, yükün şu anki uzaması [oran] */
export interface Shape {
  body: number;
  neck: number;
  strain: number;
}

/** Çubuğun üst yarısı: her kesitin konumu [px, sol uçtan] ve yarıçapı [px] */
export function profile(l: Layout, { body, neck, strain }: Shape): Pixel[] {
  const outer = (BAR.whole / 2) * diameterRatio(Math.log1p(body));
  const waist = (BAR.whole / 2) * diameterRatio(neck);
  const side = ((1 - NECK_SHARE) / 2) * (1 + body);
  const middle = NECK_SHARE * Math.exp(neck);
  // Yük bırakılınca bütün çubuk elastik payı kadar kısalır.
  const scale = (l.gauge.length * (1 + strain)) / (2 * side + middle);
  const n = 24;
  const bend = Array.from({ length: n + 1 }, (_, i): Pixel => {
    const u = i / n;
    return [scale * (side + middle * u), outer - ((outer - waist) * (1 - Math.cos(2 * Math.PI * u))) / 2];
  });
  return [[0, outer], ...bend, [scale * (2 * side + middle), outer]];
}
