import { amplitudePeak } from '@/lib/physics/resonance';
import { elasticCurve } from '@/lib/physics/whirl';
import { DAMPING, NEAR, WHIRL_RANGES } from '@/lib/sim/whirl.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi. Bütün ölçekler sabittir. Yandan bakışta mil, yatak aralığı ve disk gerçek orantısındadır;
 * eğilme ile kaçıklık iki bakışta da aynı `unit` ile büyütülür. Uçtan bakışta diskin boyu yalnızca temsilidir.
 */
export type Point = readonly [x: number, y: number];

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  font: number;
  /** Bir kaçıklığın çizimdeki boyu [px] */
  unit: number;
  /** Yandan bakış: milin ortası ve dönme ekseninin yüksekliği, gerçek uzunlukların ölçeği [px/m], alanın iki kenarı */
  side: { x: number; y: number; scale: number; left: number; right: number };
  /** Uçtan bakış: dönme ekseni, diskin yarıçapı ve en geniş kavisin sığdığı yarıçap */
  end: { x: number; y: number; disc: number; reach: number; left: number; right: number };
  /** Hız şeridi: 0'dan en yüksek devre */
  strip: { x: number; y: number; w: number; h: number };
  /** Yazı satırlarının orta yüksekliği; uçtan bakışın iki değeri telefonda aynı satırda, geniş ekranda alt altadır */
  rows: { titles: number; speed: number; critical: number; endTitles: number; bend: number; lead: number };
}

/** En büyük eğilme [kaçıklık]: tepe, Rezonans sayfasındaki genlik oranınınkiyle aynı yüksekliktedir */
const MAX_BEND = amplitudePeak(DAMPING)!.ratio;
/** Uçtan bakışta diskin yarıçapı [kaçıklık]: G ile ağır yanın işareti birbirine binmesin */
const END_DISC = 2.4;
/** Disk, yandan bakışta gerçek ölçüsüyle [m]: 200 mm çapında, 120 mm eninde çelik, 30 kg */
export const DISC = { radius: 0.1, width: 0.12 } as const;
/** Diskin dışındaki açı yayının payı [px] */
export const ARC_GAP = 6;

const BAR = 8;
const MARGIN = 16;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const row = font + 8;
  const strip = 2 * row + BAR + 10;
  const sideWidth = compact ? width : Math.round(width * 0.57);
  const [left, right] = [MARGIN, sideWidth - MARGIN];
  const scale = (right - left) / WHIRL_RANGES.span.max;
  const half = scale * DISC.radius + 3;
  const round = 2 * ARC_GAP;
  if (compact) {
    const free = height - 3 * row - strip - 6;
    const unit = Math.min((free - 2 * half - 2 * round) / (2 * (2 * MAX_BEND + END_DISC)), (width / 2 - round) / (MAX_BEND + END_DISC));
    const sideHalf = MAX_BEND * unit + half;
    const reach = (MAX_BEND + END_DISC) * unit + round;
    const bar = 2 + row + 2 * sideHalf + row + 2;
    const endTop = bar + BAR + row + 8 + row;
    return {
      width, height, compact, font, unit,
      side: { x: width / 2, y: 2 + row + sideHalf, scale, left, right },
      end: { x: width / 2, y: endTop + reach, disc: END_DISC * unit, reach, left: 8, right: width - 8 },
      strip: { x: left, y: bar, w: right - left, h: BAR },
      rows: { titles: 2 + row / 2, speed: bar - row / 2 - 2, critical: bar + BAR + row / 2 + 5, endTitles: endTop - row / 2, bend: height - row / 2 - 1, lead: height - row / 2 - 1 },
    };
  }
  const area = height - row - strip - 10;
  const endWidth = width - sideWidth;
  const unit = Math.min((area / 2 - half) / MAX_BEND, (Math.min(area, endWidth) / 2 - round) / (MAX_BEND + END_DISC));
  const y = row + 4 + area / 2;
  const bar = height - row - BAR - 7;
  const [speed, critical] = [bar - row / 2 - 2, bar + BAR + row / 2 + 4];
  return {
    width, height, compact, font, unit,
    side: { x: sideWidth / 2, y, scale, left, right },
    end: { x: sideWidth + endWidth / 2, y, disc: END_DISC * unit, reach: (MAX_BEND + END_DISC) * unit + round, left: sideWidth + 8, right: width - 12 },
    strip: { x: left, y: bar, w: right - left, h: BAR },
    rows: { titles: row / 2 + 4, speed, critical, endTitles: row / 2 + 4, bend: speed, lead: critical },
  };
}

/** Kavis `angle` yönündeyken bir an: kaçıklık biriminde, eksenden ölçülen yerler (y yukarı) ve ağır yanın yönü */
export interface Pose {
  /** Milin merkezi */
  shaft: Point;
  /** Kütle merkezi G */
  centroid: Point;
  bow: number;
  /** Ağır yanın yönü: kavisin `lead` kadar önünde, dönüş yönünde */
  heavy: number;
}

export function poseOf(bend: number, lead: number, angle: number): Pose {
  const heavy = angle + (Number.isNaN(lead) ? 0 : lead);
  const shaft: Point = [bend * Math.cos(angle), bend * Math.sin(angle)];
  return { shaft, centroid: [shaft[0] + Math.cos(heavy), shaft[1] + Math.sin(heavy)], bow: angle, heavy };
}

/** Uçtan bakışta, kaçıklık biriminde bir yer */
export const onEnd = (l: Layout, [x, y]: Point): Point => [l.end.x + x * l.unit, l.end.y - y * l.unit];

/** Yandan bakışta iki yatağın yeri */
export const bearingsOf = (l: Layout, span: number): readonly [number, number] => [l.side.x - (span * l.side.scale) / 2, l.side.x + (span * l.side.scale) / 2];

const STEPS = 48;
/** Yandan bakışta milin orta çizgisi; `lift` ortasının eksenden yüksekliği [kaçıklık] */
export function shaftLine(l: Layout, span: number, lift: number): Point[] {
  const [from, to] = bearingsOf(l, span);
  return Array.from({ length: STEPS + 1 }, (_, i) => {
    const xi = i / STEPS;
    return [from + xi * (to - from), l.side.y - lift * l.unit * elasticCurve(xi)];
  });
}

/** Yandan bakışta ağır yanın diskteki yeri: bakan kişi uçtan bakışın solundadır; `front` ise işaret bakana dönüktür */
export function markOnRim(l: Layout, pose: Pose): { at: Point; front: boolean } {
  const rim = DISC.radius * l.side.scale - 5;
  return { at: [l.side.x, l.side.y - pose.shaft[1] * l.unit - rim * Math.sin(pose.heavy)], front: Math.cos(pose.heavy) < 1e-9 };
}

/** Uçtan bakışta ağır yanın işareti, diskin kenarının içinde */
export function markOnFace(l: Layout, pose: Pose): Point {
  const [x, y] = onEnd(l, pose.shaft);
  const r = l.end.disc - 6;
  return [x + r * Math.cos(pose.heavy), y - r * Math.sin(pose.heavy)];
}

/** Şeritte bir devrin yeri; şeridin dışı kenarda kalır */
export const speedX = ({ strip }: Layout, speed: number): number => strip.x + (Math.min(speed, WHIRL_RANGES.speed.max) / WHIRL_RANGES.speed.max) * strip.w;

/** Kritik hıza çok yakın sayılan devirlerin şeritteki yeri */
export const nearBand = (l: Layout, critical: number): readonly [number, number] => [speedX(l, NEAR.from * critical), speedX(l, NEAR.to * critical)];
