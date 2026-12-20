import { G } from '@/lib/physics/constants';
import { COMPACT_STAGE_BELOW } from '../stage';

/**
 * Sifon sahnesinin yerleşimi (saf; tuval bilmez). Dünya ölçüleri metre: serbest yüzey z = 0, yukarı
 * pozitif; deponun sağ çeperi x = 0. Ölçek (px/m) sahnenin kutusundan bir kez hesaplanır ve
 * kaydırıcılar oynarken değişmez: tepe, çıkış, jetler ve tavan çizgisi aynı metre ölçeğindedir.
 *
 * Büyük depo varsayımı (yüzey alçalmaz) çizimle çelişmesin diye depo, sahnenin izin verdiği kadar
 * geniş çizilir ve ortasındaki zikzak kesik "depo burada bitmiyor, daha da geniş" der. Üstten besleme
 * (musluk) seçilmedi: modelde olmayan bir debiyi varmış gibi gösterirdi. Depo genişliği fiziğe
 * girmez; ölçek yükseklikten ve en dar depoyla gereken genişlikten gelir.
 */
export const WORLD = {
  /** Deponun tabanı ve ağzı [m, yüzeyden] */
  tankBottom: -2.8,
  rim: 0.6,
  wall: 0.1,
  /** Sifonun depodaki kolu (çeperin içinde) ve alt ucu [m] */
  intakeX: -0.35,
  intakeZ: -2.4,
  /** Sifonun dıştaki iniş kolu [m] */
  downX: 0.95,
  /** Dirsekten ağza yatay boy [m] */
  nozzle: 0.45,
  /** Tepe ve dirsek kıvrımlarının yarıçapı [m] */
  bend: 0.3,
  /** Jet bu kadar uçuş süresi boyunca çizilir [s]: yatay boyu V·T, hızla orantılı. */
  jetTime: 0.35,
  /** En dar depo [m]; sahne genişse depo genişler. */
  tankMin: 1.8,
  /** Deponun solundaki jet ve yazı payı [m] (V = 7,00 m/s × 0,35 s = 2,45 m jet) */
  leftRoom: 2.75,
  /** Sağdaki jet ve yazı payı [m] (ağız + 2,45 m jet + yazı) */
  rightRoom: 4.35,
  /** Çizilen düşey aralık [m]: en derin çıkışın jeti ve tutamacı ile 10 m tepenin üstündeki tutamaç */
  zMin: -3.95,
  zMax: 10.75,
} as const;

/**
 * Depo, sahnenin yatayda en çok bu kesrini kaplar. Geniş ekranda sahne kutunun genişliğini kullanır
 * (depo genişler), ama iki jet karşılaştırılamayacak kadar birbirinden uzaklaşmaz.
 */
const TANK_MAX_SHARE = 0.65;
/** Kenar boşluğu [px] */
const PAD = 6;

export interface Layout {
  width: number;
  height: number;
  /** px/m, sabit */
  scale: number;
  /** x = 0 (deponun sağ çeperi) ve z = 0 (serbest yüzey) [px] */
  ox: number;
  oy: number;
  /** Çizilen depo genişliği [m] */
  tankWidth: number;
  compact: boolean;
}

export function computeLayout(width: number, height: number): Layout {
  const zSpan = WORLD.zMax - WORLD.zMin;
  const minSpan = WORLD.leftRoom + WORLD.tankMin + WORLD.rightRoom;
  const scale = Math.min((height - 2 * PAD) / zSpan, (width - 2 * PAD) / minSpan);
  const free = (width - 2 * PAD) / scale - minSpan;
  const tankWidth = WORLD.tankMin + Math.max(0, Math.min(free, (TANK_MAX_SHARE * width) / scale - WORLD.tankMin));
  const used = (WORLD.leftRoom + tankWidth + WORLD.rightRoom) * scale;
  const ox = (width - used) / 2 + (WORLD.leftRoom + tankWidth) * scale;
  const oy = (height - zSpan * scale) / 2 + WORLD.zMax * scale;
  return { width, height, scale, ox, oy, tankWidth, compact: width < COMPACT_STAGE_BELOW };
}

export const px = (l: Layout, x: number): number => l.ox + x * l.scale;
export const py = (l: Layout, z: number): number => l.oy - z * l.scale;

