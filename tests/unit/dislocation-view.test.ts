import { describe, expect, it } from 'vitest';
import { computeLayout, movingRope } from '@/components/sims/dislocation/geometry';
import { WAITING, placeLabels } from '@/components/sims/dislocation/labels';
import { drawScene } from '@/components/sims/dislocation/renderer';
import { stage } from '@/components/sims/dislocation/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/dislocation/text';
import type { Box, Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { forest } from '@/lib/physics/dislocation';
import { dislocationSim, type DislocationParams } from '@/lib/sim/dislocation.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 260, 330, 584 ve 840: 320, 390, 1024 ve 1280 px'lik ekranlarda sahnenin gerçek genişliği; 840 x 422: 1280x800 */
const SIZES: Array<[width: number, height?: number]> = [[260], [330], [519], [520], [584, stage.min], [840, 422], [840]];
const layoutAt = (width: number, height = Math.floor(stageBoxHeight(stage, width))) => computeLayout(width, height);
const at = (density: number, stress: number): DislocationParams => ({ density, stress });
/** Açılış ve gösteri sonu */
const [OPEN, END] = [at(1000, 150), at(1, 150)];
const DENSITIES = Array.from({ length: 112 }, (_, i) => 1 + 9 * i);
const STRESSES = Array.from({ length: 41 }, (_, i) => 10 * i);
const solve = (p: DislocationParams) => dislocationSim.solve({ ...p });
const sceneOf = (p: DislocationParams, locked = false, sweep = 1) => sceneState(p, solve(p), locked, sweep);
const plain = (text: string) => text.replace(/\s/g, ' ');

/** Fiziğin bağımsız karşılığı, elle yazılmış sabitlerle [MPa, µm] */
const strengthOf = (density: number) => 25 + 0.3 * 3.06 * 46_000 * 0.256e-3 * Math.sqrt(density);
const radiusOf = (stress: number) => (46_000 * 0.256e-3) / (2 * ((stress - 25) / 3.06));

const THEME = { text: '#ffffff', muted: '#aaaaaa', border: '#333333', mark: '#ff00ff', loss: '#808080', dynamic: '#ff8800', elevation: '#00ff00' } as Theme;
const PAINT = 'rgb(255 0 255 / 0.24)';
const TRACE = 'rgb(255 0 255 / 0.4)';
type Pixel = readonly [x: number, y: number];

function draw(p: DislocationParams, { width = 330, height, locked = false, sweep = 1 }: { width?: number; height?: number; locked?: boolean; sweep?: number } = {}) {
  const { ctx, recording } = recordingCanvas();
  const labels = drawScene(ctx, layoutAt(width, height), sceneOf(p, locked, sweep), THEME);
  const { shapes } = recording;
  const strokes = (color: string) => shapes.filter((s) => s.kind === 'stroke' && s.color === color);
  const rects = (color: string) => shapes.filter((s) => s.kind === 'fillRect' && s.color === color);
  const pane = shapes.find((s) => s.kind === 'strokeRect' && s.color === THEME.border)!;
  // Ölçek çizimin kendisinden okunur: beyaz çubuk 200 nm'dir.
  const [scale] = rects(THEME.text);
  return {
    shapes, labels, pane,
    perUm: (scale!.right - scale!.left) / 0.2,
    texts: recording.texts.map(({ text, color }) => [plain(text), color] as const),
    trees: shapes.filter((s) => s.kind === 'fill' && s.color === THEME.loss).map((s): Pixel => [(s.points[0]![0] + s.points[1]![0]) / 2, (s.points[0]![1] + s.points[1]![1]) / 2]),
    // İp en son çizilen pembe çizgidir; oklar üç noktalıdır.
    rope: strokes(THEME.mark).at(-1)!,
    arrows: strokes(THEME.mark).slice(0, -1),
    traces: strokes(TRACE),
    paint: shapes.find((s) => s.kind === 'fill' && s.color === PAINT)!,
    stress: rects(THEME.dynamic)[0],
    strength: rects(THEME.elevation)[0],
    ticks: strokes(THEME.muted),
  };
}
/** Çizilen ipin `x`teki yüksekliği [px] */
const ropeY = ({ points }: DrawnShape, x: number): number => {
  const i = Math.max(1, points.findIndex(([px]) => px >= x));
  const [[x0, y0], [x1, y1]] = [points[i - 1]!, points[i]!];
  return x1 === x0 ? y1 : y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
};
const paintedShare = ({ rope, pane }: ReturnType<typeof draw>) => {
  const n = 200;
  const sum = Array.from({ length: n }, (_, i) => pane.bottom - ropeY(rope, pane.left + ((i + 0.5) * (pane.right - pane.left)) / n)).reduce((a, b) => a + b, 0);
  return sum / n / (pane.bottom - pane.top);
};

describe('dislokasyon görünümü: yerleşim', () => {
  it.each(SIZES)('yazılar birbirine, pencereye ve kenara binmez; çubuğun yazısı ya kendi renginin içinde ya ucunun sağındadır: %i px, boy %s', (width, height) => {
    const l = layoutAt(width, height);
    const touches = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const inside = (a: Box, b: Box) => a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom;
    const found = new Map<string, string>();
    const states = [...DENSITIES.flatMap((density) => [0, 150, 400].map((stress) => at(density, stress))), ...STRESSES.flatMap((stress) => [1, 271, 1000].map((density) => at(density, stress)))];
    const { pane, shapes } = draw(OPEN, { width, height });
    const scaleBox = shapes.find((s) => s.kind === 'fillRect' && s.color === 'rgb(12 19 36 / 0.85)')!;
    for (const p of states)
      for (const locked of p === states[0] ? [false, true] : [false])
        for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries()) {
          const labels = placeLabels(l, sceneOf(p, locked), measure);
          const where = `${p.density} km/mm³, ${p.stress} MPa${locked ? ', kilitli' : ''}`;
          const report = (what: string) => void found.set(`${m} ${what}`, where);
          for (const [i, a] of labels.entries()) {
            if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) report(`${a.id} tuvalin dışında`);
            for (const b of labels.slice(i + 1)) if (touches(a.box, b.box)) report(`${a.id} × ${b.id}`);
            // Ölçeğin yazısı pencerenin içindeki koyu kutudadır, öbürleri pencerenin dışında.
            if (a.id === 'scale' ? !inside(a.box, scaleBox) : touches(a.box, pane)) report(`${a.id} × pencere`);
          }
          if (locked) continue;
          for (const [id, value] of [['stress', p.stress], ['strength', strengthOf(p.density)]] as const) {
            const label = labels.find((entry) => entry.id === id)!;
            const bar = l[id];
            const end = bar.x + (bar.w * value) / 400;
            const own = label.tone === 'ink' ? label.box.left >= bar.x && label.box.right <= end + 0.1 : label.box.left >= end - 0.1;
            if (!own || label.box.top < bar.y || label.box.bottom > bar.y + bar.h) report(`${id} çubuğuna uymuyor`);
          }
        }
    expect([...found].slice(0, 12)).toEqual([]);
  }, 30_000);

  it('ölçekler hiçbir durumla değişmez; pencere ile çubuklar kutuyu doldurur', () => {
    for (const [width, height] of SIZES) {
      const first = draw(OPEN, { width, height });
      for (const p of [END, at(1, 0), at(1000, 400), at(271, 200)]) {
        const next = draw(p, { width, height });
        expect([next.perUm, next.pane.points, next.ticks.map((s) => s.points)]).toEqual([first.perUm, first.pane.points, first.ticks.map((s) => s.points)]);
      }
      const l = layoutAt(width, height);
      expect(first.pane.right - first.pane.left).toBeGreaterThan(l.width * 0.93);
      expect(first.pane.bottom - first.pane.top).toBeGreaterThan(l.height * 0.69);
      // Pencerenin boyu 1 µm orman ve altındaki dar şerittir.
      expect((first.pane.bottom - first.pane.top) / first.perUm).toBeCloseTo(1.05, 9);
    }
  });
});

