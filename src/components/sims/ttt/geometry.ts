import { EUTECTOID_T } from '@/lib/physics/ironcarbon';
import { MARTENSITE_START, NOSE_T, martensiteAt, startTime, transformedAt, type Treatment } from '@/lib/physics/ttt';
import type { Pixel, Rect } from '../ironcarbon/geometry';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: logaritmik süre ve sıcaklık eksenli TTT diyagramı, parçanın yolu ve şematik mikroyapı.
 * Eksenler sabittir. Yolun yalnızca dönüşümün olabildiği parçaları (banyoda bekleme ve M_s'nin altı) kalın banttır;
 * bandın enindeki şeritler paylardır.
 */
export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Sol kenar 0,06 s, sağ kenar 10⁴ s; alt kenar 0 °C, üst kenar 760 °C */
  plot: Rect;
  /** Mikroyapı: `cols` tane yan yana, `rows` sıra; kutu tanelerin tam bir döşemesidir */
  micro: Rect & { cols: number; rows: number; radius: number };
}

const T_TOP = 760;
const TIME_MIN = 10 ** -1.2;
const TIME_MAX = 1e4;
/** Banyoya ani iniş burada çizilir: logaritmik eksende sıfırıncı saniye yoktur [s] */
export const DROP_TIME = 0.1;
/** Yolun bandının eni [px]; bir şeridin eni, payı kadarıdır */
export const BAND = 10;
const ROOT3 = Math.sqrt(3);

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = width < 600 ? 12 : 13;
  const split = compact ? width : Math.round(width * 0.6);
  // En ve boyun oranı h/w = (√3/2)·sıra/sütun iken dikdörtgen, altıgen döşemenin tam bir tekrarıdır.
  const w = compact ? width - 8 : width - split - 22;
  const cols = compact ? Math.round(w / 51) : 4;
  const rows = compact ? 2 : 4;
  const h = (ROOT3 / 2) * (rows / cols) * w;
  const micro = {
    x: compact ? 4 : split + 14,
    y: compact ? height - h - 38 : Math.round((height - h - 58) / 2) + 14,
    w, h, cols, rows, radius: w / cols / ROOT3,
  };
  const x = compact ? 40 : 46;
  const y = 26;
  const bottom = compact ? micro.y - 58 : height - 42;
  return { width, height, compact, font, plot: { x, y, w: split - 10 - x, h: bottom - y }, micro };
}

export const timeX = (l: Layout, time: number): number => l.plot.x + (Math.log(time / TIME_MIN) / Math.log(TIME_MAX / TIME_MIN)) * l.plot.w;
export const tempY = (l: Layout, t: number): number => l.plot.y + (1 - t / T_TOP) * l.plot.h;

/** Burundan `far` sıcaklığına giderken başlama süresinin `time`ı aştığı yer (ikiye bölerek); aşmıyorsa `far` */
function reach(time: number, far: number): number {
  if (startTime(far) <= time) return far;
  let [inside, outside] = [NOSE_T, far];
  for (let i = 0; i < 40; i++) {
    const middle = (inside + outside) / 2;
    if (startTime(middle) <= time) inside = middle;
    else outside = middle;
  }
  return inside;
}

const SAMPLES = 60;
/** Başlama eğrisinin, süresi `ratio` katına çıkarılmış hâli (1: başlama, 7,7: bitiş), sıcaktan soğuğa; sağ kenarda kesilir. */
export function curveOf(l: Layout, ratio: number): Pixel[] {
  const [top, foot] = [reach(TIME_MAX / ratio, EUTECTOID_T), reach(TIME_MAX / ratio, MARTENSITE_START)];
  // Üst uçta eğri yatıktır: noktalar oraya doğru sıklaşır.
  const hot = Array.from({ length: SAMPLES }, (_, i) => top - (top - NOSE_T) * (i / SAMPLES) ** 2);
  const cold = Array.from({ length: SAMPLES + 1 }, (_, i) => NOSE_T - ((NOSE_T - foot) * i) / SAMPLES);
  return [...hot, ...cold].map((t) => [timeX(l, startTime(t) * ratio), tempY(l, t)]);
}
/** Eğrinin sağı, M_s çizgisine dek: "yüz" */
export const rightOf = (l: Layout, curve: readonly Pixel[]): Pixel[] => [...curve, [l.plot.x + l.plot.w, curve.at(-1)![1]], [l.plot.x + l.plot.w, curve[0]![1]]];

/** Bandın bir kesiti: ortası, sol yanı gösteren doğrultu ve o andaki paylar */
interface Station {
  at: Pixel;
  normal: Pixel;
  transformed: number;
  martensite: number;
}
interface Path {
  /** Ani inişler: süre işlemez, dönüşüm olmaz */
  drops: Array<readonly [from: Pixel, to: Pixel]>;
  bands: Station[][];
  /** Parçanın şimdiki yeri */
  end: Pixel;
}

const [DOWN, RIGHT, CORNER]: Pixel[] = [[1, 0], [0, -1], [1, -1]];
const HALF = BAND / 2;
const STEPS = 60;
const between = (from: number, to: number, i: number): number => from + ((to - from) * i) / STEPS;

