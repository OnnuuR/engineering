import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/torsion/geometry';
import { labelBox, placeLabels, type Label } from '@/components/sims/torsion/labels';
import { drawScene, ringColors, ringSwatch } from '@/components/sims/torsion/renderer';
import { LEGEND, readoutRows, sceneTexts, stageLabel } from '@/components/sims/torsion/text';
import { overlaps, type Box, type Measure, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { shaftOf, torsionSim, type TorsionParams } from '@/lib/sim/torsion.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
/** 262: 320 px telefon; 302: 360 px; 332: 390 px; 519/520: eşiğin iki yanı; 600: 1024 px; 842: 1280 px */
const WIDTHS = [262, 302, 332, 519, 520, 600, 842];
const layoutAt = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.torsion!, width)));
const RATIOS = Array.from({ length: 17 }, (_, i) => Math.round(i * 5) / 100);
const DIAMETERS = [40, 45, 50, 55, 60, 65, 70];
const STATES: TorsionParams[] = RATIOS.flatMap((k) => DIAMETERS.flatMap((d) => [0, 50, 600, 1000].map((torque) => ({ k, torque, d }))));
const OPEN: TorsionParams = { k: 0, torque: 600, d: 40 };
const END: TorsionParams = { ...OPEN, k: 0.5 };
const solve = (state: TorsionParams) => torsionSim.solve({ ...state });
const plain = (text: string) => text.replace(/\s/g, ' ');
const where = (l: Layout, state: TorsionParams) => `${l.width} ${JSON.stringify(state)}`;

const labelsOf = (l: Layout, state: TorsionParams, locked = false, measure: Measure = dejavuMeasure): Label[] =>
  placeLabels(l, sceneTexts(solve(state), locked), (state.k * state.d * l.metre) / 2000, measure);
function draw(l: Layout, state: TorsionParams, locked = false) {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { shaft: shaftOf(state), labels: labelsOf(l, state, locked), locked }, THEME);
  return recording;
}

// ---- Beklenen değerler elle: ürünün işlevlerinden bağımsız
/** Merkezden r [mm] uzaktaki kayma gerilmesi [MPa]: T·r/J, J = π·d⁴(1 − k⁴)/32 */
const stressAt = ({ k, torque, d }: TorsionParams, r: number) => (torque * 1000 * r) / ((Math.PI * d ** 4 * (1 - k ** 4)) / 32);
/** Dönme açısı [rad]: G = 80 000 MPa, L = 1000 mm */
const twist = ({ k, torque, d }: TorsionParams) => (torque * 1000 * 1000) / (80_000 * ((Math.PI * d ** 4 * (1 - k ** 4)) / 32));

// ---- Çizimi okuyan yardımcılar
type Shapes = readonly DrawnShape[];
type Point = readonly [number, number];
/** Dolu daireler: `arc` iki köşesiyle kaydedilir */
const discs = (shapes: Shapes) => shapes.filter((shape) => shape.kind === 'fill' && shape.points.length === 2).map((shape) => ({ x: (shape.left + shape.right) / 2, y: (shape.top + shape.bottom) / 2, r: (shape.right - shape.left) / 2, color: shape.color }));
interface Drawn {
  tail: Point;
  tip: Point;
  /** Üçgen ucun tabanının ortası: uç, gövdenin gittiği yöne bakmalı */
  neck: Point;
}
/** Bu renkteki oklar: gövde (iki noktalı çizgi) ve hemen ardından çizilen üçgen uç */
const arrowsIn = (shapes: Shapes, color: string): Drawn[] =>
  shapes.flatMap((shape, i): Drawn[] => {
    const shaft = shapes[i - 1];
    const [tip, a, b, ...rest] = shape.points;
    if (shape.kind !== 'fill' || !tip || !a || !b || rest.length > 0 || shape.color !== color || shaft?.kind !== 'stroke' || shaft.color !== color) return [];
    return [{ tail: shaft.points[0]!, tip, neck: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }];
  });
