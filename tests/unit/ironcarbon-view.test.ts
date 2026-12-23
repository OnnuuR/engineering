import { describe, expect, it } from 'vitest';
import { BOX_FULL, C_FULL, carbonX, computeLayout, coreRadius, grainCentres, hatch, hexagon, tempY, type Pixel } from '@/components/sims/ironcarbon/geometry';
import { PART_GAP, collisions, placeLabels } from '@/components/sims/ironcarbon/labels';
import { LEGEND, drawScene } from '@/components/sims/ironcarbon/renderer';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/ironcarbon/text';
import { withAlpha, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { CEMENTITE_C } from '@/lib/physics/ironcarbon';
import { ironcarbonSim, type IroncarbonParams } from '@/lib/sim/ironcarbon.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutAt = (width: number) => computeLayout(width, stageBoxHeight(STAGES.ironcarbon!, width));
/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve 840: geniş ekran */
const WIDTHS = [262, 330, 519, 520, 640, 840];
const solve = (p: IroncarbonParams) => ironcarbonSim.solve({ ...p });
const sceneOf = (p: IroncarbonParams, locked = false) => sceneState(p, solve(p), locked);
const SHOWN: IroncarbonParams = { c: 0.4, t: 700 };
const grid: IroncarbonParams[] = [];
for (const t of [400, 480, 560, 640, 700, 726, 728, 740, 760, 780, 800, 830, 860, 890, 910, 912, 950, 1000]) for (let i = 0; i <= 107; i++) grid.push({ c: i / 50, t });
for (const c of [0.02, 0.4, 0.76, 1.2, 2.14]) for (let t = 400; t <= 1000; t += 6) grid.push({ c, t });
const scenes = grid.map((p) => [sceneOf(p), JSON.stringify(p)] as const);

const THEME = {
  text: '#ffffff', muted: '#aaaaaa', border: '#333333', surface: '#111111', staticColor: '#0000ff', dynamic: '#ff8800', elevation: '#00ff00', loss: '#888888', bad: '#ff0000',
} as Theme;
const [FERRITE, AUSTENITE, CEMENTITE] = ['#0000ff', '#ff8800', '#ffffff'];
function draw(p: IroncarbonParams, width = 330, locked = false) {
  const l = layoutAt(width);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const texts = recording.texts.map((entry) => ({ ...entry, text: entry.text.replace(/\s/g, ' ') }));
  /** Tahterevallinin iki kolu ve iki kutusu, soldan sağa; diyagramdaki bağ çizgisinin iki kolu */
  const arms = recording.shapes.filter(({ kind, lineWidth, color }) => kind === 'stroke' && lineWidth === 4 && color !== THEME.muted);
  const tie = recording.shapes.filter(({ kind, lineWidth }) => kind === 'stroke' && lineWidth === 3);
  const boxes = recording.shapes.filter(({ kind, bottom, left }) => kind === 'fillRect' && bottom === l.beam.y - 2 && left >= l.beam.left);
  const inMicro = recording.shapes.filter(({ points }) => points.every(([, y]) => y >= l.micro.y - l.micro.radius - 1) && points.length !== 3);
  return { l, texts, shapes: recording.shapes, arms, tie, boxes, inMicro };
}
const lengthOf = ({ points: [a, b] }: { points: Array<[number, number]> }) => Math.hypot(b![0] - a![0], b![1] - a![1]);
const areaOf = (points: readonly (readonly [number, number])[]) =>
  Math.abs(points.reduce((sum, [x, y], i) => { const [u, v] = points[(i + 1) % points.length]!; return sum + x * v - u * y; }, 0)) / 2;

describe('demir-karbon görünümü: yerleşim', () => {
  it.each(WIDTHS)('yazılar birbirine, sınırlara, noktaya, bağ çizgisine, tahterevalliye ve kenara binmez: %i px', (width) => {
    const found = new Map<string, string>();
    const l = layoutAt(width);
    for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries())
      // Kilitli sahne duruma bağlı değildir: bir kez.
      for (const [s, where] of [[null, 'kilitli'] as const, ...scenes]) for (const hit of collisions(l, s, placeLabels(l, s, measure))) found.set(`${m} ${hit}`, where);
    expect([...found].slice(0, 12)).toEqual([]);
  });

  it.each([262, 330, 519])('telefonda mikroyapının altındaki iki pay aynı satırda ve ayrı durur: %i px', (width) => {
    const l = layoutAt(width);
    const close = [dejavuMeasure, narrowMeasure, wideSpacingMeasure].flatMap((measure, m) =>
      scenes.filter(([s]) => {
        const [first, second] = placeLabels(l, s, measure).filter(({ id }) => id.startsWith('yapı'));
        return second && (second.y !== first!.y || second.box.left - first!.box.right < PART_GAP || first!.size < 11);
      }).map(([, where]) => `${m} ${where}`));
    expect(close.slice(0, 5)).toEqual([]);
  });

  it.each(WIDTHS)('diyagram ve mikroyapı tuvalin içinde; mikroyapı kutusu altıgen döşemenin tam bir tekrarı: %i px', (width) => {
    const l = layoutAt(width);
    expect(l.plot.h).toBeGreaterThan(150);
    expect(l.micro.y + l.micro.h).toBeLessThan(l.height - 14);
    expect(l.micro.x + l.micro.w).toBeLessThanOrEqual(l.width);
    // Kutunun alanı tam sayıda tanenin alanıdır.
    expect((l.micro.w * l.micro.h) / areaOf(hexagon([0, 0], l.micro.radius))).toBeCloseTo(l.micro.cols * l.micro.rows, 9);
    expect(l.micro.radius).toBeGreaterThan(24);
  });

  it('görünen alan oranı çekirdeğin payıdır (kutuda nokta sayarak)', () => {
    for (const width of [262, 840])
      for (const core of [0.1, 0.512, 0.926]) {
        const l = layoutAt(width);
        const polygons = grainCentres(l).map((centre) => hexagon(centre, coreRadius(l.micro.radius, core)));
        const inside = ([x, y]: Pixel) => polygons.some((points) => points.every(([x1, y1], i) => { const [x2, y2] = points[(i + 1) % 6]!; return (x2 - x1) * (y - y1) - (y2 - y1) * (x - x1) >= 0; }));
        let hits = 0;
        const n = 397;
        for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (inside([l.micro.x + ((i + 0.5) / n) * l.micro.w, l.micro.y + ((j + 0.5) / n) * l.micro.h])) hits++;
        expect(hits / n ** 2).toBeCloseTo(core, 1.9);
      }
  });
});

