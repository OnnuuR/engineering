import { describe, expect, it } from 'vitest';
import { computeLayout, holderBox, type Point } from '@/components/sims/springback/geometry';
import { collisions, placeLabels } from '@/components/sims/springback/labels';
import { drawScene } from '@/components/sims/springback/renderer';
import { stage } from '@/components/sims/springback/stage';
import { HIDDEN, SHEET_HEADS, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/springback/text';
import type { Measure, Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { springbackSim, type SpringbackParams } from '@/lib/sim/springback.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** Derece işareti ölçü tablosunda yoktur ve 1 em sayılırdı; DejaVu'da 0,5 em'dir, "z" kadar. */
const withDegree = (measure: Measure): Measure => (text, size, weight) => measure(text.replaceAll('°', 'z'), size, weight);
const [DEJAVU, NARROW, SPACED] = [dejavuMeasure, narrowMeasure, wideSpacingMeasure].map(withDegree) as [Measure, Measure, Measure];

/** 260: 320 px telefon; 330: 390 px; 519/520 ve 699/700: iki eşiğin iki yanı; 840: 1280 px'lik ekran */
const WIDTHS = [260, 288, 300, 330, 358, 370, 420, 519, 520, 584, 640, 699, 700, 760, 840, 872];
const heightOf = (width: number) => Math.floor(stageBoxHeight(stage, width));
/** Alçak pencerede çizimin boyu alt sınırına iner. */
const SIZES = [...WIDTHS.map((width) => [width, heightOf(width)] as const), [840, 400], [872, 430]] as ReadonlyArray<readonly [number, number]>;
const solve = (p: SpringbackParams) => springbackSim.solve({ ...p });
const sceneOf = (p: SpringbackParams, locked = false) => sceneState(p, solve(p), locked);
const plain = (text: string) => text.replace(/\s/g, ' ');

const THEME = {
  text: '#ffffff', muted: '#808080', staticColor: '#0000ff', mark: '#ff00ff', dynamic: '#ff8800',
} as Theme;
const SHEETS = ['steel', 'strong', 'aluminium'] as const;
type Sheet = (typeof SHEETS)[number];
const COLORS: Readonly<Record<Sheet, string>> = { steel: THEME.staticColor, strong: THEME.mark, aluminium: THEME.dynamic };

/** Ürünün fiziğinden bağımsız: açı ve yarıçap elle yazılmış malzemelerden. */
const own = ({ release, radius, die }: SpringbackParams, sheet: Sheet) => {
  const strain = { steel: 280 / 200_000, strong: 560 / 200_000, aluminium: 280 / 70_000 }[sheet];
  const x = (strain * radius) / 2;
  const angle = die * (1 - (release / 100) * (3 * x - 4 * x ** 3));
  return { angle, radius: (radius * die) / angle };
};

/** Çizilen parça ve o andaki kesik kaydırması (sahte tuval kaydırmayı tutmaz). */
type Stroke = DrawnShape & { offset: number };

function draw(p: SpringbackParams, width = 330, height = heightOf(width), locked = false) {
  const l = computeLayout(width, height);
  const { ctx, recording } = recordingCanvas();
  const strokes: Stroke[] = [];
  const stroke = ctx.stroke.bind(ctx);
  ctx.stroke = () => {
    stroke();
    strokes.push({ ...recording.shapes.at(-1)!, offset: ctx.lineDashOffset });
  };
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const lines = strokes.filter(({ kind }) => kind === 'stroke');
  /** Sacın orta çizgisi: kendi renginde, kalınlıkta ve uzun kırık çizgi */
  const sheets = (sheet: Sheet) => lines.filter(({ color, points }) => color === COLORS[sheet] && points.length > 10);
  /** İletkinin halkası: ilk çizilen, 0°'den başlayan yay. Merkezi üç noktasından bulunur. */
  const ring = lines.find(({ points }) => points.length > 40)!;
  const center = circleOf(ring.points[0]!, ring.points[30]!, ring.points.at(-1)!);
  const angleAt = ([x, y]: Point) => (Math.atan2(y - center.y, x - center.x) * 180) / Math.PI;
  const { shapes, texts } = recording;
  return {
    l,
    lines,
    texts,
    ring,
    center,
    angleAt,
    said: texts.map(({ text }) => plain(text)),
    find: (name: string) => texts.find(({ text }) => plain(text) === name),
    sheets,
    /** Kalıbın çizgisi: merkezden çıkan beyaz kesikli çizgi */
    dieLine: lines.find(({ color, dash, points }) => color === THEME.text && dash.length > 0 && Math.hypot(points[0]![0] - center.x, points[0]![1] - center.y) < 0.01)!,
    /** Okların dolu başları: üç köşeli beyaz şekil */
    heads: shapes.filter(({ kind, color, points }) => kind === 'fill' && color === THEME.text && points.length === 3),
    block: shapes.find(({ kind, points }) => kind === 'fill' && points.length > 20)!,
    holder: shapes.find(({ kind }) => kind === 'fillRect')!,
  };
}

/** Üç noktadan geçen çember */
function circleOf([ax, ay]: Point, [bx, by]: Point, [cx, cy]: Point) {
  const d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
  const [a, b, c] = [ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy];
  const x = (a * (by - cy) + b * (cy - ay) + c * (ay - by)) / d;
  const y = (a * (cx - bx) + b * (ax - cx) + c * (bx - ax)) / d;
  return { x, y, r: Math.hypot(ax - x, ay - y) };
}
/** Kırık çizginin son parçasının yönü [°]: yatay sağdan aşağı doğru */
const heading = (points: readonly Point[]) => {
  const [[ax, ay], [bx, by]] = [points.at(-2)!, points.at(-1)!];
  return (Math.atan2(by - ay, bx - ax) * 180) / Math.PI;
};
/** Noktanın, `from`tan geçen ve `degrees` yönündeki doğruya uzaklığı */
const offLine = ([x, y]: Point, from: { x: number; y: number }, degrees: number) => {
  const a = (degrees * Math.PI) / 180;
  return Math.abs((x - from.x) * Math.sin(a) - (y - from.y) * Math.cos(a));
};
const GRID: SpringbackParams[] = [10, 18, 30, 40].flatMap((radius) => [80, 90, 105, 120].flatMap((die) => [0, 35, 100].map((release) => ({ release, radius, die }))));

describe('geri yaylanma görünümü: yerleşim', () => {
  it.each(SIZES)('yazılar birbirine, saclara, oklara, iletkiye ve kenara binmez: %i × %i px', (width, height) => {
    const found = new Map<string, string>();
    const l = computeLayout(width, height);
    for (const [m, measure] of [DEJAVU, NARROW, SPACED].entries())
      for (const radius of [10, 16, 24, 32, 40])
        for (const die of [80, 84, 88, 90, 96, 100, 106, 112, 120])
          for (const release of [0, 4, 10, 30, 55, 80, 100]) {
            const s = sceneOf({ release, radius, die });
            for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify({ release, radius, die }));
          }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('ölçek sabittir ve her şey tuvalin içindedir: sac 2 mm, kalıbın köşesi R_k; en uzun teğette tutucuya yer kalır', () => {
    for (const [width, height] of SIZES) {
      const { l } = draw(GRID[0]!, width, height);
      for (const p of GRID) {
        const { sheets, block, ring, dieLine } = draw(p, width, height);
        const where = `${width} px ${JSON.stringify(p)}`;
        for (const sheet of SHEETS) {
          const [path] = sheets(sheet);
          expect(path!.lineWidth / l.mm, where).toBeCloseTo(2, 9);
          for (const [x, y] of path!.points) expect(x >= 0 && x <= width && y >= 0 && y <= height, `${where} ${sheet}`).toBe(true);
        }
        // Kalıbın köşesi sacın iç yüzüne oturur: yarıçapı R_k eksi yarım kalınlık.
        const corner = circleOf(block.points[1]!, block.points[13]!, block.points[25]!);
        expect(corner.r / l.mm, where).toBeCloseTo(p.radius - 1, 6);
        for (const part of [ring, dieLine]) expect(part.left >= 0 && part.right <= width && part.bottom <= height, where).toBe(true);
        expect(holderBox(l, { angle: p.die, radius: p.radius }).right, where).toBeGreaterThan(18);
      }
    }
    // Telefonda (390 ve 320 px) milimetre 1,4 ve 1,1 pikselden büyük.
    expect(computeLayout(330, heightOf(330)).mm).toBeGreaterThan(1.4);
    expect(computeLayout(260, heightOf(260)).mm).toBeGreaterThan(1.1);
  });

  it('telefonda ana etki: gösteri sonunda alüminyumun ucu kalıbın çizgisinden 390 px\'te 50, 320 px\'te 36 pikselden uzaktır; uçlar ayrı ayrı seçilir', () => {
    for (const [width, far, apart] of [[330, 50, 14], [260, 36, 10]] as const) {
      const { sheets, center } = draw({ release: 100, radius: 30, die: 90 }, width);
      const gaps = SHEETS.map((sheet) => offLine(sheets(sheet)[0]!.points.at(-1)!, center, 90));
      expect(gaps[2], `${width} px`).toBeGreaterThan(far);
      expect(Math.min(gaps[0]!, gaps[1]! - gaps[0]!, gaps[2]! - gaps[1]!), `${width} px`).toBeGreaterThan(apart);
    }
  });
});

describe('geri yaylanma görünümü: çizim modelin söylediğini söyler', () => {
  it('iletkide açı düz sacdan (yatay, sağ) aşağı doğru büyür; her sayı ve çentik kendi açısındadır', () => {
    for (const [width, height] of SIZES) {
      const { ring, center, angleAt, texts, lines, find } = draw({ release: 100, radius: 30, die: 90 }, width, height);
      expect(angleAt(ring.points[0]!)).toBeCloseTo(0, 6);
      expect(ring.points[0]![0]).toBeGreaterThan(center.x);
      // İletkinin sayıları halkanın hemen dışındadır; satırlardaki açılar daha uzakta.
      const numbers = texts.filter(({ text, left, right, top, bottom }) => /^\d+°$/.test(text) && Math.hypot((left + right) / 2 - center.x, (top + bottom) / 2 - center.y) < center.r + 32);
      expect(numbers.map(({ text }) => text)).toEqual(['30°', '60°', '90°', '120°']);
      for (const { text, left, right, top, bottom } of numbers) expect(angleAt([(left + right) / 2, (top + bottom) / 2]), text).toBeCloseTo(Number.parseInt(text, 10), 6);
      // Çentikler halkadan dışarı, 10° arayla; uzun olanlar sayıların önündedir.
      const ticks = lines.filter(({ points }) => points.length === 2 && Math.abs(Math.hypot(points[0]![0] - center.x, points[0]![1] - center.y) - center.r) < 0.01);
      const at = ({ points }: Stroke) => Math.round(Math.abs(angleAt(points[1]!)));
      expect(ticks.map(at)).toEqual(Array.from({ length: 13 }, (_, i) => 10 * i));
      expect(ticks.filter(({ points: [a, b] }) => Math.hypot(a![0] - b![0], a![1] - b![1]) > 7).map(at)).toEqual([0, 30, 60, 90, 120]);
      const flat = find('düz sac: 0°')!;
      expect(flat.bottom).toBeLessThan(center.y);
      expect(center.y - flat.bottom).toBeLessThan(8);
    }
  });

  it('her sacın kolu modelin açısındadır ve uzantısı iletkinin merkezinden geçer; bükülen bölümün yarıçapı ve boyu da modeldendir', () => {
    const wrong: string[] = [];
    for (const [width, height] of [[330, 363], [260, 320], [840, 460]] as const)
      for (const p of GRID) {
        const { l, sheets, center } = draw(p, width, height);
        const lengths = SHEETS.map((sheet) => {
          const [path] = sheets(sheet);
          const { angle, radius } = own(p, sheet);
          const points = path!.points;
          const where = `${width} px ${sheet} ${JSON.stringify(p)}`;
          if (Math.abs(heading(points) - angle) > 1e-6) wrong.push(`${where}: kolun yönü ${heading(points)}, model ${angle}`);
          if (offLine(points.at(-1)!, center, angle) > 1e-6) wrong.push(`${where}: kolun uzantısı merkezden geçmiyor`);
          const zone = points.slice(1, -1);
          const bend = circleOf(zone[0]!, zone[12]!, zone[24]!);
          if (Math.abs(bend.r / l.mm - radius) > 1e-6) wrong.push(`${where}: yarıçap ${bend.r / l.mm}, model ${radius}`);
          // Bükülen bölüm merkezin solunda, yatay çizgide başlar ve aşağı döner.
          if (Math.abs(zone[0]![1] - center.y) > 1e-6 || zone[0]![0] > center.x || bend.y < center.y) wrong.push(`${where}: bükülme aşağı değil`);
          // Orta çizginin boyu: bükülen bölümün yayı, kalıptakiyle aynıdır (R·θ).
          return (bend.r * angle * Math.PI) / 180;
        });
        const kept = (p.radius * l.mm * p.die * Math.PI) / 180;
        if (lengths.some((length) => Math.abs(length - kept) > 1e-6)) wrong.push(`${width} px ${JSON.stringify(p)}: yay boyu değişti`);
      }
    expect(wrong.slice(0, 8)).toEqual([]);
  });

  it('yük kalkınca kollar kalıbın çizgisinden düz saca doğru açılır: çelik en az, alüminyum en çok; kalıbın çizgisi yerinde kalır', () => {
    for (const p of GRID.filter(({ release }) => release === 0)) {
      const frames = [0, 25, 50, 75, 100].map((release) => draw({ ...p, release }));
      for (const { dieLine } of frames) expect(heading(dieLine.points), JSON.stringify(p)).toBeCloseTo(p.die, 9);
      for (const sheet of SHEETS) {
        const angles = frames.map(({ sheets }) => heading(sheets(sheet)[0]!.points));
        expect(angles[0], sheet).toBeCloseTo(p.die, 9);
        angles.slice(1).forEach((angle, i) => expect(angle, `${sheet} ${JSON.stringify(p)}`).toBeLessThan(angles[i]!));
        // Kolun ucu her adımda düz sacın çizgisine yaklaşır.
        const heights = frames.map(({ sheets, center }) => sheets(sheet)[0]!.points.at(-1)![1] - center.y);
        if (p.die <= 90) heights.slice(1).forEach((height, i) => expect(height).toBeLessThan(heights[i]!));
      }
      const [steel, strong, aluminium] = SHEETS.map((sheet) => heading(frames[4]!.sheets(sheet)[0]!.points)) as [number, number, number];
      expect(steel > strong && strong > aluminium).toBe(true);
    }
  });

  it('geri yaylanma oku kalıbın çizgisinden çıkar, ucu alüminyumun kolundadır; yazısı kolun öbür yanındadır', () => {
    let seen = 0;
    for (const [width, height] of SIZES)
      for (const p of [{ release: 100, radius: 30, die: 90 }, { release: 100, radius: 40, die: 120 }, { release: 60, radius: 36, die: 80 }]) {
        const { lines, heads, find, dieLine, angleAt, center, l } = draw(p, width, height);
        const where = `${width} px ${JSON.stringify(p)}`;
        const shaft = lines.find(({ color, points, dash }) => color === THEME.text && dash.length === 0 && points.length === 13)!;
        const head = heads.find(({ points }) => Math.abs(Math.hypot(points[0]![0] - center.x, points[0]![1] - center.y) - 0.55 * l.arm) < 0.01)!;
        const arm = own(p, 'aluminium').angle;
        expect(angleAt(shaft.points[0]!), where).toBeCloseTo(heading(dieLine.points), 6);
        const tip = head.points[0]!;
        // Uç, kolun iç yüzüne en çok 1,5 px uzaktadır; baş ucun gerisindedir: ok düz saca doğru bakar.
        const gap = offLine(tip, center, arm) - l.mm;
        expect(gap >= 0 && gap < 1.5, where).toBe(true);
        expect(angleAt(tip), where).toBeGreaterThan(arm);
        for (const back of head.points.slice(1)) expect(angleAt(back), where).toBeGreaterThan(angleAt(tip));
        // Dar iletkide ad iki satırdır.
        const label = [find('geri yaylanma') ?? find('geri')!, find('geri yaylanma') ?? find('yaylanma')!];
        for (const { left, top, bottom } of label) for (const y of [top, bottom]) expect(angleAt([left, y]), where).toBeLessThan(arm);
        for (const { left } of label) expect(left - tip[0], where).toBeLessThan(30);
        expect(label[0]!.top < tip[1] && label[1]!.bottom > tip[1], where).toBe(true);
        seen += 1;
      }
    expect(seen).toBe(3 * SIZES.length);
    // Geri dönen yay okun başına sığmayacak kadar kısaysa ok da yazı da yoktur.
    expect(draw({ release: 3, radius: 30, die: 90 }).said.filter((text) => /yaylanma/u.test(text))).toEqual([]);
  });

  it('yük oku kolu kalıba doğru iter; boyu bırakılmamış yükle orantılıdır, yük kalkınca yoktur', () => {
    const lengthOf = (release: number, die = 90) => {
      const { heads, lines, center, angleAt, l, find } = draw({ release, radius: 30, die });
      const head = heads.find(({ points }) => Math.abs(Math.hypot(points[0]![0] - center.x, points[0]![1] - center.y) - 0.8 * l.arm) < 2);
      if (!head) {
        expect(find('yük')).toBeUndefined();
        return 0;
      }
      const tip = head.points[0]!;
      const shaft = lines.find(({ color, points, dash }) => color === THEME.text && dash.length === 0 && points.length === 2 && offLine(points[0]!, { x: tip[0], y: tip[1] }, heading(points)) < 0.01 && Math.hypot(points[1]![0] - tip[0], points[1]![1] - tip[1]) < 9)!;
      const tail = shaft.points[0]!;
      // Kuyruk düz saca, uç kola yakındır: ok kalıba bakar ve kola diktir.
      expect(angleAt(tail)).toBeLessThan(angleAt(tip));
      const arm = own({ release, radius: 30, die }, 'aluminium').angle;
      expect(angleAt(tip)).toBeLessThan(arm);
      expect(Math.cos(((heading(shaft.points) - arm - 90) * Math.PI) / 180)).toBeCloseTo(1, 9);
      const name = find('yük')!;
      expect(Math.abs((name.top + name.bottom) / 2 - tail[1])).toBeLessThan(0.01);
      return Math.hypot(tail[0] - tip[0], tail[1] - tip[1]);
    };
    const whole = lengthOf(0);
    expect(whole).toBeGreaterThan(40);
    for (const release of [20, 50, 70]) expect(lengthOf(release) / whole, `%${release}`).toBeCloseTo(1 - release / 100, 6);
    expect(lengthOf(0, 112)).toBeCloseTo(whole, 6);
    expect(lengthOf(100)).toBe(0);
  });

  it('yük dururken üç sac aynı çizgidedir ve üçü de görünür: üç renk sırayla, üst üste binmeden', () => {
    for (const locked of [false, true])
      for (const die of [80, 90, 120]) {
        const { sheets } = draw({ release: 0, radius: 30, die }, 330, 363, locked);
        const paths = SHEETS.map((sheet) => sheets(sheet));
        expect(paths.map((path) => path.length)).toEqual([1, 1, 1]);
        const [steel, strong, aluminium] = paths.map(([path]) => path!) as [Stroke, Stroke, Stroke];
        expect(strong.points).toEqual(steel.points);
        expect(aluminium.points).toEqual(steel.points);
        // Kesikler: her renk yolun üçte birini boyar, başlangıçları birer parça kaymıştır.
        const [on, off] = steel.dash as [number, number];
        expect(off).toBe(2 * on);
        for (const path of [strong, aluminium]) expect(path.dash).toEqual(steel.dash);
        expect([steel, strong, aluminium].map(({ offset }) => ((-offset / on) % 3) + 0).sort()).toEqual([0, 1, 2]);
      }
    // Kollar ayrılınca her sac kendi renginde kesiksiz çizgidir; ortak yatay kol üç renkli kalır.
    const { sheets, lines, holder } = draw({ release: 100, radius: 30, die: 90 });
    for (const sheet of SHEETS) {
      expect(sheets(sheet)[0]!.dash).toEqual([]);
      const shared = lines.filter(({ color, dash, points }) => color === COLORS[sheet] && dash.length > 0 && points.length === 2);
      expect(shared).toHaveLength(1);
      // Üç renkli bölüm tutucudan çıkar ve hiçbir sacın bükülmeye başladığı yeri geçmez.
      expect(shared[0]!.right).toBeGreaterThan(holder.right);
      expect(shared[0]!.right).toBeLessThanOrEqual(sheets(sheet)[0]!.points[1]![0] + 1e-9);
    }
  });

  it('satırlar: her adın solundaki çizgi, sağındaki açı ve sahnedeki kol aynı renktedir; açı modelden, kalıbınki kontroldendir', () => {
    for (const [width, height] of SIZES)
      for (const p of [{ release: 100, radius: 30, die: 90 }, { release: 40, radius: 40, die: 120 }]) {
        const { texts, lines, find } = draw(p, width, height);
        const names = ['Kalıp', 'Çelik', find('Yüksek dayanımlı çelik') ? 'Yüksek dayanımlı çelik' : 'Dayanımlı çelik', 'Alüminyum'];
        const wanted = [`${p.die}°`, ...SHEETS.map((sheet) => `${own(p, sheet).angle.toFixed(1).replace('.', ',')}°`)];
        names.forEach((name, i) => {
          const where = `${width} px ${name}`;
          const label = find(name)!;
          const y = (label.top + label.bottom) / 2;
          const color = i === 0 ? THEME.text : COLORS[SHEETS[i - 1]!];
          const value = texts.find((text) => text.left > label.right && Math.abs((text.top + text.bottom) / 2 - y) < 0.01)!;
          expect([plain(value.text), value.color], where).toEqual([wanted[i], color]);
          const sample = lines.find(({ points, right }) => points.length === 2 && points.every((point) => Math.abs(point[1] - y) < 0.01) && right < label.left)!;
          expect([sample.color, sample.dash.length > 0], where).toEqual([color, i === 0]);
        });
        expect(find('Bükme açısı')!.bottom).toBeLessThan(find('Kalıp')!.top);
      }
    // Alışılmış yazı aralığında uzun ad her genişlikte sığar.
    for (const [width, height] of SIZES) {
      const l = computeLayout(width, height);
      const texts = placeLabels(l, sceneOf({ release: 0, radius: 30, die: 120 }), DEJAVU).map(({ text }) => text);
      expect(texts, `${width} px`).toContain('Yüksek dayanımlı çelik');
    }
  });

  it('tutucu yatay kolun üstünde, kalıp altındadır; adları kendi gövdelerinin yanındadır', () => {
    for (const [width, height] of SIZES)
      for (const p of GRID) {
        const { holder, block, center, find, l } = draw(p, width, height);
        const where = `${width} px ${JSON.stringify(p)}`;
        expect(holder.bottom, where).toBeCloseTo(center.y - l.mm, 6);
        expect(block.top, where).toBeCloseTo(center.y + l.mm, 6);
        const [clamp, die] = [find('tutucu')!, find('kalıp')!];
        expect(holder.top - clamp.bottom > 0 && holder.top - clamp.bottom < 6, where).toBe(true);
        // "kalıp" yazısının dört köşesi gövdenin içindedir.
        for (const x of [die.left, die.right]) for (const y of [die.top, die.bottom]) expect(inside(block.points, [x, y]), `${where} kalıp`).toBe(true);
      }
  });
});

/** Nokta çokgenin içinde mi? */
function inside(polygon: readonly Point[], [x, y]: Point): boolean {
  let hit = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [[ax, ay], [bx, by]] = [polygon[i]!, polygon[j]!];
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) hit = !hit;
  }
  return hit;
}

describe('geri yaylanma görünümü: kilit ve metin', () => {
  const START: SpringbackParams = { release: 0, radius: 30, die: 90 };
  const END: SpringbackParams = { ...START, release: 100 };

  it('kilitliyken üç sac kalıptadır; yazı, açı ve geri yaylanma oku yoktur, tablo boştur', () => {
    const { texts, sheets, heads, center, l } = draw(START, 330, 363, true);
    expect(texts).toEqual([]);
    for (const sheet of SHEETS) expect(heading(sheets(sheet)[0]!.points)).toBeCloseTo(90, 9);
    // Tek ok yüktür.
    expect(heads).toHaveLength(1);
    expect(Math.hypot(heads[0]!.points[0]![0] - center.x, heads[0]!.points[0]![1] - center.y)).toBeCloseTo(0.8 * l.arm, 0);
    const q = solve(START);
    expect(readoutRows(q, true).flatMap(({ cells }) => cells)).toEqual(Array.from({ length: 18 }, () => HIDDEN));
    for (const text of [stageLabel(START, q, true), summaryText(START, q, true)]) expect(text).not.toMatch(/çelik|alüminyum|geri|GPa|\d,\d/iu);
  });

  it('tablo üç sacı yan yana yazar; tuvaldeki açılar tablonunkilerdir', () => {
    expect(SHEET_HEADS).toEqual(['Çelik', 'Yüksek dayanımlı çelik', 'Alüminyum']);
    const rows = readoutRows(solve(END), false);
    expect(rows.map(({ label, symbol, cells }) => [label, symbol, ...cells.map(plain)])).toEqual([
      ['Elastisite modülü', 'E (GPa)', '200', '200', '70'],
      ['Akma dayanımı', 'σ_akma (MPa)', '280', '560', '280'],
      ['Elastik pay', 'σ_akma/E', '%0,14', '%0,28', '%0,40'],
      ['Bükme yarıçapı', 'R (mm)', '32,0', '34,3', '36,5'],
      ['Bükme açısı', 'θ', '84,3°', '78,7°', '73,9°'],
      ['Geri yaylanma', 'θ_k\u00a0−\u00a0θ', '5,7°', '11,3°', '16,1°'],
    ]);
    // Satırın birimi büyüklüğün kendi birimidir.
    for (const { id, symbol } of rows) expect(/\((\p{L}+)\)/u.exec(symbol)?.[1] ?? null, id).toBe({ Modulus: 'GPa', Yield: 'MPa', Radius: 'mm' }[id as string] ?? null);
    for (const [id, unit] of [['Modulus', 'GPa'], ['Yield', 'MPa'], ['Radius', 'mm']] as const) expect(springbackSim.quantities[`strong${id}`]!.unit).toBe(unit);
    expect(draw(END).said).toEqual([
      'tutucu', 'kalıp', 'düz sac: 0°', '30°', '60°', '90°', '120°', 'geri yaylanma', 'Bükme açısı',
      'Kalıp', '90°', 'Çelik', '84,3°', 'Yüksek dayanımlı çelik', '78,7°', 'Alüminyum', '73,9°',
    ]);
    expect(draw(START).said).toEqual(expect.arrayContaining(['yük', '90,0°']));
    expect(readoutRows(solve(START), false).at(-1)!.cells.map(plain)).toEqual(['0,0°', '0,0°', '0,0°']);
  });

  it('özet ve resmin adı duran, bırakılan ve kalkmış yükte doğrudur; özet her kontrolle değişir', () => {
    const say = (p: SpringbackParams) => plain(summaryText(p, solve(p), false));
    expect(say(END)).toBe('Kalıbın bükme açısı 90°, yarıçapı 30 mm. Yükün tamamı kalktı, kalıp açık. Sacların bükme açısı: çelik 84,3°, yüksek dayanımlı çelik 78,7°, alüminyum 73,9°.');
    expect(say(START)).toBe('Kalıbın bükme açısı 90°, yarıçapı 30 mm. Yük duruyor: üç sac da kalıpta, üst üste, 90° bükülü.');
    expect(say({ release: 40, radius: 40, die: 120 })).toBe('Kalıbın bükme açısı 120°, yarıçapı 40 mm. Yükün %40 kadarı bırakıldı. Sacların bükme açısı: çelik 116,0°, yüksek dayanımlı çelik 112,0°, alüminyum 108,6°.');
    expect(plain(stageLabel(END, solve(END), false))).toBe(`Sacın bir kolu tutucunun altında yatay, öbürü kalıbın üstünden aşağı bükülü; arkada iletki. ${say(END)}`);
    expect(plain(stageLabel(START, solve(START), true))).toBe(
      'Sacın bir kolu tutucunun altında yatay, öbürü kalıbın üstünden aşağı bükülü; arkada iletki. Üç sac aynı kalıpta, üst üste, 90° bükülü. Yük kalkınca vardıkları açılar tahminden sonra çizilir.',
    );
    const base = { release: 60, radius: 24, die: 100 };
    for (const change of [{ release: 61 }, { radius: 26 }, { die: 101 }]) expect(say({ ...base, ...change }), JSON.stringify(change)).not.toBe(say(base));
  });
});