const strokes = (shapes: Shapes, color: string) => shapes.filter((shape) => shape.kind === 'stroke' && shape.color === color);
const bars = (shapes: Shapes, color: string) => shapes.filter((shape) => shape.kind === 'fillRect' && shape.color === color);
/** Milin gövdesi: geçişli dikdörtgen */
const bodyOf = (shapes: Shapes) => shapes.find((shape) => shape.kind === 'fillRect' && shape.color.startsWith('gradient'))!;
/** İki uçlu dikey beyaz çizgiler: %100 */
const hundreds = (shapes: Shapes) => strokes(shapes, THEME.text).filter((shape) => shape.points.length === 2 && shape.left === shape.right);

/** Çizgi parçası kutuya giriyor mu (kutu `pad` kadar büyütülür)? */
function enters([x0, y0]: Point, [x1, y1]: Point, box: Box, pad: number): boolean {
  let [from, to] = [0, 1];
  for (const [p, d, low, high] of [[x0, x1 - x0, box.left - pad, box.right + pad], [y0, y1 - y0, box.top - pad, box.bottom + pad]] as const) {
    if (d === 0) {
      if (p <= low || p >= high) return false;
      continue;
    }
    const [a, b] = [(low - p) / d, (high - p) / d];
    [from, to] = [Math.max(from, Math.min(a, b)), Math.min(to, Math.max(a, b))];
  }
  return from < to;
}

describe('burulma görünümü: yerleşim', () => {
  it('yazılar birbirine, kesite, göbeğe, mile, oklara ve çubuklara binmez; hiçbir şey tuvalden taşmaz', () => {
    const failures = new Set<string>();
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    for (const l of WIDTHS.map(layoutAt)) {
      for (const state of STATES.filter(({ torque }) => torque === 0 || torque === 1000 || torque === 600)) {
        for (const locked of state.k === 0 && state.torque === 600 ? [false, true] : [false]) {
          const { shapes } = draw(l, state, locked);
          const [round, plates] = [discs(shapes), shapes.filter((shape) => shape.kind === 'fillRect')];
          const lines: Array<{ shape: DrawnShape; points: readonly Point[] }> = [];
          for (const shape of shapes) {
            const pad = shape.kind === 'stroke' ? shape.lineWidth / 2 : 0;
            if (shape.left - pad < 0 || shape.right + pad > l.width || shape.top - pad < 0 || shape.bottom + pad > l.height) failures.add(`${where(l, state)}: ${shape.kind} ${shape.color} taşıyor`);
            // Daireler (iki köşeli kayıt) ayrıca denetlenir; yüzeyin silik boyuna çizgilerinin üstünde yazının halesi vardır.
            const circle = shape.points.length === 2 && (shape.kind === 'fill' || (shape.color === THEME.muted && Math.abs(shape.right - shape.left - (shape.bottom - shape.top)) < 1e-6));
            if (circle || shape.kind === 'fillRect' || shape.color === 'rgb(232 237 247 / 0.16)') continue;
            lines.push({ shape, points: shape.kind === 'fill' ? [...shape.points, shape.points[0]!] : shape.points });
          }
          for (const [name, measure] of measures) {
            const placed = labelsOf(l, state, locked, measure).map((label) => [label, labelBox(label, measure)] as const);
            placed.forEach(([label, box], i) => {
              const at = `${l.width} ${name} ${label.id}`;
              const fail = (what: string) => failures.add(`${at} ${what} (${JSON.stringify(state)})`);
              if (label.size < 12) fail('küçük');
              if (box.left < 2 || box.right > l.width - 2 || box.top < 2 || box.bottom > l.height - 2) fail('taşıyor');
              for (const [other, b] of placed.slice(i + 1)) if (overlaps(box, b, 2, 0)) fail(`ile ${other.id}`);
              for (const { x, y, r } of round) if (Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom)) < r) fail('dairenin üstünde');
              // φ milin gövdesindedir; boya çizgisine ve tork okuna binmediği çizgilerle denetlenir.
              if (label.id !== 'twist') for (const plate of plates) if (overlaps(box, plate, 0)) fail('dikdörtgenin üstünde');
              for (const { shape, points } of lines) {
                const half = shape.lineWidth / 2;
                if (overlaps(box, shape, half) && points.some((point, n) => n > 0 && enters(points[n - 1]!, point, box, half))) fail(`bir çizginin üstünde (${shape.color})`);
              }
            });
          }
        }
      }
    }
    expect([...failures].slice(0, 12)).toEqual([]);
  });

  it('ölçek durumla değişmez: çaplar, delik ve göbek aynı ölçekte; 390 px telefonda gösteri 40 pikselden geniş bir delik açar', () => {
    for (const l of WIDTHS.map(layoutAt)) {
      const scale = l.metre / 1000;
      for (const state of STATES.filter(({ torque }) => torque === 600)) {
        const { shapes } = draw(l, state);
        const [section, core] = [discs(shapes).filter(({ x }) => Math.abs(x - l.section[0]) < 1e-9), discs(shapes).filter(({ x }) => Math.abs(x - l.core[0]) < 1e-9)];
        expect(section[0]!.r, where(l, state)).toBeCloseTo((state.d / 2) * scale, 9);
        const body = bodyOf(shapes);
        expect(body.bottom - body.top, where(l, state)).toBeCloseTo(state.d * scale, 9);
        // Son dolu daire deliktir; çıkan göbeğin en büyük dairesi onunla aynı boydadır.
        if (state.k === 0) expect(core, where(l, state)).toEqual([]);
        else {
          expect(section.at(-1), where(l, state)).toMatchObject({ r: expect.closeTo((state.k * state.d * scale) / 2, 9), color: '#0c1324' });
          expect(Math.max(...core.map(({ r }) => r)), where(l, state)).toBeCloseTo((state.k * state.d * scale) / 2, 9);
        }
      }
    }
    const hole = (width: number) => 20 * (layoutAt(width).metre / 1000);
    expect(hole(332)).toBeGreaterThan(40);
    expect(hole(262)).toBeGreaterThan(36);
    // Gösteride kütle çubuğu telefonda 40 pikselden çok kısalır, gerilme çubuğu 10 pikselden çok uzar.
    const l = layoutAt(332);
    const lengths = (state: TorsionParams) => [THEME.loss, THEME.dynamic].map((color) => bars(draw(l, state).shapes, color).map((bar) => bar.right - bar.left)[0]!);
    const [before, after] = [lengths(OPEN), lengths(END)];
    expect(before[0]! - after[0]!).toBeGreaterThan(40);
    expect(after[1]! - before[1]!).toBeGreaterThan(10);
  });
});

