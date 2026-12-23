import { responseAt } from '@/lib/physics/tmd';
import { TMD_RANGES, towerOf, type TmdParams } from '@/lib/sim/tmd.sim';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sahnenin saf yerleşimi: yandan görünen ince kule, tepesinde raylı blok; altta (geniş ekranda sağda) kulenin genlik
 * eğrisi. Kulenin tepesi, blok ve üç aralık AYNI ve sabit ölçektedir (`unit`): ayar ya da frekans değişince ölçek
 * oynamaz. Ölçeği rayın ucu belirler: kule yana açılmış, blok rayın sonundayken de sahne tuvale sığar. Yatayda sağ
 * artıdır. Salınımlar kulenin boyuna göre çok abartılıdır.
 */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Layout {
  width: number;
  height: number;
  compact: boolean;
  /** Yazı boyu [px] */
  font: number;
  /** Kulenin denge konumundaki ekseni [px] */
  cx: number;
  /** Genlik oranının bir birimi [px] */
  unit: number;
  block: { top: number; h: number; half: number };
  /** Rayın yüksekliği ve tepenin ortasından bir ucuna uzaklığı; uçlarda yay ve sönümleyicinin dikmeleri vardır. */
  rail: { y: number; half: number };
  /** Kulenin tepe katı: aralıklar onun ortasından ölçülür */
  cap: { top: number; h: number; half: number };
  ground: number;
  /** Rüzgâr kuvvetinin genliğine düşen ok boyu ve iki okun yüksekliği [px] */
  force: { full: number; wind: number; pull: number };
  plot: Rect;
}

/** Izgaranın sınırları (F₀/k₁ katı); `tests/unit/tmd-view.test.ts` bunları modelden yeniden bulur. */
export const MAX_TOWER = 25.3;
const MAX_FREE_TOWER = 19.3;
const MAX_STROKE = 44.5;
/** Okun ucunun eksenden en çok uzaklaştığı yer [birim]: kulenin o yükseklikteki kayması ile okun boyu birlikte */
export const ARROW_REACH = 31;
/** Rüzgâr kuvvetinin ok boyu [birim] */
const FORCE_UNITS = 20;
/** Genlik ekseninin üst ucu */
export const RATIO_AXIS = 27;

export function computeLayout(width: number, height: number): Layout {
  const compact = width < COMPACT_STAGE_BELOW;
  const font = compact ? 12 : 13;
  const scene = compact ? width : Math.round(width * 0.47);
  const cx = scene / 2;
  const half = compact ? 13 : 15;
  const unit = Math.min(3, (cx - 4 - half - 3) / (MAX_FREE_TOWER + MAX_STROKE));
  const [blockTop, blockH, capH, rows] = compact ? [24, 24, 18, 18] : [30, 28, 22, 22];
  const railY = blockTop + blockH + 2;
  const capTop = railY + 2;
  const wind = capTop + capH + (compact ? 30 : 38);
  const ground = compact ? 206 : height - 20;
  const plotTop = compact ? ground + 42 : 36;
  const plotX = (compact ? 0 : scene) + (compact ? 34 : 46);
  return {
    width,
    height,
    compact,
    font,
    cx,
    unit,
    block: { top: blockTop, h: blockH, half },
    rail: { y: railY, half: MAX_STROKE * unit + half + 3 },
    cap: { top: capTop, h: capH, half: compact ? 8 : 10 },
    ground,
    force: { full: FORCE_UNITS * unit, wind, pull: wind + rows },
    plot: { x: plotX, y: plotTop, w: width - plotX - 14, h: height - 2 * font - 14 - plotTop },
  };
}

/** Kulenin ekseninin, `y` yüksekliğindeki kayması: tepedekinin katı (zeminde 0, tepe katında 1; konsol eğilmesi) */
export function leanAt(l: Layout, y: number): number {
  const eta = Math.min(1, Math.max(0, (l.ground - y) / (l.ground - l.cap.top - l.cap.h)));
  return (3 * eta * eta - eta ** 3) / 2;
}

export const frequencyX = ({ x, w }: Rect, r: number): number => x + ((r - TMD_RANGES.r.min) / (TMD_RANGES.r.max - TMD_RANGES.r.min)) * w;
export const ratioY = ({ y, h }: Rect, ratio: number): number => y + h * (1 - ratio / RATIO_AXIS);

export type Pixel = readonly [x: number, y: number];
const SAMPLES = 200;

/** Kulenin genlik eğrisi, verilen bağlantı ve ayarla. r = 0,80 ile 1,20 arası; kaydırıcının her adımı örneklerdedir. */
export function curveOf(l: Layout, state: Pick<TmdParams, 'link' | 'f'>): Pixel[] {
  const { min, max } = TMD_RANGES.r;
  const tower = towerOf(state);
  return Array.from({ length: SAMPLES + 1 }, (_, i) => {
    const r = min + ((max - min) * i) / SAMPLES;
    return [frequencyX(l.plot, r), ratioY(l.plot, responseAt(tower, r).tower.ratio)] as const;
  });
}

/** Ekranda kulenin doğal açısal frekansı [rad/s]: iki saniyede bir tur */
const SCREEN_NATURAL = Math.PI;
/** Rüzgârın `dt` saniye sonraki açısı [rad]; r katı hızla ARTAR. Azalsaydı kule rüzgârın, blok kulenin önünde giderdi. */
export const advance = (angle: number, r: number, dt: number): number => (angle + r * SCREEN_NATURAL * dt) % (2 * Math.PI);
/** Durağan karenin (hareket azaltılmışken) rüzgâr açısı: rüzgâr sağa doğru, en büyüğünden biraz sonra */
export const STILL_ANGLE = Math.PI / 6;

/** Bir an; hepsi sağa artıdır. Yer değiştirmeler durgun yer değiştirmenin, kuvvetler F₀'ın katıdır. */
export interface Moment {
  wind: number;
  tower: number;
  /** Blok yoksa `null` */
  block: number | null;
  pull: number;
}

/** Rüzgârın `angle` açısındaki an: F ∝ cos θ, x ∝ M·cos(θ − φ). Çekiş bloğun bulunduğu yanadır. */
export function momentAt(state: TmdParams, angle: number): Moment {
  const { tower, block, pull } = responseAt(towerOf(state), state.r);
  return {
    wind: Math.cos(angle),
    tower: tower.ratio * Math.cos(angle - tower.lag),
    block: block && block.ratio * Math.cos(angle - block.lag),
    pull: block ? pull * Math.cos(angle - block.lag) : 0,
  };
}

/** Kapı kilitliyken: rüzgâr yok, kule dik, blok rayın ortasında. */
export const AT_REST: Readonly<Moment> = { wind: 0, tower: 0, block: 0, pull: 0 };
