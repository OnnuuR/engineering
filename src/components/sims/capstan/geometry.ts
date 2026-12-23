import { wrapAngle } from '@/lib/physics/capstan';
import { RANGES, type CapstanParams } from '@/lib/sim/capstan.sim';
import type { Pt } from '../statics/geometry';
import { THINGS } from './things';

/**
 * Rıhtım, baba, sarımlar ve asılı yük: saf geometri. Ekran koordinatı: x sağa, y aşağı [px]. Baba yandan ve biraz
 * yukarıdan görülür; derinlik `TILT` ile yassılaşır. Yüke giden halat babanın ön yüzünden çıkar: ön yüzün yeri
 * bütün çaplarda aynıdır, kalın baba yanlara ve arkaya büyür.
 *
 * Halatın kalınlığı çekmenin logaritmasıyla doğrusal artar: eşit çarpan, eşit kalınlaşma. Ölçek durumla değişmez,
 * yalnızca kutuyla değişir.
 */
export const TILT = 0.3;
const COMPACT_BELOW = 520;
/** En geniş ve en uzun yük resmi (ölçek 1): sütuna sığan büyüklük ve halatın asıldığı yer bunlardan gelir. */
const WIDEST = Math.max(...THINGS.map(({ half }) => half));
const TALLEST = Math.max(...THINGS.map(({ height }) => height));

export interface Layout {
  width: number;
  height: number;
  /** Telefon düzeni; `size` tasarım kutusuna göre ölçek */
  compact: boolean;
  size: number;
  /** Babanın ekseni, rıhtımın kenarı ve asılı halat [x] */
  axis: number;
  edge: number;
  hang: number;
  /** Yüke giden halatın yüksekliği, bir turun çizimdeki boyu, 1 cm */
  base: number;
  step: number;
  cm: number;
  /** El eksene ne kadar uzak: solda ve sağda (sağda rıhtımın kenarından önce) */
  left: number;
  right: number;
  /** Halatın kalınlığı: el tarafında, ve çekme e katına çıkınca eklenen */
  thin: number;
  perLog: number;
  /** Kenardaki makaranın yarıçapı */
  wheel: number;
  /** Rıhtımın üst yüzü: arka ve ön kenarı; babanın oturduğu ön çizgi */
  quay: { back: number; front: number; foot: number };
  /** Babanın üst ağzının ön kenarı ve başlığının boyu */
  rim: number;
  cap: number;
  /** Yük resminin asıldığı yer ve büyüklüğü */
  hook: number;
  icon: number;
}

export function layoutOf(width: number, height: number): Layout {
  const compact = width < COMPACT_BELOW;
  const [sx, sy] = compact ? [width / 332, height / 332] : [width / 842, height / 400];
  const wide = Math.min(sx, 1.2);
  const size = Math.min(wide, sy);
  const pick = (small: number, large: number) => (compact ? small : large);
  const axis = width * pick(0.41, 0.37);
  const column = compact ? 86 * wide : 190 * sx;
  const edge = width - column;
  const base = pick(182, 236) * sy;
  const step = pick(33, 44) * sy;
  const thin = pick(3, 4) * size;
  const icon = Math.min(pick(1, 1.5) * size, (column / 2 - 2) / WIDEST);
  const wheel = pick(12, 18) * size;
  return {
    width,
    height,
    compact,
    size,
    axis,
    edge,
    hang: width - column / 2,
    base,
    step,
    cm: (pick(44, 92) * size) / 30,
    left: axis - pick(22, 60) * sx,
    // Telefonda elin boyu sabittir (18 px pay), geniş çizimde kutuyla ölçeklenir.
    right: Math.min(edge - axis - (compact ? 18 : 40 * size), pick(96, 210) * sx),
    thin,
    // Izgaranın en büyük durumunda (e^7,54 = 1881 kat) halat 14 ve 21 px'tir.
    perLog: (pick(11, 17) * size) / (RANGES.mu.max * wrapAngle(RANGES.turns.max)),
    wheel,
    quay: { back: base - pick(22, 44) * size, front: base + pick(32, 44) * size, foot: base + pick(15, 22) * size },
    rim: base - 3.55 * step,
    cap: pick(9, 13) * size,
    hook: height - pick(12, 14) * size - TALLEST * icon,
    icon,
  };
}

/** Çekme, elinkinin e^`log` katıyken halatın kalınlığı [px]. */
export const ropeWidth = (l: Layout, log: number): number => l.thin + l.perLog * log;