export function pathOf(l: Layout, { temp, time, final }: Treatment): Path {
  const [x0, x1] = [timeX(l, DROP_TIME), timeX(l, time)];
  const [bath, limit] = [tempY(l, temp), tempY(l, MARTENSITE_START)];
  const cold = temp < MARTENSITE_START;
  /** Dik parça köşeyi dönecek kadar uzun mu? Değilse bant yalnızca yatay çizilir. */
  const long = (from: number, to: number): boolean => tempY(l, to) - tempY(l, from) > HALF + 1;
  /** M_s'nin altında iniş: soğudukça kalan östenit martenzite döner. */
  const sink = (x: number, from: number, to: number, transformed: number): Station[] =>
    Array.from({ length: STEPS + 1 }, (_, i) => between(from, to, i)).map((t) => ({ at: [x, tempY(l, t)], normal: DOWN!, transformed, martensite: (1 - transformed) * martensiteAt(t) }));
  /** Yalnızca soğuk banyoda köşe vardır: orada perlit de beynit de oluşmaz. */
  const corner = (x: number): Station => ({ at: [x, bath], normal: CORNER!, transformed: 0, martensite: martensiteAt(temp) });
  const clear = ({ at: [, y] }: Station): boolean => Math.abs(y - bath) > HALF;

  const entry = cold && long(MARTENSITE_START, temp);
  const exit = cold && final < temp && long(temp, final);
  const from = entry ? x0 + HALF : x0 - HALF;
  const to = exit ? x1 - HALF : x1;
  const hold = Array.from({ length: STEPS + 1 }, (_, i): Station => {
    const x = between(from, to, i);
    const transformed = transformedAt(temp, TIME_MIN * (TIME_MAX / TIME_MIN) ** ((x - l.plot.x) / l.plot.w));
    return { at: [x, bath], normal: RIGHT!, transformed, martensite: (1 - transformed) * martensiteAt(temp) };
  });
  const first: Station[] = [
    ...(entry ? [...sink(x0, MARTENSITE_START, temp, 0).filter(clear), corner(x0)] : []),
    ...hold,
    ...(exit ? [corner(x1), ...sink(x1, temp, final, 0).filter(clear)] : []),
  ];
  const drops: Path['drops'] = [[[x0, l.plot.y], [x0, entry ? limit : bath - HALF]]];
  const bands = [first];
  if (!cold && final < MARTENSITE_START) {
    // Bant, suya inişi ortalayacak kadar uzar; paylar bekleme sonundakidir.
    first.push({ ...hold.at(-1)!, at: [x1 + HALF, bath] });
    if (limit - bath > HALF + 2) drops.push([[x1, bath + HALF], [x1, limit]]);
    bands.push(sink(x1, MARTENSITE_START, final, transformedAt(temp, time)));
  }
  return { drops, bands, end: [x1, tempY(l, final)] };
}

/** Bandın, yolun sağ yanından (yatayda altından) başlayıp eninin `to` payına dek uzanan şeridi; 1 bütün banttır. */
export function laneOf(band: readonly Station[], to: (station: Station) => number): Pixel[] {
  const point = (s: Station, share: number): Pixel => {
    const offset = BAND * (share - 0.5);
    return [s.at[0] + s.normal[0] * offset, s.at[1] + s.normal[1] * offset];
  };
  return [...band.map((s) => point(s, 0)), ...band.map((s) => point(s, to(s))).reverse()];
}

/** Mikroyapı kutusunu örten tanelerin merkezleri; kenarda kalanlar kutuyla kırpılır. */
export function grainCentres({ micro }: Layout): Pixel[] {
  const pitch = micro.radius * ROOT3;
  return Array.from({ length: (micro.rows + 1) * (micro.cols + 1) }, (_, i) => {
    const row = Math.floor(i / (micro.cols + 1));
    return [micro.x + ((i % (micro.cols + 1)) + (row % 2) / 2) * pitch, micro.y + row * 1.5 * micro.radius];
  });
}

/** Dışbükey çokgenlerin kesişimi; ikisinin köşeleri de aynı yönde (tuvalde saat yönünde) sıralıdır. */
function clipTo(polygon: readonly Pixel[], clip: readonly Pixel[]): Pixel[] {
  let points = [...polygon];
  clip.forEach(([x1, y1], i) => {
    const [x2, y2] = clip[(i + 1) % clip.length]!;
    const side = ([x, y]: Pixel): number => (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1);
    points = points.flatMap((point, j) => {
      const next = points[(j + 1) % points.length]!;
      const [a, b] = [side(point), side(next)];
      const cut: Pixel[] = a >= 0 === b >= 0 ? [] : [[point[0] + (a / (a - b)) * (next[0] - point[0]), point[1] + (a / (a - b)) * (next[1] - point[1])]];
      return a >= 0 ? [point, ...cut] : cut;
    });
  });
  return points;
}

/**
 * Martenzit iğneleri: `angle` doğrultusunda, bir ucu kalın bir ucu ince, sırayla ters duran kamalar. Komşu ikisinin
 * toplam eni her yerde aynı kalır; iğnelerin alanı bu yüzden çekirdeğin `share` katıdır, araları artık östenittir.
 */
export function needlesIn(core: readonly Pixel[], [cx, cy]: Pixel, angle: number, share: number): Pixel[][] {
  const radius = Math.hypot(core[0]![0] - cx, core[0]![1] - cy);
  const pitch = radius / 3;
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
  const at = (u: number, v: number): Pixel => [cx + u * ux - v * uy, cy + u * uy + v * ux];
  return [-3, -2, -1, 0, 1, 2]
    .map((k) => {
      const middle = (k + 0.5) * pitch;
      const lean = k % 2 === 0 ? 0.85 : -0.85;
      const [thin, thick] = [((1 - lean) * share * pitch) / 2, ((1 + lean) * share * pitch) / 2];
      return clipTo([at(-radius, middle - thin), at(radius, middle - thick), at(radius, middle + thick), at(-radius, middle + thin)], core);
    })
    .filter((points) => points.length > 2);
}