/** Hortumun çizgi kalınlığı [px] (kılıf) ve içindeki suyun kalınlığı. */
export const hoseWidth = (l: Layout): number => Math.max(7, 0.22 * l.scale);
export const waterWidth = (l: Layout): number => Math.max(4, 0.14 * l.scale);

/** Tutamaçların fikri taşıyan öğeden uzaklığı [px]: görünen dairenin yarıçapı 13 px, arada boşluk. */
export const HANDLE_GAP = 24;
export const HANDLE_R = 13;

/** Tepe tutamacı: tepe kıvrımının değil, depodaki kolun solunda, tepe yüksekliğinde. */
export function crestHandle(l: Layout, crest: number): { x: number; y: number } {
  return { x: px(l, WORLD.intakeX) - HANDLE_GAP, y: py(l, crest) };
}

/** Çıkış tutamacı: dirseğin altında; dirsek, ağız ve jet açık kalır. */
export function outletHandle(l: Layout, drop: number): { x: number; y: number } {
  return { x: px(l, WORLD.downX), y: py(l, -drop) + HANDLE_GAP + 2 };
}

/** Tepe kıvrımının orta noktası (tavan açıklığının ölçüsü buradan çıkar). */
export function crestMid(l: Layout, crest: number): { x: number; y: number } {
  return { x: px(l, (WORLD.intakeX + WORLD.downX) / 2), y: py(l, crest) };
}

export const tankLeft = (l: Layout): number => px(l, -l.tankWidth);
export const holeX = tankLeft;
export const nozzleX = (l: Layout): number => px(l, WORLD.downX + WORLD.nozzle);

/** h ölçü çubuğunun x'i: depo içinde, sol çeperin yanında [px]. */
export const dropBarX = (l: Layout): number => px(l, -l.tankWidth + 0.3);

/** Zikzak kesiğin yarı genişliği [px]: iki zikzak ±4 px'te, genliği 4 px, artı zemin şeridi. */
export const BREAK_HALF = 9;
/** h yazısının ölçü çubuğunun sağında kapladığı en büyük yer [px]: 6 px boşluk ve "h = 2,5 m" (12 px, kalın). */
const DROP_LABEL_ROOM = 72;

/**
 * Zikzak kesiğin ortası [px]. h yazısının ölçü çubuğunun sağındaki yeri ile depodaki hortum kolu
 * arasında yer varsa ikisinin ortasında durur ki yazı ve kol açık kalsın; yer yoksa (dar depo)
 * deponun ortasındadır ve h yazısı depo dışındaki bir yere kaçar (bkz. `labels.ts`).
 */
export function breakX(l: Layout): number {
  const from = dropBarX(l) + DROP_LABEL_ROOM;
  const to = px(l, WORLD.intakeX) - hoseWidth(l) / 2 - 4;
  if (to - from >= 2 * BREAK_HALF + 2) return (from + to) / 2;
  return px(l, -l.tankWidth / 2);
}

/** Zikzak kesiğin üst ucu [px]: yüzeyin 6 px üstü (kesik suyun içinden geçer). */
export const breakTop = (l: Layout): number => py(l, 0) - 6;

/** Jetin, ağızdan çıktıktan t saniye sonraki noktası [px] (yatay atış, sürtünmesiz). */
export function jetPoint(l: Layout, x0: number, z0: number, v: number, dir: 1 | -1, t: number): { x: number; y: number } {
  return { x: px(l, x0 + dir * v * t), y: py(l, z0 - (G * t * t) / 2) };
}

/** Delikten ve sifondan çıkan jetlerin başlangıç noktası [m]. */
export const holeJetStart = (l: Layout): number => -l.tankWidth - WORLD.wall / 2;
export const siphonJetStart = WORLD.downX + WORLD.nozzle;

/**
 * Tavan boşluğu [px]: tepe ile buhar basıncı çizgisi arasındaki düşey açıklık. Pikselle orantılıdır;
 * (p_tepe − p_v)/(ρg) metreye karşılık gelir. Eksi: tepe çizginin üstünde (model geçersiz).
 */
export function ceilingGap(l: Layout, crest: number, ceiling: number): number {
  return py(l, crest) - py(l, ceiling);
}
