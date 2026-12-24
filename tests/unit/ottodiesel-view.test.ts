import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/ottodiesel/geometry';
import { collisions, placeLabels } from '@/components/sims/ottodiesel/labels';
import { LEGEND, drawScene } from '@/components/sims/ottodiesel/renderer';
import { stage } from '@/components/sims/ottodiesel/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/ottodiesel/text';
import type { Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { ottodieselSim, type OttoDieselParams } from '@/lib/sim/ottodiesel.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve üstü: geniş ekran */
const WIDTHS = [262, 288, 330, 420, 519, 520, 640, 760, 860];
const layoutAt = (width: number) => computeLayout(width, Math.floor(stageBoxHeight(stage, width)));
const range = (from: number, to: number, step = 1) => Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
const grid: OttoDieselParams[] = range(6, 12).flatMap((ro) => range(10, 22).flatMap((rd) => range(400, 1200, 100).map((q) => ({ ro, rd, q }))));
/** Bütün oranlar, ısının iki ucu ve ortası */
const corners = grid.filter(({ q }) => q % 400 === 0);
const solve = (p: OttoDieselParams) => ottodieselSim.solve({ ...p }) as Record<string, number>;
const sceneOf = (p: OttoDieselParams, locked = false) => sceneState(p, solve(p), locked);
const plain = (text: string) => text.replace(/\s/g, ' ');
/** Gösteri sonu: iki çevrim aynı oranda */
const SHOWN: OttoDieselParams = { ro: 10, rd: 10, q: 800 };

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', surface: '#111111', staticColor: '#0000ff', dynamic: '#ff8800', elevation: '#00ff00', loss: '#888888',
} as Theme;
const [IN, OUT, WORK, INK] = ['#ff8800', '#0000ff', '#00ff00', '#ffffff'];
const WASH = 'rgb(0 255 0 / 0.24)';

type XY = [number, number];
function draw(p: OttoDieselParams, width = 330, locked = false) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const { shapes } = recording;
  const strokes = shapes.filter(({ kind }) => kind === 'stroke');
  /** Ok uçları: ucu ve kuyruktan uca yönü */
  const heads = shapes
    .filter(({ kind, points }) => kind === 'fill' && points.length === 3)
    .map(({ points, color }) => {
      const [tip, a, b] = points as [XY, XY, XY];
      return { color, x: tip[0], y: tip[1], dx: tip[0] - (a[0] + b[0]) / 2, dy: tip[1] - (a[1] + b[1]) / 2 };
    });
  const of = (list: DrawnShape[], i: number) => list[i]!;
  const curves = strokes.filter(({ color, lineWidth }) => color === INK && lineWidth === 2);
  const heated = strokes.filter(({ color }) => color === IN);
  const cooled = strokes.filter(({ color }) => color === OUT);
  const washes = shapes.filter(({ color }) => color === WASH);
  const bars = shapes.filter(({ kind, color }) => kind === 'fillRect' && (color === WORK || color === OUT));
  /** Çizim sırası: önce Otto, sonra Diesel */
  const cycle = (i: 0 | 1) => ({ climb: of(curves, 2 * i), fall: of(curves, 2 * i + 1), heat: of(heated, i), cool: of(cooled, i), wash: of(washes, i), work: of(bars, 2 * i), lost: of(bars, 2 * i + 1) });
  return {
    l, shapes, heads, strokes,
    otto: washes.length ? cycle(0) : null!,
    diesel: washes.length ? cycle(1) : null!,
    texts: recording.texts.map((entry) => ({ ...entry, text: plain(entry.text) })),
  };
}
/** Tuvaldeki yer, eksenlerin birimiyle: hacmin en büyüğe oranı ve basınç [MPa] */
const read = ({ plot }: Layout, [x, y]: readonly number[]): XY => [(x! - plot.x) / plot.w, (10 * (plot.y + plot.h - y!)) / plot.h];
const polygon = (points: ReadonlyArray<readonly [number, number]>) =>
  Math.abs(points.reduce((sum, [x, y], i) => sum + x * points[(i + 1) % points.length]![1] - points[(i + 1) % points.length]![0] * y, 0)) / 2;

