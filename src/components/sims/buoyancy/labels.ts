import { BOAT } from '@/lib/physics/buoyancy';
import { overlaps, textBox, type Box, type Measure } from '../shared/canvas';
import { arrowsOf, bodyBox, cupLevel, hullSlice, pixelY, ropeOf, type Arrow, type Layout, type Pixel, type SceneState } from './geometry';

/**
 * Tuval yazılarının yerleşimi (saf): konumlar yalnızca yerleşimden, durumdan ve yazının ölçüsünden çıkar. Kuvvetlerin
 * yazıları okların yanındaki en yakın boş yere konur; cisme, sandala, oklara, su çizgilerine ve birbirlerine binmez.
 */
export type Tone = 'text' | 'muted' | 'water' | 'force' | 'start';

export interface Placed {
  id: string;
  text: string;
  x: number;
  y: number;
  align: 'left' | 'right' | 'center';
  size: number;
  weight: 500 | 700;
  tone: Tone;
  box: Box;
}

/** Yazının çevresindeki boşluk [px] */
const GAP = 3;
/** Cetvelin yazılan çizgileri: suyun derinliği [mm] */
export const MARKS = [0, 50, 100, 150, 200] as const;

const boxOf = (points: readonly Pixel[], grow = 0): Box => {
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)];
  return { left: Math.min(...xs) - grow, right: Math.max(...xs) + grow, top: Math.min(...ys) - grow, bottom: Math.max(...ys) + grow };
};
/** Eğik çizgi, boyunca dizilen küçük kutulardır: iki yanındaki boşluk kapanmaz. */
const along = ([x0, y0]: Pixel, [x1, y1]: Pixel): Box[] =>
  Array.from({ length: 12 }, (_, i) => boxOf([[x0 + ((x1 - x0) * i) / 12, y0 + ((y1 - y0) * i) / 12], [x0 + ((x1 - x0) * (i + 1)) / 12, y0 + ((y1 - y0) * (i + 1)) / 12]], 2));