describe('burulma görünümü: çizimin anlamı', () => {
  it('kayma okları çizilenden: tepede sola, dipte sağa bakar (saat yönünün tersi), boyları yarıçapla ve gerilmeyle orantılıdır; delikte ok yoktur', () => {
    for (const l of [262, 332, 842].map(layoutAt)) {
      const [cx, cy] = l.section;
      const scale = l.metre / 1000;
      // Bir MPa'nın boyu tek bir durumdan okunur, bütün durumlarda aynıdır.
      const reference = arrowsIn(draw(l, { k: 0.8, torque: 1000, d: 40 }).shapes, THEME.dynamic)[0]!;
      const unit = Math.abs(reference.tip[0] - reference.tail[0]) / stressAt({ k: 0.8, torque: 1000, d: 40 }, 20);
      for (const state of STATES) {
        const { shapes } = draw(l, state);
        const arrows = arrowsIn(shapes, THEME.dynamic);
        const radii = [0.25, 0.5, 0.75, 1].filter((x) => x >= state.k - 1e-9).map((x) => (x * state.d) / 2);
        // Yarım pikselden kısa ok çizilmez.
        const expected = [-1, 1].flatMap((side) => radii.map((r) => ({ side, r, length: unit * stressAt(state, r) }))).filter(({ length }) => length >= 0.5);
        expect(arrows, where(l, state)).toHaveLength(expected.length);
        arrows.forEach(({ tail, tip, neck }, i) => {
          const { side, r, length } = expected[i]!;
          expect(tail[0]).toBeCloseTo(cx, 9);
          expect(tail[1], where(l, state)).toBeCloseTo(cy + side * r * scale, 9);
          expect(tip[1]).toBeCloseTo(tail[1], 9);
          // Ekranda y aşağıdır: tepede (side −1) ok sola, dipte sağa bakar; uç da aynı yöndedir.
          expect(tip[0] - tail[0], where(l, state)).toBeCloseTo(side * length, 6);
          expect(Math.sign(tip[0] - neck[0])).toBe(side);
        });
        // Dağılımın ince çizgisi iç yüzeydeki gerilmeden dış yüzeydekine gider: yüzeydeki okun ucunda biter.
        const profiles = strokes(shapes, 'rgb(255 157 77 / 0.7)');
        expect(profiles, where(l, state)).toHaveLength(state.torque === 0 ? 0 : 2);
        profiles.forEach(({ points }, i) => {
          const side = i === 0 ? -1 : 1;
          [(state.k * state.d) / 2, state.d / 2].forEach((r, n) => {
            expect(points[n]![0] - cx, where(l, state)).toBeCloseTo(side * unit * stressAt(state, r), 6);
            expect(points[n]![1] - cy, where(l, state)).toBeCloseTo(side * r * scale, 6);
          });
        });
        // Göbeğin yolu: kesikli ok kesitin kenarından göbeğe bakar.
        for (const { tail, tip, neck } of arrowsIn(shapes, THEME.muted)) {
          expect([tail[0] > cx, tip[0] > neck[0], tip[0] < l.core[0]], where(l, state)).toEqual([true, true, true]);
        }
      }
      expect(arrowsIn(draw(l, END).shapes, THEME.muted)).toHaveLength(1);
      expect(arrowsIn(draw(l, OPEN).shapes, THEME.muted)).toEqual([]);
      // En uzun ok, en büyük milin kapladığı karenin içinde kalır.
      expect(Math.abs(reference.tip[0] - cx)).toBeLessThan(35 * scale);
    }
  });

  it('halkaların mavisi dolu milde taşıdıkları payla orantılıdır, içten dışa artar; göbek kendi halkalarını götürür', () => {
    /** Çeliğin renginden maviye karışım oranı, üç kanaldan */
    const blend = (color: string) => {
      const channels = (hex: string) => hex.replace('#', '').match(/../g)!.map((part) => Number.parseInt(part, 16));
      const [from, to, seen] = [channels(THEME.border), channels(THEME.staticColor), color.match(/\d+/g)!.map(Number)];
      return from.reduce((sum, value, i) => sum + (seen[i]! - value) / (to[i]! - value), 0) / 3;
    };
    const shares = [0.4, 5.9, 25.4, 68.4];
    const colors = ringColors(THEME);
    colors.forEach((color, i) => expect(blend(color) / blend(colors[3]!), color).toBeCloseTo(shares[i]! / 68.4, 2));
    for (const l of [332, 842].map(layoutAt)) {
      const seen = (state: TorsionParams, center: Point) => discs(draw(l, state).shapes).filter(({ x }) => Math.abs(x - center[0]) < 1e-9).map(({ r, color }) => [Math.round((r / (state.d * (l.metre / 2000))) * 100) / 100, color]);
      // Dıştan içe boyanır: her halka kendi dış sınırına kadardır.
      const solid = [[1, colors[3]], [0.75, colors[2]], [0.5, colors[1]], [0.25, colors[0]]];
      expect(seen(OPEN, l.section)).toEqual(solid);
      expect(seen(END, l.section)).toEqual([...solid, [0.5, '#0c1324']]);
      expect(seen(END, l.core)).toEqual([[0.5, colors[1]], [0.25, colors[0]]]);
      expect(seen({ ...OPEN, k: 0.8 }, l.core)).toEqual([[0.8, colors[3]], [0.75, colors[2]], [0.5, colors[1]], [0.25, colors[0]]]);
    }
    // Açıklama listesi aynı dört rengi aynı sırayla gösterir, payları sayıyla yazar.
    expect(ringSwatch(THEME)).toBe(`linear-gradient(90deg, ${colors.map((color, i) => `${color} ${25 * i}% ${25 * (i + 1)}%`).join(', ')})`);
    expect(LEGEND[0].text).toContain(`içten dışa ${shares.slice(0, 3).map((share) => `%${String(share).replace('.', ',')}`).join(', ')} ve %68,4`);
  });

  it('boya çizgisi duvarda eksende başlar, serbest uca doğru aşağı döner: dönme 10 kat; kesitteki ucu aynı yükseklikte ve soldadır', () => {
    for (const l of [262, 332, 842].map(layoutAt)) {
      const [cx, cy] = l.section;
      for (const state of STATES.filter(({ k }) => [0, 0.5, 0.8].includes(k))) {
        const { shapes } = draw(l, state);
        const pink = strokes(shapes, THEME.mark);
        const [line] = pink.filter((shape) => shape.points.length > 10);
        const [mark] = pink.filter((shape) => shape.points.length === 2);
        const radius = (state.d / 2) * (l.metre / 1000);
        const drop = radius * Math.sin(10 * twist(state));
        const [start, end] = [line!.points[0]!, line!.points.at(-1)!];
        expect(start, where(l, state)).toEqual([l.side.left, l.side.y]);
        expect(end[0]).toBeCloseTo(l.side.right, 9);
        // Ekranda aşağı artıdır.
        expect(end[1] - l.side.y, where(l, state)).toBeCloseTo(drop, 6);
        expect(line!.points.every(([, y], i) => i === 0 || y >= line!.points[i - 1]![1])).toBe(true);
        // Kesitte serbest uca dışarıdan bakılır: bakan yüz soldadır, saat yönünün tersine dönüş onu aşağı götürür.
        const rim = mark!.points[1]!;
        expect(rim[0], where(l, state)).toBeCloseTo(cx - radius * Math.cos(10 * twist(state)), 6);
        expect(rim[1] - cy, where(l, state)).toBeCloseTo(drop, 6);
        const inner = mark!.points[0]!;
        expect(Math.hypot(inner[0] - cx, inner[1] - cy)).toBeCloseTo(state.k * radius, 6);
      }
      expect(10 * twist({ k: 0.8, torque: 1000, d: 40 })).toBeLessThan(Math.PI / 2);
    }
    // Elle: 1,71° ekranda 17,1°'dir.
    expect((twist(OPEN) * 180) / Math.PI).toBeCloseTo(1.71, 2);
  });

  it('tork oku bakan yüzde aşağı iner; tork yokken ne ok ne gerilme vardır, boya çizgisi düzdür', () => {
    for (const l of [262, 332, 842].map(layoutAt)) {
      for (const state of STATES.filter(({ k }) => k === 0.5)) {
        const { shapes } = draw(l, state);
        const heads = arrowsIn(shapes, THEME.text);
        expect(heads, where(l, state)).toHaveLength(state.torque === 0 ? 0 : 1);
        if (state.torque === 0) {
          expect(shapes.filter(({ color }) => color.includes('255 157 77') || color === THEME.dynamic)).toEqual([]);
          continue;
        }
        const [{ tip, neck }] = heads as [Drawn];
        expect(tip[1] - neck[1], where(l, state)).toBeGreaterThan(5);
        expect(tip[1]).toBeGreaterThan(l.side.y);
        const arc = strokes(shapes, THEME.text).find((shape) => shape.points.length > 10)!;
        expect(arc.points[0]![1]).toBeLessThan(l.side.y - (state.d / 2) * (l.metre / 1000) * 0.9);
        // Ok milin bakan yüzünü sarar: ortası uçlarından soldadır.
        expect(Math.min(...arc.points.map(([x]) => x))).toBeLessThan(arc.points[0]![0] - 5);
      }
    }
  });

  it('çubuklar dolu milinkine göredir: gri olan kalan kütle, turuncu olan en büyük gerilme; %100 çizgisi hiç kıpırdamaz', () => {
    for (const l of WIDTHS.map(layoutAt)) {
      const places = new Set<string>();
      for (const state of STATES) {
        const { shapes } = draw(l, state);
        const lines = hundreds(shapes);
        expect(lines, where(l, state)).toHaveLength(2);
        const [mass] = bars(shapes, THEME.loss);
        const solid = lines[0]!.left - mass!.left;
        places.add(lines.map((shape) => shape.left.toFixed(6)).join());
        expect((mass!.right - mass!.left) / solid, where(l, state)).toBeCloseTo(1 - state.k ** 2, 9);
        const stress = bars(shapes, THEME.dynamic);
        expect(stress, where(l, state)).toHaveLength(state.torque === 0 ? 0 : 1);
        if (stress[0]) expect((stress[0].right - stress[0].left) / solid, where(l, state)).toBeCloseTo(1 / (1 - state.k ** 4), 9);
      }
      expect(places.size, String(l.width)).toBe(1);
    }
  });

  it('yazıların rengi anlattıkları şeyin rengidir, sayıları modelindir', () => {
    const l = layoutAt(332);
    const drawn = (state: TorsionParams) => Object.fromEntries(draw(l, state).texts.map(({ text, color }) => [plain(text), color]));
    expect(drawn(END)).toEqual({
      'kesit, Ø40 mm': THEME.muted,
      'T = 600 N·m': THEME.text,
      '1 m boyunda': THEME.muted,
      'çıkan göbek': THEME.muted,
      'kütle payı %25': THEME.loss,
      'tork payı %6,3': THEME.staticColor,
      'φ = 1,82°': THEME.mark,
      'kalan kütle %75 (7,40 kg)': THEME.loss,
      'en büyük kayma gerilmesi %107': THEME.dynamic,
      'aynı çapta dolu mil %100': THEME.muted,
    });
    expect(Object.keys(drawn(OPEN))).toEqual(expect.arrayContaining(['göbek yerinde', 'kalan kütle %100 (9,86 kg)', 'en büyük kayma gerilmesi %100', 'φ = 1,71°']));
    expect(Object.keys(drawn(OPEN)).filter((text) => text.includes('payı'))).toEqual([]);
    expect(Object.keys(drawn({ k: 0.8, torque: 0, d: 70 }))).toEqual(expect.arrayContaining(['tork payı %41', 'kalan kütle %36 (10,88 kg)', 'en büyük kayma gerilmesi 0,0 MPa', 'φ = 0,00°']));
  });

  it('kilitliyken yalnızca mil, tork ve boya çizgisi vardır: delik, göbek, halka payı, ok, çubuk ve sayı yoktur', () => {
    for (const l of WIDTHS.map(layoutAt)) {
      // Kilit altında oran sıfır değilse bile delik ele verilmez.
      for (const state of [OPEN, END]) {
        const { shapes, texts } = draw(l, state, true);
        expect(discs(shapes)).toEqual([{ x: expect.closeTo(l.section[0], 9), y: expect.closeTo(l.section[1], 9), r: expect.closeTo(20 * (l.metre / 1000), 9), color: THEME.border }]);
        expect(shapes.filter(({ color }) => color.includes('255 157 77') || [THEME.dynamic, THEME.loss].includes(color))).toEqual([]);
        expect(hundreds(shapes)).toEqual([]);
        expect(texts.map(({ text }) => plain(text)).filter((text) => !/^1 m( boyunda)?$/.test(text))).toEqual(['kesit, Ø40 mm', 'T = 600 N·m']);
      }
      expect(strokes(draw(l, OPEN, true).shapes, THEME.mark)).toHaveLength(1);
    }
  });
});