describe('Otto-Diesel görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, çevrimlere, kılavuzlara, cetvellere, çubuklara ve kenara binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries()) {
      for (const p of grid.filter(({ ro, q }) => ro % 2 === 0 && q % 200 === 0)) {
        const s = sceneOf(p);
        for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, JSON.stringify(p));
      }
      const closed = sceneOf(SHOWN, true);
      for (const hit of collisions(l, closed, placeLabels(l, closed, measure))) found.set(`${m} kilitli ${hit}`, '');
    }
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it('390 px telefonda ana etki: Otto\'nun tepesi Diesel\'in çatısından 80 pikselden çok yüksektir; 320 px\'te 70\'ten', () => {
    for (const [width, apart, roof, bar] of [[330, 80, 28, 14], [262, 70, 20, 10]] as const) {
      const { otto, diesel } = draw(SHOWN, width);
      expect(diesel.heat.top - otto.heat.top, `${width} px`).toBeGreaterThan(apart);
      expect(diesel.heat.right - diesel.heat.left).toBeGreaterThan(roof);
      expect(otto.work.right - diesel.work.right).toBeGreaterThan(bar);
      // Gösteri: Diesel'in çatısı aşağı iner, verim çubuğu kısalır.
      const before = draw({ ...SHOWN, rd: 16 }, width).diesel;
      expect(diesel.heat.top - before.heat.top).toBeGreaterThan(50);
      expect(before.work.right - diesel.work.right).toBeGreaterThan(bar - 2);
    }
  });

  it('geniş ekranda sahne kutuyu doldurur: diyagram solda, dik çubuklar sağda, tabanları aynı hizada', () => {
    for (const width of [520, 640, 760]) {
      const { l, otto, diesel } = draw(SHOWN, width);
      expect(l.plot.h).toBeGreaterThan(l.height * 0.7);
      expect(l.plot.w).toBeGreaterThan(width * 0.52);
      expect(otto.work.left).toBeGreaterThan(l.plot.x + l.plot.w + 10);
      expect(diesel.work.right).toBeGreaterThan(width * 0.9);
      expect([otto.work.bottom, diesel.work.bottom]).toEqual([l.plot.y + l.plot.h, l.plot.y + l.plot.h]);
    }
  });
});