/** Halatın bir parçası. Kenarlar uçlarda birleşmez: art arda gelen iki parçanın arasında enine çizgi kalmaz. */
export interface Strand {
  /** Dolgunun dış çizgisi */
  outline: string;
  edges: string;
  /** Büklümlerin çizildiği orta çizgi ve oradaki ortalama kalınlık */
  centre: string;
  width: number;
}
export interface Scene {
  /** Babanın yarıçapı [px] */
  radius: number;
  /** Babanın önünden ve arkasından geçen sarımlar, yükten ele doğru */
  front: Strand[];
  back: Strand[];
  /** Boştaki uç: babadan ele düz halat */
  tail: Strand & { to: Pt; behind: boolean; /** El halatı hangi yana çekiyor */ side: 1 | -1 };
  /** Yüke giden halat: babanın önünden makaraya, makaranın üstünden, oradan aşağı */
  lead: Strand[];
}

const n = (value: number): string => value.toFixed(2);
const lineTo = (points: readonly Pt[]): string => points.map(({ x, y }, i) => `${i ? 'L' : 'M'}${n(x)} ${n(y)}`).join('');

type Slice = Pt & { width: number };
/** Orta çizgisi ve kalınlığı verilen şerit; kalınlık boyunca değişebilir. `path(t)`, t: 0-1. */
function strand(path: (t: number) => Slice, count: number): Strand {
  const points = Array.from({ length: count + 1 }, (_, i) => path(i / count));
  const side = (sign: 1 | -1) =>
    points.map((p, i) => {
      // Doğrultu uçlarda da iki yandan ölçülür: ardışık iki parçanın kesiti aynı çıkar, arada çentik kalmaz.
      const [a, b] = [path(i / count - 1e-3), path(i / count + 1e-3)];
      const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
      return { x: p.x - (sign * (b.y - a.y) * p.width) / (2 * length), y: p.y + (sign * (b.x - a.x) * p.width) / (2 * length) };
    });
  const [upper, lower] = [side(1), side(-1)];
  return {
    outline: `${lineTo([...upper, ...[...lower].reverse()])}Z`,
    edges: lineTo(upper) + lineTo(lower),
    centre: lineTo(points),
    width: points.reduce((sum, p) => sum + p.width, 0) / points.length,
  };
}

/** Durumun çizimi. Açılar yükten ele doğru ölçülür: 0 babanın önünde, çeyrek turda sol kenarda, yarım turda arkadadır. */
export function sceneOf(l: Layout, { turns, mu, d }: CapstanParams): Scene {
  const radius = (d / 2) * l.cm;
  const end = wrapAngle(turns);
  const widthAt = (angle: number) => ropeWidth(l, mu * (end - angle));
  const at = (angle: number) => {
    const width = widthAt(angle);
    return {
      x: l.axis - (radius + width / 2) * Math.sin(angle),
      y: l.base - (l.step * angle) / (2 * Math.PI) - TILT * radius * (1 - Math.cos(angle)),
      width,
    };
  };
  const between = (from: number, to: number) => strand((t) => at(from + (to - from) * t), Math.max(2, Math.ceil((to - from) / 0.12)));
  const straight = (a: Pt, b: Pt, width: number) => strand((t) => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, width }), 1);
  const [front, back]: [Strand[], Strand[]] = [[], []];
  // Yarım tur yarım tur: ön yüz çeyrekten çeyreğe, arka yüz onun ardından.
  for (let from = -Math.PI / 2, ahead = true; from < end - 1e-6; from += Math.PI, ahead = !ahead) {
    const [a, b] = [Math.max(0, from), Math.min(end, from + Math.PI)];
    if (b - a > 1e-6) (ahead ? front : back).push(between(a, b));
  }

  const [across, inward] = [-Math.cos(end), -Math.sin(end)];
  const from = at(end);
  const reach = (l.left + l.right) / 2 + ((l.left - l.right) / 2) * Math.cos(end);
  const to = { x: from.x + across * reach, y: from.y + TILT * inward * reach };
  const load = widthAt(0);
  const corner = { x: l.hang - l.wheel, y: l.base + l.wheel };
  const overWheel = (t: number) => ({
    x: corner.x + l.wheel * Math.sin((t * Math.PI) / 2),
    y: corner.y - l.wheel * Math.cos((t * Math.PI) / 2),
    width: load,
  });
  return {
    radius,
    front,
    back,
    tail: { ...straight(from, to, l.thin), to, behind: across > 1e-6, side: across > 0 ? 1 : -1 },
    lead: [
      straight({ x: l.axis - 0.3, y: l.base }, { x: corner.x, y: l.base }, load),
      strand(overWheel, 8),
      straight({ x: l.hang, y: corner.y }, { x: l.hang, y: l.hook + 1 }, load),
    ],
  };
}

/** Yanları ve ön alt kenarı görünen silindir: üst ve alt ağzının ön kenarının yüksekliğiyle. */
export function drum(x: number, radius: number, top: number, bottom: number): string {
  const [ry, left, right] = [TILT * radius, x - radius, x + radius];
  return `M${n(left)} ${n(bottom - ry)}A${n(radius)} ${n(ry)} 0 0 0 ${n(right)} ${n(bottom - ry)}V${n(top - ry)}A${n(radius)} ${n(ry)} 0 0 0 ${n(left)} ${n(top - ry)}Z`;
}