describe('demir-karbon görünümü: çizim ve metin', () => {
  it('kaldıraç: her kol KARŞI fazın rengindedir, boyu ve kutunun yüksekliği o fazın payıdır; dayanak büyük kutuya yakın', () => {
    for (const [p, left, right] of [[SHOWN, FERRITE, CEMENTITE], [{ c: 0.4, t: 728 }, FERRITE, AUSTENITE], [{ c: 0.16, t: 760 }, FERRITE, AUSTENITE], [{ c: 1.9, t: 740 }, AUSTENITE, CEMENTITE]] as const) {
      const { l, shapes, arms, boxes, tie } = draw(p);
      const q = solve(p) as Record<string, number>;
      const share: Record<string, number> = { [FERRITE!]: q.ferrite! / 100, [AUSTENITE!]: q.austenite! / 100, [CEMENTITE!]: q.cementite! / 100 };
      expect(arms.map(({ color }) => color)).toEqual([right, left]);
      expect(boxes.map(({ color }) => color)).toEqual([left, right]);
      const whole = l.beam.x2 - l.beam.x1;
      for (const arm of arms) expect(lengthOf(arm) / whole).toBeCloseTo(share[arm.color]!, 9);
      for (const box of boxes) expect((box.bottom - box.top) / BOX_FULL).toBeCloseTo(share[box.color]!, 9);
      // Ağır kutu dayanağa yakındır.
      const f = arms[0]!.points[1]![0];
      const [near, far] = f - l.beam.x1 < l.beam.x2 - f ? [boxes[0]!, boxes[1]!] : [boxes[1]!, boxes[0]!];
      expect(near.bottom - near.top).toBeGreaterThan(far.bottom - far.top);
      // Diyagramda aynı renkler, yatay ve aynı sırada; sementitin ucu sağ kenarda kesilir.
      expect(tie.map(({ color }) => color)).toEqual([right, left]);
      for (const part of tie) expect(part.points[0]![1]).toBeCloseTo(tempY(l, p.t), 9);
      expect(tie[1]!.points[1]![0]).toBeCloseTo(carbonX(l, Math.min(q.right!, C_FULL)), 9);
      expect(tie[0]!.points[1]![0]).toBeCloseTo(carbonX(l, p.c), 9);
      // Uç çizimin dışındaysa çizginin sonunda sağı gösteren ok vardır; açıklama listesi ve ekran okuyucu metni bunu söyler.
      const arrows = shapes.filter(({ kind, points, color }) => kind === 'fill' && points.length === 3 && color === CEMENTITE);
      const outside = q.right! > C_FULL;
      expect(arrows.map(({ points: [tip, ...back] }) => tip![1] === tempY(l, p.t) && back.every(([x]) => x < tip![0]))).toEqual(outside ? [true] : []);
      const label = stageLabel(p, solve(p), false).replace(/\s/g, ' ');
      expect(label.includes('; sementitin ucu %6,70 karbonda, çizimin dışında. Altındaki tahterevalli bütün çizgidir')).toBe(outside);
      expect(label).toContain('Altındaki tahterevalli bütün çizgidir, dayanağı alaşımın bileşiminde.');
    }
    expect(CEMENTITE_C).toBe(6.7);
    expect(LEGEND.find(({ swatch }) => swatch === 'arrow')!.text).toBe("Ok: sementitin ucu %6,70'te, çizimin dışında; alttaki tahterevalli bütün çizgidir");
  });

  it('sahnede aynı ad iki değer taşımaz: mikroyapıda perlitten önce ayrılan faz "ilk" diye yazılır', () => {
    const l = layoutAt(330);
    const twice = scenes.filter(([s]) => {
      const named = placeLabels(l, s, dejavuMeasure).flatMap(({ text }) => {
        const [, name, value] = /^(?:tek faz: )?(\D+) (%\d+,\d)$/u.exec(text.replace(/\s/g, ' ')) ?? [];
        return name ? [[name, value] as const] : [];
      });
      return named.length < 2 || named.some(([name, value]) => named.some(([other, second]) => other === name && second !== value));
    });
    expect(twice.map(([, where]) => where).slice(0, 5)).toEqual([]);
    // Tahterevallideki pay perlitin içindekini de sayar: 48,8 + 51,2 × 0,8895 = 94,3; 7,4 + 92,6 × 0,1105 = 17,6.
    const said = (p: IroncarbonParams) => draw(p).texts.map(({ text }) => text);
    expect(said(SHOWN)).toEqual(expect.arrayContaining(['ferrit %94,3', 'sementit %5,7', 'ilk ferrit %48,8', 'perlit %51,2']));
    expect(said({ c: 1.2, t: 726 })).toEqual(expect.arrayContaining(['ferrit %82,4', 'sementit %17,6', 'ilk sementit %7,4', 'perlit %92,6']));
    expect(LEGEND.find(({ swatch }) => swatch === 'first')!.text).toBe('İlk ferrit, ilk sementit: perlitten önce ayrılan; tahterevallideki pay perlitin içindekini de sayar');
  });

  it('tek fazlı bölgede kol ve kutu yok', () => {
    const { arms, boxes, tie, texts } = draw({ c: 0.76, t: 728 });
    expect([arms, boxes, tie]).toEqual([[], [], []]);
    expect(texts.map(({ text }) => text)).toEqual(expect.arrayContaining(['tek faz: östenit %100,0', 'bağ çizgisi yok', 'östenit']));
  });

  it('mikroyapı: %0,40 C\'de 727 °C geçilince çekirdekler östenitten çizgili perlite döner, boyları değişmez', () => {
    const [hot, cold] = [draw({ c: 0.4, t: 728 }), draw({ c: 0.4, t: 726 })];
    const cores = (scene: typeof hot, color: string) => scene.shapes.filter((shape) => shape.kind === 'fill' && shape.points.length === 6 && shape.color === color);
    const [austenite, pearlite] = [cores(hot, withAlpha(AUSTENITE!, 0.6)), cores(cold, withAlpha(FERRITE!, 0.6))];
    const grain = areaOf(hexagon([0, 0], hot.l.micro.radius));
    expect(austenite.length).toBe(grainCentres(hot.l).length);
    expect(pearlite.length).toBe(austenite.length);
    expect(areaOf(austenite[0]!.points) / grain).toBeCloseTo((solve({ c: 0.4, t: 728 }).austenite as number) / 100, 9);
    expect(areaOf(pearlite[0]!.points) / grain).toBeCloseTo((solve({ c: 0.4, t: 726 }).pearlite as number) / 100, 9);
    // Katmanlar yalnızca altta; kalınlığın aralığa oranı sementitin perlitteki payıdır (0,1105).
    const lamellae = ({ shapes, l }: typeof hot) => shapes.filter(({ kind, color, points }) => kind === 'stroke' && color === CEMENTITE && points[0]![1] > l.micro.y - l.micro.radius);
    expect(lamellae(hot)).toEqual([]);
    const lines = lamellae(cold);
    expect(lines.length).toBeGreaterThan(40);
    for (const { lineWidth } of lines) expect(lineWidth / 8).toBeCloseTo(0.738 / 6.678, 9);
  });

  it('mikroyapı: ötektoid üstünde taneleri ince bir sementit ağı sarar; ötektoidde ağ yok', () => {
    const shellOf = (p: IroncarbonParams) => {
      const { shapes, l } = draw(p);
      return shapes.filter(({ kind, points }) => kind === 'fillRect' && points[0]![0] === l.micro.x && points[0]![1] === l.micro.y).at(-1)!.color;
    };
    expect(shellOf({ c: 1.2, t: 726 })).toBe(CEMENTITE);
    expect(shellOf({ c: 1.2, t: 728 })).toBe(CEMENTITE);
    expect(shellOf({ c: 0.4, t: 726 })).toBe(withAlpha(FERRITE!, 0.6));
    expect(sceneOf({ c: 0.76, t: 726 })!.structure).toMatchObject({ core: 1, coreKind: 'perlit' });
    expect(sceneOf({ c: 0.76, t: 726 })!.parts.map(({ text }) => text.replace(/\s/g, ' '))).toEqual(['perlit %100,0']);
  });

  it('katman çizgileri tanenin içinde ve verilen aralıkta', () => {
    const polygon = hexagon([50, 50], 30);
    const lines = hatch(polygon, [50, 50], 0, 8);
    expect(lines.map(([[, y]]) => Math.round(y))).toEqual([22, 30, 38, 46, 54, 62, 70, 78]);
    for (const [[x1], [x2]] of lines) expect(Math.abs(x1 - x2)).toBeLessThanOrEqual(30 * Math.sqrt(3) + 1e-9);
  });

  it('kilitliyken nokta, bağ çizgisi, tahterevalli, perlit ve değer yok', () => {
    const { texts, arms, boxes, tie, shapes } = draw(SHOWN, 330, true);
    expect(texts.map(({ text }) => text)).toEqual(['°C', '1000', '727', '400', '0', '0,76', '2,14', '% C', 'γ', 'α+γ', 'γ+Fe₃C', 'α+Fe₃C', 'mikroyapı (şema)']);
    expect([arms, boxes, tie]).toEqual([[], [], []]);
    expect(shapes.some(({ color }) => color === CEMENTITE)).toBe(false);
    expect(readoutRows(SHOWN, solve(SHOWN), true).every(({ value }) => value === HIDDEN)).toBe(true);
    expect(stageLabel(SHOWN, solve(SHOWN), true)).not.toMatch(/\d|yarı/);
    expect(summaryText(SHOWN, solve(SHOWN), true)).not.toMatch(/perlit|ferrit|sementit/);
  });

  it('özet her kontrolle değişir; tablo değerleri', () => {
    const plain = (text: string) => text.replace(/\s/g, ' ');
    const said = (p: IroncarbonParams) => plain(summaryText(p, solve(p), false));
    for (const change of [{ c: 0.42 }, { t: 702 }]) expect(said({ ...SHOWN, ...change })).not.toBe(said(SHOWN));
    expect(said(SHOWN)).toBe('%0,40 karbon, 700 °C: ferrit %94,3, sementit %5,7. Yapının %51,2 kadarı perlit.');
    expect(said({ c: 0.4, t: 920 })).toBe('%0,40 karbon, 920 °C: östenit %100,0.');
    const rows = (p: IroncarbonParams) => readoutRows(p, solve(p), false).map(({ value }) => plain(value));
    expect(readoutRows(SHOWN, solve(SHOWN), false).map(({ label }) => label)).toEqual([
      'Kararlı fazlar', 'Çizginin uçlarında karbon', 'Ferritin payı', 'Östenitin payı', 'Sementitin payı', 'Perlitten önce ayrılan', 'Perlitin payı',
    ]);
    expect(rows(SHOWN)).toEqual(['ferrit + sementit', '%0,02 ve %6,70', '%94,3', '%0,0', '%5,7', 'ferrit %48,8', '%51,2']);
    expect(rows({ c: 1.2, t: 728 })).toEqual(['östenit + sementit', '%0,76 ve %6,70', '%0,0', '%92,6', '%7,4', 'sementit %7,4', '%0,0']);
    expect(rows({ c: 0.4, t: 920 })).toEqual(['östenit', 'çizgi yok', '%0,0', '%100,0', '%0,0', 'yok', '%0,0']);
  });
});