export function placeLabels(l: Layout, s: SceneState, measure: Measure): Placed[] {
  const placed: Placed[] = [];
  const { font, compact, tank, cups } = l;
  const small = font - 1;
  const make = (id: string, text: string, x: number, y: number, align: Placed['align'], tone: Tone, weight: Placed['weight'] = 700, size = font): Placed => ({
    id, text, x, y, align, size, weight, tone, box: textBox(x, y, measure(text, size, weight), size, align, 'middle'),
  });
  const name = (id: string, text: string, x: number, y: number, align: Placed['align'], size = small): Placed => make(id, text, x, y, align, 'muted', 500, size);

  const { weight, buoyancy } = arrowsOf(l, s);
  const rope = ropeOf(l, s);
  const body = bodyBox(l, s);
  const [lowLeft, rimLeft, rimRight, lowRight] = hullSlice(l, s, 0, BOAT.height) as [Pixel, Pixel, Pixel, Pixel];
  const across = (y: number): Box => ({ left: tank.left, right: tank.right, top: y - 1, bottom: y + 1 });
  const obstacles: Box[] = [
    body,
    boxOf([lowLeft, lowRight], 2),
    ...along(lowLeft, rimLeft),
    ...along(lowRight, rimRight),
    ...(rope ? [boxOf([rope.tail, rope.tip], 1)] : []),
    ...[tank.floor, l.beam, pixelY(l, s.level)].map(across),
  ];
  if (!s.locked) {
    obstacles.push(boxOf([weight.tail, weight.tip], 6), across(pixelY(l, s.start)));
    if (buoyancy) obstacles.push(boxOf([buoyancy.tail, buoyancy.tip], 6));
  }
  /** Sahneye ait yazılar iki duvarın arasında, durum satırının altında kalır. */
  const free = ({ box }: Placed): boolean =>
    box.left >= 1 && box.right <= tank.right - 2 && box.top >= font + 9 && box.bottom <= l.height - 1 && [...placed.map((other) => other.box), ...obstacles].every((other) => !overlaps(other, box, GAP, 1));
  /** Sığan ilk yazım; hiçbiri sığmazsa yazı düşer. */
  const fit = (...options: Placed[]): void => void placed.push(...options.filter(free).slice(0, 1));
  /** Yatay yerlerin ilkinde, `y`ye en yakın boş yer; hepsi uzaksa en az kayanı seçilir. */
  const near = (y: number, ...options: Array<(y: number) => Placed>): boolean => {
    const found = options.flatMap((option) => {
      for (let shift = 0; shift < l.height; shift += 2) for (const at of [y - shift, y + shift]) if (free(option(at))) return [{ item: option(at), shift }];
      return [];
    });
    const best = found.find(({ shift }) => shift <= font) ?? found.sort((a, b) => a.shift - b.shift)[0];
    if (best) placed.push(best.item);
    return best !== undefined;
  };

  /** Ölçü kaplarının yazısı kabın duvarı ile tuvalin sağ kenarı arasında kalır: taşacaksa kayar. */
  const held = (item: Placed): Placed => {
    const shift = Math.min(Math.max(0, tank.right + 3 - item.box.left), l.width - 1 - item.box.right);
    return { ...item, x: item.x + shift, box: { ...item.box, left: item.box.left + shift, right: item.box.right + shift } };
  };

  // Cetvel; harf aralığı açılmış telefonda sığmayan sayı düşer
  const ruler = tank.left - (compact ? 5 : 11);
  const tiny = compact ? 10 : small - 1;
  const scale = [...MARKS.map((mark) => name(`mark-${mark}`, String(mark), ruler, pixelY(l, mark / 1000), 'right', tiny)), name('unit', 'mm', ruler, pixelY(l, 0.24), 'right', tiny)];
  placed.push(...scale.filter(({ box }) => box.left >= 0));

  if (!s.locked) {
    const header = make('header', s.texts.header, compact ? 8 : tank.left, font / 2 + 6, 'left', 'text');
    placed.push(header);

    // Ölçü kapları: adları tabanın altında, hacimleri suyun üstünde
    const [first, second] = cups.left;
    const names = tank.floor + 5 + small / 2;
    const half = cups.width / 2;
    if (compact) {
      const right = held(name('cup-1', 'suda', second, names, 'left'));
      placed.push(right, name('cup-0', 'sandalda', Math.min(first + cups.width, right.box.left - 5), names, 'right'));
    } else placed.push(name('cup-0', 'cisim sandalda', first + half, names, 'center'), name('cup-1', 'cisim suda', second + half, names, 'center'));
    const title = compact ? name('cups', 'yerini aldığı su', l.width - 8, font / 2 + 6, 'right') : name('cups', 'cismin yerini aldığı su', (first + second) / 2 + half, font / 2 + 6, 'center');
    if (!overlaps(title.box, header.box, 6)) placed.push(title);
    const size = cups.width < 34 ? small : font;
    const volume = (i: 0 | 1, lift = 0): Placed =>
      held(make(`volume-${i}`, s.texts.cups[i], cups.left[i] + half, tank.floor - cupLevel(l, i ? s.inWater : s.inBoat) - size / 2 - 4 - lift, 'center', 'water', 700, size));
    const water = volume(1);
    placed.push(water, overlaps(volume(0).box, water.box, 1) ? volume(0, size + 3) : volume(0));

    /** Yazım sırası: tam yazı, yalnızca değer (hangi kuvvet olduğunu rengi söyler), küçük değer; ilk ikisi çoğu kez yeter. */
    const say = (text: string, y: number, options: (written: string, size: number) => Array<(y: number) => Placed>): void => {
      const value = text.slice(text.indexOf(' ') + 1);
      void (near(y, ...options(text, font)) || near(y, ...options(value, font)) || near(y, ...options(value, font - 2)));
    };
    /** Kuvvetin yazısı: ok o satırda cismin dışındaysa okun, içindeyse cismin yanında */
    const beside = (id: string, text: string, { tail, tip }: Arrow, y: number, tone: Tone, sides: readonly ('left' | 'right')[]): void => {
      const outside = (at: number) => at > Math.min(tail[1], tip[1]) && at < Math.max(tail[1], tip[1]) && (at > body.bottom + font / 2 || at < body.top - font / 2);
      say(text, y, (written, size) =>
        sides.map((way) => (at: number): Placed => {
          const [left, right] = outside(at) ? [tip[0], tip[0]] : [body.left, body.right];
          return way === 'left' ? make(id, written, left - 9, at, 'right', tone, 700, size) : make(id, written, right + 9, at, 'left', tone, 700, size);
        }),
      );
    };
    const middle = (arrow: Arrow): number => (arrow.tail[1] + arrow.tip[1]) / 2;
    // Havadaki cismin oku sandalın yanından geçer: yazısı okun ucunda değil, cismin yanındadır.
    const aloft = s.holder === 'rope' && s.bodyShare === 0;
    beside('weight', s.texts.weight, weight, aloft ? weight.tail[1] : Math.max(weight.tip[1] - font / 2, middle(weight)), 'text', ['left', 'right']);
    if (buoyancy) beside('buoyancy', s.texts.buoyancy, buoyancy, middle(buoyancy), 'force', s.holder === 'boat' ? ['right', 'left'] : ['left', 'right']);
    if (s.texts.rest) {
      const rest = (written: string, size: number, x: number, align: 'left' | 'right') => (y: number) => make('rest', written, x, y, align, 'muted', 700, size);
      if (rope) say(s.texts.rest, (rope.tail[1] + rope.tip[1]) / 2, (written, size) => [rest(written, size, rope.tail[0] - 7, 'right'), rest(written, size, rope.tail[0] + 7, 'left')]);
      else say(s.texts.rest, tank.floor + font / 2 + 4, (written, size) => [rest(written, size, weight.tip[0] - 10, 'right'), rest(written, size, body.left - 6, 'right')]);
    }
    // Başlangıç çizgisinin adı, çizgi sudan ayrılınca yazılır; yer yoksa düşer, çizgiyi lejant anlatır.
    const start = pixelY(l, s.start);
    const mark = (y: number): Placed => make('start', 'başta', tank.right - 6, y, 'right', 'start', 500, small);
    if (pixelY(l, s.level) - start > 1) fit(mark(start - small / 2 - 4), mark(start + small / 2 + 4));
  }

  // Sahnenin adları en son, kalan boş yere yazılır; sandalın taralı dilimine binmez.
  if (!s.locked && s.boatShare > 0) obstacles.push(boxOf(hullSlice(l, s, s.hull.empty, s.hull.draft)));
  const middle = (rimLeft[0] + rimRight[0]) / 2;
  const inside = [0.13, 0.05, 0.09, 0.15].map((rise) => name('boat', 'sandal', middle, pixelY(l, s.hull.bottom + rise), 'center'));
  fit(...inside, ...inside.map((item) => name('boat', 'sandal', rimLeft[0] + 14, item.y, 'left')));
  fit(name('crane', 'vinç', tank.right - 4, l.beam + small / 2 + 5, 'right'), name('crane', 'vinç', tank.left + 4, l.beam + small / 2 + 5, 'left'));
  return placed;
}