describe('dislokasyon görünümü: orman ve ip', () => {
  it('çizilen ağaçların sayısı ve aralığı ölçeklidir: 1 µm²ye yoğunluk kadar ağaç düşer', () => {
    const wrong: string[] = [];
    for (const [width, height] of [[330], [840, 422]] as const)
      for (const density of [1, 10, 100, 271, 1000]) {
        const { trees, pane, perUm } = draw(at(density, 150), { width, height });
        const [left, bottom] = [pane.left, pane.bottom - 0.05 * perUm];
        for (let k = 0; (k + 1) * perUm <= pane.right - left; k++) {
          const own = trees.filter(([x, y]) => x >= left + k * perUm && x < left + (k + 1) * perUm && y <= bottom + 1e-6 && y > bottom - perUm);
          if (own.length !== density) wrong.push(`${width} px, ${density}: ${k}. karede ${own.length} ağaç`);
        }
      }
    expect(wrong).toEqual([]);
  });

  it('duran ip hiçbir ağacı geçmemiştir; ağaçtan ağaca ilerlediği yöne (yukarı) şişer ve yarıçapı G·b/2τ kadardır', () => {
    const wrong: string[] = [];
    let arcs = 0;
    for (const width of [330, 840])
      for (const density of [1, 10, 55, 136, 397, 1000])
        for (const stress of STRESSES.filter((value) => value > 25 && value <= strengthOf(density))) {
          const { trees, rope, paint, pane, perUm } = draw(at(density, stress), { width });
          const where = `${width} px, ${density} km/mm³, ${stress} MPa`;
          // Tuvalde aşağı artı yöndür: geçilmiş ağacın y'si ipinkinden büyük olurdu.
          if (trees.some(([x, y]) => y > ropeY(rope, x) + 0.05)) wrong.push(`${where}: geçilmiş ağaç`);
          // Boyalı bölgenin üst kenarı ipin kendisidir; oradan pencerenin alt kenarına iner.
          const edge = rope.points.every(([x, y], i) => paint.points[i]![0] === x && paint.points[i]![1] === y);
          if (!edge || Math.abs(paint.top - rope.top) > 1e-9 || Math.abs(paint.bottom - pane.bottom) > 1e-9) wrong.push(`${where}: boya ipin arkasında değil`);
          const held = trees.filter(([x, y]) => Math.abs(y - ropeY(rope, x)) < 0.01).sort((a, b) => a[0] - b[0]);
          for (const [i, [x1, y1]] of held.entries()) {
            const next = held[i + 1];
            if (!next || next[0] - x1 < 8) continue;
            const [x2, y2] = next;
            // Kirişin ortasından ipe, kirişe dik uzaklık (şişme payı); ip o noktada kirişin üstündedir.
            const chord = Math.hypot(x2 - x1, y2 - y1);
            const radius = radiusOf(stress) * perUm;
            const bulge = radius - Math.sqrt(radius ** 2 - chord ** 2 / 4);
            const [mx, my] = [(x1 + x2) / 2, (y1 + y2) / 2];
            const [nx, ny] = [(y2 - y1) / chord, -(x2 - x1) / chord];
            const gap = my + ny * bulge - ropeY(rope, mx + nx * bulge);
            arcs++;
            if (my - ropeY(rope, mx) <= 0 || Math.abs(gap) > 0.25) wrong.push(`${where}: yay ${i}, ${gap.toFixed(2)} px`);
          }
        }
    expect(arcs).toBeGreaterThan(500);
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('σ₀ aşılmadan ip düzdür ve ağaçlara varmaz; gerilme büyüdükçe en çok şiştiği yer yükselir', () => {
    for (const stress of [0, 10, 20]) {
      const { rope, trees, pane } = draw(at(136, stress));
      expect(rope.points).toHaveLength(2);
      expect(rope.top).toBe(rope.bottom);
      expect(rope.bottom).toBeLessThan(pane.bottom);
      expect(Math.max(...trees.map(([, y]) => y))).toBeLessThan(rope.top);
    }
    const mean = (stress: number) => paintedShare(draw(at(136, stress)));
    const rising = [30, 60, 90, 120, 150].map(mean);
    rising.slice(1).forEach((share, i) => expect(share).toBeGreaterThan(rising[i]!));
  });

  it('geçen ip aşağıdan yukarı yürür, arkasını boyar; sonunda pencerenin tepesindedir, izleri ve yukarı bakan okları kalır', () => {
    for (const p of [END, at(100, 150), at(1000, 400)]) {
      const shares = [0, 0.25, 0.5, 0.75, 1].map((sweep) => paintedShare(draw(p, { sweep })));
      shares.slice(1).forEach((share, i) => expect(share).toBeGreaterThan(shares[i]! + 0.15));
      expect(shares[0]).toBeLessThan(0.06);
      expect(shares[4]).toBeGreaterThan(0.98);
      const { arrows, traces, rope, pane } = draw(p);
      expect([arrows.length, traces.length]).toEqual([4, 4]);
      for (const { points } of arrows) {
        const [left, tip, right] = points.map(([, y]) => y) as [number, number, number];
        // Uç yukarıdadır: tuvalde y'si küçük
        expect(tip).toBeLessThan(Math.min(left, right) - 5);
      }
      expect(rope.bottom).toBeLessThan(pane.top + 12);
      for (const trace of traces) expect(trace.top).toBeGreaterThan(rope.bottom);
      expect(draw(p, { sweep: 0.5 }).traces).toHaveLength(2);
    }
    expect([draw(OPEN).arrows, draw(OPEN).traces]).toEqual([[], []]);
  });

  it('geçen ip üstünden geçtiği ağaca kısa süre takılır: ipin en geride kalan yeri ağacın üstündedir', () => {
    const l = layoutAt(330);
    const trees = forest(100, l.span);
    for (const [x, y] of trees.filter(([, height]) => height > 0.1 && height < 0.9)) {
      // Ağaçların aralığı 100 nm; ip ağacı 8 nm geçmiş.
      const front = y + 0.008;
      const dip = movingRope(l, trees, 100, front).reduce((low, point) => (point[1] < low[1] ? point : low));
      const [held] = trees.filter(([, height]) => height < front && height > front - 0.012).sort((a, b) => a[1] - b[1]);
      expect([dip[0], dip[1]], `${x}, ${y}`).toEqual([expect.closeTo(held![0] % l.span, 6), expect.closeTo(held![1], 6)]);
      expect(front - dip[1]).toBeGreaterThan(0.007);
    }
  });

  it('gösteri: 390 ve 320 px ekranda boyalı yer pencerenin yirmide birinden tamamına, dayanım çubuğu en az 200 piksel kısalır', () => {
    for (const [width, shrink] of [[330, 255], [260, 200]] as const) {
      const [before, after] = [draw(OPEN, { width }), draw(END, { width })];
      expect(paintedShare(before)).toBeLessThan(0.08);
      expect(paintedShare(after)).toBeGreaterThan(0.98);
      const length = ({ strength }: typeof before) => strength!.right - strength!.left;
      expect(length(before) - length(after)).toBeGreaterThan(shrink);
      expect([before.trees.length > 1000, after.trees.length]).toEqual([true, 1]);
    }
  });
});

describe('dislokasyon görünümü: çubuklar', () => {
  it('iki çubuk ortak eksende, değerleriyle orantılıdır; üstteki gerilme, alttaki dayanımdır; gerilme uzunsa ip geçer', () => {
    const wrong: string[] = [];
    for (const density of DENSITIES.filter((_, i) => i % 5 === 0 || i === 29 || i === 111))
      for (const stress of STRESSES) {
        const { stress: top, strength: under, ticks, rope, pane } = draw(at(density, stress));
        const where = `${density} km/mm³, ${stress} MPa`;
        const xs = ticks.map((s) => s.left).sort((a, b) => a - b);
        const perMpa = (xs.at(-1)! - xs[0]!) / 400;
        const read = (bar: DrawnShape) => (bar.right - bar.left) / perMpa;
        if (Math.abs(top!.left - xs[0]!) > 1e-9 || Math.abs(under!.left - xs[0]!) > 1e-9 || top!.bottom > under!.top) wrong.push(`${where}: yerleri`);
        if (Math.abs(read(top!) - stress) > 1e-6 || Math.abs(read(under!) - strengthOf(density)) > 0.0501) wrong.push(`${where}: ${read(top!)}, ${read(under!)}`);
        const passed = rope.bottom < pane.top + 20;
        if (passed !== read(top!) > read(under!) + 1e-6) wrong.push(`${where}: ip ${passed ? 'geçti' : 'durdu'}`);
      }
    expect(wrong.slice(0, 5)).toEqual([]);
  });
});

describe('dislokasyon görünümü: metin ve kilit', () => {
  it('tuvaldeki yazı, anlattığı şeyin rengindedir', () => {
    // Dar yazıda çubuğun yazısı içindedir ve koyudur; kısa çubukta sağdadır ve çubuğun rengindedir.
    const { texts } = draw(END, { width: 840 });
    expect(texts).toEqual(
      expect.arrayContaining([["1 mm³'te 1 km", THEME.text], ['kayma düzlemi, tepeden', THEME.muted], ['ip geçer', THEME.mark], ['σ = 150 MPa', '#0c1324'], ['σ_akma = 35,8 MPa', THEME.elevation], ['200 nm', THEME.text], ['400 MPa', THEME.muted]]),
    );
    expect(draw(at(1000, 30), { width: 840 }).texts).toEqual(expect.arrayContaining([['σ = 30 MPa', THEME.dynamic], ['σ_akma = 366,9 MPa', '#0c1324'], ['ip durur', THEME.mark]]));
  });

  it('tablo, tuval, özet ve ekran okuyucu adı her durumda aynı değerleri yazar', () => {
    const rowsOf = (p: DislocationParams) => readoutRows(solve(p), false).map(({ value }) => plain(value));
    expect(readoutRows(solve(OPEN), false).map(({ label, symbol }) => plain(`${label} ${symbol}`).trim())).toEqual([
      'Akma dayanımı σ_akma', 'İp', 'Ağaç aralığı 1/√ρ_d', 'Kusursuz kristalin dayanımına oranı',
    ]);
    expect(rowsOf(OPEN)).toEqual(['366,9 MPa', 'durur', '32 nm', '%7,82']);
    expect(rowsOf(END)).toEqual(['35,8 MPa', 'geçer', '1000 nm', '%0,76']);
    const wrong: string[] = [];
    for (const density of DENSITIES.filter((_, i) => i % 7 === 0))
      for (const stress of STRESSES) {
        const p = at(density, stress);
        const [strength, rope, spacing] = rowsOf(p) as [string, string, string];
        const where = `${density} km/mm³, ${stress} MPa`;
        if (strength !== `${strengthOf(density).toFixed(1).replace('.', ',')} MPa` || rope !== (stress > Number(strengthOf(density).toFixed(1)) ? 'geçer' : 'durur')) wrong.push(`${where}: ${strength} ${rope}`);
        const texts = draw(p, { width: 840 }).texts.map(([text]) => text);
        for (const text of [`1 mm³'te ${density} km`, `ip ${rope}`, `σ = ${stress} MPa`, `σ_akma = ${strength}`]) if (!texts.includes(text)) wrong.push(`${where}: tuvalde ${text} yok`);
        const [summary, label] = [summaryText(p, solve(p), false), stageLabel(p, solve(p), false)].map(plain) as [string, string];
        for (const text of [`1 mm³'te ${density} km`, `${stress} MPa`, `akma dayanımı ${strength}`, `ip ${rope}`]) if (!summary.includes(text) || !label.includes(text)) wrong.push(`${where}: ${text}`);
        if (!label.includes(`ağaç aralığı ${spacing}.`)) wrong.push(`${where}: ${label}`);
      }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('ekran okuyucu metinleri: açılış, gösteri sonu, itilmeyen ip ve özet', () => {
    const label = (p: DislocationParams, locked = false) => plain(stageLabel(p, solve(p), locked));
    expect(label(OPEN)).toBe("Kayma düzlemine tepeden bakış: 1 mm³'te 1000 km dislokasyon, ağaç aralığı 32 nm. Uygulanan gerilme 150 MPa, akma dayanımı 366,9 MPa: ip durur, ağaçlara takılı.");
    expect(label(END)).toBe("Kayma düzlemine tepeden bakış: 1 mm³'te 1 km dislokasyon, ağaç aralığı 1000 nm. Uygulanan gerilme 150 MPa, akma dayanımı 35,8 MPa: ip geçer, pencere baştan başa boyalı.");
    for (const stress of [0, 20]) expect(label(at(1, stress))).toMatch(/ip durur, ağaçlara varmadan düz yatıyor\.$/);
    expect(label(at(1, 30))).toMatch(/ip durur, ağaçlara takılı\.$/);
    expect(plain(summaryText(OPEN, solve(OPEN), false))).toBe("1 mm³'te 1000 km dislokasyon, gerilme 150 MPa: akma dayanımı 366,9 MPa, ip durur.");
  });

  it('kilitliyken yalnızca açılışın ormanı ve ipi çizilir: çubuk, değer ve hüküm yok', () => {
    const { texts, stress, strength, ticks, trees, rope, arrows } = draw(OPEN, { locked: true });
    expect([stress, strength, ticks.length, arrows.length]).toEqual([undefined, undefined, 0, 0]);
    expect(trees.length).toBeGreaterThan(1000);
    expect(rope.points.length).toBeGreaterThan(50);
    expect(texts.map(([text]) => text)).toEqual(['200 nm', 'kayma düzlemi, tepeden', ...WAITING]);
    expect(readoutRows(solve(OPEN), true).every(({ value }) => value === HIDDEN)).toBe(true);
    for (const text of [stageLabel(OPEN, solve(OPEN), true), summaryText(OPEN, solve(OPEN), true)]) {
      expect(text).not.toMatch(/\d|yumuşa|sertleş/iu);
      expect(text).toMatch(/tahminden sonra/);
    }
  });
});