describe('burulma görünümü: metin', () => {
  it('tablo bu mili ve aynı çapta dolu mili yan yana yazar; kilitliyken ikisi de gizlidir', () => {
    const table = (state: TorsionParams, locked = false) => readoutRows(solve(state), locked).map((row) => [row.label, row.symbol, row.value, row.solid].map(plain).join('|'));
    expect(table(END)).toEqual([
      'En büyük kayma gerilmesi||50,9 MPa|47,7 MPa',
      'Dönme açısı|φ|1,82°|1,71°',
      'Kutupsal atalet momenti|J|23,6 cm⁴|25,1 cm⁴',
      'Kütle||7,40 kg|9,86 kg',
    ]);
    expect(table(END, true).every((row) => row.endsWith('|—|—'))).toBe(true);
  });

  it('özet her kontrolle değişir, çizimin söylediğini söyler; kilitliyken gerilme, dönme ve pay vermez', () => {
    const say = (state: TorsionParams, locked = false) => plain(stageLabel(solve(state), locked));
    expect(say(END)).toBe(
      '1 m boyunda çelik mil: dış çap 40 mm, iç çap 20 mm; tork 600 N·m. Kayma gerilmesi merkezden dışarı yarıçapla doğru orantılı büyür, yüzeyde 50,9 MPa olur. ' +
        'Mil boydan boya 1,82° döner. Çıkan göbeğin payı kütlede %25, torkta %6,3 idi. Aynı çapta dolu mile göre kalan kütle %75, en büyük kayma gerilmesi %107.',
    );
    expect(say(OPEN)).toMatch(/^1 m boyunda çelik mil: dış çap 40 mm, içi dolu; tork 600 N·m\. .* Kütle 9,86 kg\.$/);
    expect(say({ ...END, torque: 0 })).toContain('Tork yok: gerilme de dönme de sıfır.');
    expect(say({ ...END, torque: 0 })).not.toMatch(/en büyük|MPa/);
    expect(new Set([END, { ...END, k: 0.55 }, { ...END, torque: 650 }, { ...END, d: 45 }].map((state) => say(state))).size).toBe(4);
    expect(say(OPEN, true)).toBe('1 m boyunda çelik mil: dış çap 40 mm, içi dolu; tork 600 N·m. Gerilme, göbek ve çubuklar tahminden sonra çizilir.');
  });

  it('açıklama listesi: okun boyu gerilmeyle orantılıdır, çubuğunki dolu mile orandır; büyütme katı ve %100 çizginin anlamı', () => {
    expect(LEGEND.map(({ swatch }) => swatch)).toEqual(['rings', 'shear', 'twist', 'mass']);
    expect(LEGEND[1].text).toBe('Kayma gerilmesi: okun boyu gerilmeyle orantılı; çubuk, aynı dış çaplı dolu mile oranı');
    // Çizilenden: tork 600'den 1000 N·m'ye çıkınca yüzeydeki ok gerilmeyle birlikte uzar, turuncu çubuk yerinde kalır.
    const drawn = (state: TorsionParams) => {
      const { shapes } = draw(layoutAt(332), state);
      const [{ tail, tip }, bar] = [arrowsIn(shapes, THEME.dynamic).at(-1)!, bars(shapes, THEME.dynamic)[0]!];
      return { arrow: tip[0] - tail[0], bar: bar.right - bar.left };
    };
    const [solid, loaded] = [drawn(OPEN), drawn({ ...OPEN, torque: 1000 })];
    expect(loaded.arrow / solid.arrow).toBeCloseTo(1000 / 600, 9);
    expect(loaded.bar).toBeCloseTo(solid.bar, 9);
    // 50 mm'lik k = 0,6 mil daha az gerilir (28,1 < 47,7 MPa): oku kısa, çubuğu ise 1/(1 − k⁴) katıdır.
    const wide = drawn({ k: 0.6, torque: 600, d: 50 });
    expect(wide.arrow / solid.arrow).toBeCloseTo(28.1 / 47.7, 2);
    expect(wide.bar / solid.bar).toBeCloseTo(1 / (1 - 0.6 ** 4), 9);
    expect(LEGEND[2].text).toBe('Boya çizgisi: tork yokken düz; dönme çizimde 10 kat büyütülür');
    expect(LEGEND[3].text).toBe('Kalan kütle; iki çubukta da %100, aynı dış çaplı dolu mildir');
  });
});