describe('Otto-Diesel görünümü: çizim modelin söylediğini söyler', () => {
  it('sayılar gösterdikleri yerdedir: basınç eksenindekiler kendi yüksekliğinde, her verim ve ad kendi çubuğunda', () => {
    for (const width of [330, 640]) {
      const { l, texts, otto, diesel } = draw({ ...SHOWN, rd: 22 }, width);
      const middle = ({ left, right, top, bottom }: { left: number; right: number; top: number; bottom: number }): XY => [(left + right) / 2, (top + bottom) / 2];
      for (const mpa of [0, 2, 4, 6, 8, 10]) {
        const tick = texts.find(({ text, right }) => text === String(mpa) && right < l.plot.x)!;
        expect(read(l, middle(tick))[1], `${mpa} MPa`).toBeCloseTo(mpa, 6);
      }
      // Dar düzende çubuğun hizasında (y), geniş düzende ortasında (x)
      const axis = l.compact ? 1 : 0;
      for (const [name, eta, { work }] of [['Otto', '%60,2', otto], ['Diesel', '%67,0', diesel]] as const) {
        const near = texts.filter(({ text, left, right }) => (text === name || text === eta) && (l.compact ? right < l.bars.otto.x || left > l.bars.otto.x + l.bars.otto.w : left > l.plot.x + l.plot.w));
        expect(near.map(({ text }) => text).sort(), `${name} ${width}`).toEqual([eta, name].sort());
        for (const entry of near) expect(middle(entry)[axis]).toBeCloseTo(middle(work)[axis], 6);
      }
    }
  });

  it('siluetin alanı net iştir: bütün durumlarda çizilen çokgenden (ölçek sabit)', () => {
    const wrong: string[] = [];
    for (const p of grid) {
      const { l, otto, diesel } = draw(p);
      const q = solve(p);
      // 1 MPa × en büyük özgül hacim (0,8616 m³/kg) = 861,6 kJ/kg
      const work = (scene: typeof otto) => (polygon(scene.wash.points) * 10 * 861.6) / (l.plot.w * l.plot.h);
      if (Math.abs(work(otto) / q.wO! - 1) > 0.005 || Math.abs(work(diesel) / q.wD! - 1) > 0.005) wrong.push(`${JSON.stringify(p)}: ${work(otto)}, ${work(diesel)}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('Otto ısıyı dik duvarda, Diesel düz çatıda alır; atılan ısı ikisinde de alt ölü noktada dik iner', () => {
    for (const width of [330, 640])
      for (const p of corners) {
        const { l, otto, diesel } = draw(p, width);
        const q = solve(p);
        const [wall, roof] = [otto.heat.points.map((at) => read(l, at)), diesel.heat.points.map((at) => read(l, at))] as [[XY, XY], [XY, XY]];
        // Duvar: hacim aynı, basınç yukarı. Çatı: basınç aynı, hacim sağa; boyu kesme oranı kadar.
        expect(wall[0][0]).toBeCloseTo(1 / p.ro, 9);
        expect(wall[1][0]).toBeCloseTo(1 / p.ro, 9);
        expect([wall[0][1], wall[1][1]]).toEqual([expect.closeTo(p.ro ** 1.4 / 10, 6), expect.closeTo(q.p3O!, 6)]);
        expect(wall[1][1]).toBeGreaterThan(wall[0][1]);
        expect([roof[0][1], roof[1][1]]).toEqual([expect.closeTo(q.p3D!, 6), expect.closeTo(q.p3D!, 6)]);
        expect([roof[0][0], roof[1][0]]).toEqual([expect.closeTo(1 / p.rd, 9), expect.closeTo(q.cutoff! / p.rd, 9)]);
        for (const { cool } of [otto, diesel]) {
          const [from, to] = cool.points.map((at) => read(l, at)) as [XY, XY];
          expect([from[0], to[0], to[1]]).toEqual([expect.closeTo(1, 9), expect.closeTo(1, 9), expect.closeTo(0.1, 9)]);
          expect(from[1]).toBeGreaterThan(to[1]);
        }
      }
  });

  it('oklar çevrimi saat yönünde dolaştırır: ortak sıkıştırma sola ve yukarı, duvar yukarı, çatı sağa, genişleme sağa ve aşağı', () => {
    for (const width of [330, 640])
      for (const p of [SHOWN, { ro: 12, rd: 13, q: 800 }, { ro: 8, rd: 22, q: 400 }, { ro: 6, rd: 12, q: 1200 }]) {
        const { heads, l, diesel } = draw(p, width);
        const heat = heads.filter(({ color }) => color === IN);
        const wall = heat[0]!;
        expect([Math.abs(wall.dx) < 1e-9, wall.dy < 0], JSON.stringify(p)).toEqual([true, true]);
        // Çatının 16 piksellik boş parçası yoksa ok sığmaz, çizilmez.
        const long = diesel.heat.right - diesel.heat.left >= 16;
        expect(heat).toHaveLength(long ? 2 : 1);
        if (long) expect([heat[1]!.dx > 0, Math.abs(heat[1]!.dy) < 1e-9]).toEqual([true, true]);
        const [ottoFalls, dieselFalls, climbs] = [...heads.filter(({ color }) => color === INK)] as [(typeof heads)[0], (typeof heads)[0], (typeof heads)[0]];
        expect(heads).toHaveLength(heat.length + 3);
        for (const fall of [ottoFalls, dieselFalls]) expect([fall.dx > 0, fall.dy > 0]).toEqual([true, true]);
        expect([climbs.dx < 0, climbs.dy < 0]).toEqual([true, true]);
        // Sıkıştırma oku genişleme oklarının altındadır: aynı hacimde basınç daha düşüktür.
        for (const { x, y } of heads) expect(x > l.plot.x && y < l.plot.y + l.plot.h).toBe(true);
        expect(climbs.y).toBeGreaterThan(Math.max(ottoFalls.y, dieselFalls.y));
      }
  });

  it('ok uçları birbirine ve öbür çevrimin ısı kenarına binmez', () => {
    const found = new Set<string>();
    type Edges = { left: number; right: number; top: number; bottom: number };
    const hits = (a: Edges, b: Edges, pad = 0) => a.left < b.right + pad && a.right > b.left - pad && a.top < b.bottom + pad && a.bottom > b.top - pad;
    for (const width of [262, 330, 640])
      for (const p of corners) {
        const { shapes, otto, diesel } = draw(p, width);
        const tips = shapes.filter(({ kind, points }) => kind === 'fill' && points.length === 3);
        for (const [i, a] of tips.entries()) for (const b of tips.slice(i + 1)) if (hits(a, b)) found.add(`iki ok ${width} ${JSON.stringify(p)}`);
        // Çizgi 4 piksel kalındır. Duvarın oku dik, çatınınki yataydır.
        for (const tip of tips.filter(({ color }) => color === IN)) {
          const upright = tip.points[1]![1] === tip.points[2]![1];
          if (hits(tip, upright ? diesel.heat : otto.heat, 2)) found.add(`ok ${upright ? 'çatıda' : 'duvarda'} ${width} ${JSON.stringify(p)}`);
        }
      }
    expect([...found].slice(0, 8)).toEqual([]);
  });

  it('iki çevrim aynı sıkıştırma eğrisinden tırmanır; Diesel kesikli, Otto sürekli çizgidir; ad tepenin yanındadır', () => {
    for (const p of grid.filter(({ q }) => q === 800)) {
      const { l, otto, diesel, texts } = draw(p);
      const low = (curve: DrawnShape) => curve.points.map((at) => read(l, at)).filter(([v]) => v >= 1 / Math.min(p.ro, p.rd) - 1e-9);
      for (const curve of [otto.climb, diesel.climb]) for (const [v, mpa] of low(curve)) expect(mpa).toBeCloseTo(0.1 * v ** -1.4, 9);
      expect([otto.climb, otto.fall, diesel.climb, diesel.fall].map(({ dash }) => dash.length > 0)).toEqual([false, false, true, true]);
      for (const [name, heat] of [['Otto', otto.heat], ['Diesel', diesel.heat]] as const) {
        const [x, y] = heat.points[1]!;
        const label = texts.filter(({ text, top }) => text === name && top < l.plot.y + l.plot.h).sort((a, b) => a.left - b.left)[0]!;
        expect(label.left, `${name} ${JSON.stringify(p)}`).toBeGreaterThan(x);
        expect(label.left - x).toBeLessThan(40);
        expect(Math.abs((label.top + label.bottom) / 2 - y)).toBeLessThan(9);
      }
    }
  });

  it('cetvel en büyük hacmi r eşit dilime böler, dolu ilk dilim çevrimin en küçük hacmine hizalıdır', () => {
    for (const width of [262, 330, 640])
      for (const p of [SHOWN, { ro: 6, rd: 22, q: 800 }, { ro: 12, rd: 15, q: 400 }]) {
        const { l, shapes, strokes, texts, otto, diesel } = draw(p, width);
        const frames = shapes.filter(({ kind, left, right }) => kind === 'strokeRect' && left === l.plot.x && right === l.plot.x + l.plot.w);
        const first = shapes.filter(({ kind, color }) => kind === 'fillRect' && color === INK);
        expect([frames.length, first.length]).toEqual([2, 2]);
        for (const [i, r, name, heat] of [[0, p.ro, 'Otto', otto.heat], [1, p.rd, 'Diesel', diesel.heat]] as const) {
          const frame = frames[i]!;
          const marks = strokes.filter(({ lineWidth, left, right, top, bottom }) => lineWidth === 1 && left === right && top === frame.top && bottom === frame.bottom).map(({ left }) => left);
          const edges = [frame.left, first[i]!.right, ...marks, frame.right];
          expect(edges, `${name} ${width}`).toHaveLength(r + 1);
          edges.forEach((x, k) => expect(x).toBeCloseTo(l.plot.x + (l.plot.w * k) / r, 6));
          expect([first[i]!.left, first[i]!.top, first[i]!.bottom]).toEqual([l.plot.x, frame.top, frame.bottom]);
          // Isı alma, ilk dilimin bittiği hacimde başlar; noktalı kılavuz oradan cetvele iner.
          expect(first[i]!.right).toBeCloseTo(heat.points[0]![0], 6);
          expect(strokes.some(({ dash, points }) => dash.join() === '2,3' && points[0]![1] === heat.points[0]![1] && points[1]![1] === frame.top && Math.abs(points[1]![0] - first[i]!.right) < 1e-6)).toBe(true);
          expect(texts.some(({ text, bottom }) => text === `${name}: ${r} dilim` && Math.abs(bottom - frame.top) < 5)).toBe(true);
        }
      }
  });

  it('verim çubuğunun yeşili işe dönen, mavisi atılan paydır; verilen ısı değişince Otto\'nunki kıpırdamaz, Diesel\'inki kısalır', () => {
    const wrong: string[] = [];
    for (const width of [330, 640])
      for (const p of corners) {
        const { l, otto, diesel } = draw(p, width);
        const size = ({ left, right, top, bottom }: DrawnShape) => (l.compact ? right - left : bottom - top);
        for (const [scene, eta, kind] of [[otto, solve(p).etaO!, 'otto'], [diesel, solve(p).etaD!, 'diesel']] as const) {
          const [green, blue] = [size(scene.work), size(scene.lost)];
          const whole = l.compact ? l.bars[kind].w : l.bars[kind].h;
          if (scene.work.color !== WORK || scene.lost.color !== OUT || Math.abs(green + blue - whole) > 1e-6 || Math.abs((100 * green) / whole - eta) > 1e-6) wrong.push(JSON.stringify(p));
          // Yeşil sıfırdan başlar: yatayda soldan, dikeyde alttan.
          if (l.compact ? scene.work.left !== l.bars[kind].x : Math.abs(scene.work.bottom - (l.bars[kind].y + whole)) > 1e-6) wrong.push(`sıfır ${JSON.stringify(p)}`);
        }
      }
    expect(wrong.slice(0, 5)).toEqual([]);
    const greens = [400, 800, 1200].map((q) => draw({ ...SHOWN, q }));
    expect(new Set(greens.map(({ otto }) => otto.work.right.toFixed(6))).size).toBe(1);
    expect(greens[0]!.diesel.work.right).toBeGreaterThan(greens[1]!.diesel.work.right);
    expect(greens[1]!.diesel.work.right).toBeGreaterThan(greens[2]!.diesel.work.right);
    // Otto'nun duvarı ise ısıyla yükselir, Diesel'in çatısı uzar.
    expect(greens[0]!.otto.heat.top - greens[2]!.otto.heat.top).toBeGreaterThan(80);
    expect(greens[2]!.diesel.heat.right - greens[0]!.diesel.heat.right).toBeGreaterThan(25);
  });
});

describe('Otto-Diesel görünümü: kilit ve metin', () => {
  it('kilitliyken çevrim, cetvel, dolu çubuk ve sayı yok; boş eksenler ve adlar durur', () => {
    const { texts, shapes, heads } = draw(SHOWN, 330, true);
    expect(texts.map(({ text }) => text)).toEqual(['P (MPa)', '0', '2', '4', '6', '8', '10', 'v', 'Otto', 'Diesel', 'Verim']);
    expect(heads).toEqual([]);
    expect(shapes.some(({ color }) => [IN, OUT, WORK, WASH, INK].includes(color))).toBe(false);
    expect(readoutRows(solve(SHOWN), true).flatMap(({ otto, diesel }) => [otto, diesel]).every((value) => value === HIDDEN)).toBe(true);
    expect(stageLabel(solve(SHOWN), true)).not.toMatch(/\d|Otto|Diesel/);
    expect(plain(summaryText(solve(SHOWN), true))).toBe("Sıkıştırma oranı Otto'da 10, Diesel'de 10; alınan ısı 800 kJ/kg.");
  });

  it('tablo, tuval ve özet aynı değerleri söyler; özet her kontrolle değişir', () => {
    // Satır, adı ve simgesiyle birlikte: yer değiştiren iki ad değerlerinden kopar.
    const rows = readoutRows(solve(SHOWN), false).map(({ label, symbol, otto, diesel }) => [label, symbol, plain(otto), plain(diesel)]);
    expect(rows).toEqual([
      ['Sıkıştırma oranı', 'r', '10', '10'],
      ['Verim', 'η', '%60,2', '%53,1'],
      ['Net iş', 'w_net', '482 kJ/kg', '424 kJ/kg'],
      ['Atılan ısı', 'q_ç', '318 kJ/kg', '376 kJ/kg'],
      ['Sıkışan havanın sıcaklığı', 'T₂', '480 °C', '480 °C'],
      ['En yüksek basınç', 'P₃', '6,23 MPa', '2,51 MPa'],
      ['Kesme oranı', 'r_k', 'yok', '2,06'],
    ]);
    for (const width of [330, 640]) expect(draw(SHOWN, width).texts.map(({ text }) => text)).toEqual(expect.arrayContaining(['%60,2', '%53,1', 'Otto: 10 dilim', 'Diesel: 10 dilim']));
    const said = (p: OttoDieselParams) => plain(summaryText(solve(p), false));
    expect(said(SHOWN)).toBe("Sıkıştırma oranı Otto'da 10, Diesel'de 10; alınan ısı 800 kJ/kg. Verim Otto'da %60,2, Diesel'de %53,1; net iş Otto'da 482 kJ/kg, Diesel'de 424 kJ/kg.");
    for (const change of [{ ro: 11 }, { rd: 11 }, { q: 900 }]) expect(said({ ...SHOWN, ...change })).not.toBe(said(SHOWN));
    expect(plain(stageLabel(solve(SHOWN), false))).toContain('Otto dik bir duvarla 6,23 MPa basınca çıkıp sivri biter; Diesel 2,51 MPa basınçta düz bir çatıyla kesilir.');
  });

  it('lejant: ısı duvarda ve çatıda, iş alanda, dilim cetvelde, kesikli çizgi Diesel\'de', () => {
    expect(LEGEND.map(({ swatch, text }) => [swatch, text])).toEqual([
      ['in', "Alınan ısı q_g: Otto'da dik duvar, Diesel'de düz çatı"],
      ['work', 'Net iş w_net: siluetin alanı; çubuktaki payı verimdir'],
      ['out', 'Atılan ısı q_ç'],
      ['air', 'Cetvel: en büyük hacim r eşit dilimdir, hava ilkine sıkışır'],
      ['dashed', 'Kesikli çizgi Diesel, sürekli çizgi Otto'],
    ]);
  });
});
