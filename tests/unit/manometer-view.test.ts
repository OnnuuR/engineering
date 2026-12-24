import { describe, expect, it } from 'vitest';
import { computeLayout, gaugeAt, sceneOf, type Layout } from '@/components/sims/manometer/geometry';
import { placeLabels, type Placed } from '@/components/sims/manometer/labels';
import { START, advance, legsOf, whereabouts } from '@/components/sims/manometer/loop';
import { drawScene, type Diver } from '@/components/sims/manometer/renderer';
import { CONSTANTS, LEGEND, panelTexts, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/manometer/text';
import { BACKDROP, measureIn, overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import type { ManometerLiquid } from '@/lib/physics/manometer';
import { manometerSim, type ManometerParams } from '@/lib/sim/manometer.sim';
import { recordingCanvas, type DrawnShape, type Recording } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

type Point = readonly [number, number];
const RAD = Math.PI / 180;
const RHO = { water: 1000, oil: 800, mercury: 13600 } as const;
const LIQUIDS: ManometerLiquid[] = ['water', 'oil', 'mercury'];
const TILTS = Array.from({ length: 17 }, (_, i) => 10 + 5 * i);
const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.manometer!, width)));
/** 320, 360, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 px'lik pencere, 1280 */
const WIDTHS = [262, 302, 332, 420, 519, 520, 600, 760, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
/** Sıvıların çizimde ve lejantta beklenen renkleri */
const LIQUID = { water: '#6aa8ff', oil: '#d8a13a', mercury: '#9ba8bd' } as const;

const stateOf = (p: number, fluid: ManometerLiquid = 'water', tilt = 90, locked = false) => {
  const params: ManometerParams = { p, fluid, tilt };
  const q = manometerSim.solve({ ...params });
  return { params, q, scene: sceneOf(params, q, locked, sceneTexts(q)) };
};
type State = ReturnType<typeof stateOf>;
/** Elle [mm]: fark, iki yüzeyin ve çizginin yeri */
const hand = ({ p, fluid, tilt }: ManometerParams) => {
  const slope = Math.sin(tilt * RAD);
  const rise = (p * 1e6) / (RHO[fluid] * 9.81);
  const left = (400 * slope - rise) / (1 + slope);
  const right = left + rise;
  return { h: Math.abs(rise), left, right, low: Math.min(left, right), high: Math.max(left, right), slope, spills: rise > 400 * slope, readable: rise <= 400 * slope && (p >= 0 || left <= 400 * slope) };
};
/** Durağan kare; `at` verilirse o saniyede yürüyen dalgıçla, `labels` verilirse o yazılarla */
const draw = (l: Layout, { params, q, scene }: State, at?: number, labels?: Placed[]): Recording => {
  const { ctx, recording } = recordingCanvas();
  const legs = legsOf(scene);
  const walks = at !== undefined && !scene.locked && !scene.spills;
  const { s, pace } = walks ? whereabouts(advance(START, legs, at), legs, params.tilt) : { s: scene.at.rightEnd, pace: 'level' as const };
  const [value, note] = panelTexts(walks ? gaugeAt(scene, s) : (q.level as number), pace);
  const diver: Diver = { s, value, note };
  drawScene(ctx, l, scene, THEME, { labels: labels ?? placeLabels(l, scene, measureIn(ctx)), walker: walks ? diver : null, panel: scene.locked ? null : diver });
  return recording;
};

const strokes = (shapes: readonly DrawnShape[], color: string, width: number) => shapes.filter((s) => s.kind === 'stroke' && s.color === color && s.lineWidth === width);
const middle = (s: DrawnShape): Point => [(s.left + s.right) / 2, (s.top + s.bottom) / 2];
/** Bir noktanın kutuya ve kırık çizgiye uzaklığı [px] */
const toBox = ([x, y]: Point, { left, right, top, bottom }: Box): number => Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
const toPath = ([x, y]: Point, points: readonly Point[]): number =>
  Math.min(...points.slice(1).map(([bx, by], i) => {
    const [ax, ay] = points[i]!;
    const long = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = long === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / long));
    return Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay));
  }));
/** Eğim açısının çizilenleri: borunun ekseni, yay, köşeden sağa giden yatay çizgi */
const angleOf = (shapes: readonly DrawnShape[], l: Layout) => ({ axis: strokes(shapes, THEME.muted, l.bore + 2 * l.wall)[0]!.points, arc: strokes(shapes, THEME.muted, 1.5)[0], base: strokes(shapes, THEME.muted, 1)[0] });
/** Çizilenler, okuyarak: sıvı, iki yüzey, yatay çizgi, h ve L ölçüsü, dalgıçların göğsündeki noktalar */
function read({ shapes, texts }: Recording, l: Layout, fluid: ManometerLiquid) {
  const liquid = strokes(shapes, LIQUID[fluid], l.bore).map((s) => s.points as Point[]);
  const [bar] = strokes(shapes, THEME.elevation, l.compact ? 3 : 4);
  const [length] = strokes(shapes, THEME.dynamic, 2).filter((s) => s.points.length === 2);
  const divers = shapes.filter((s) => s.kind === 'fill' && s.color === THEME.mark);
  // Göstergedeki dalgıç resmi de aynı noktayı taşır; o sahnenin değil panelindir.
  const inside = (s: DrawnShape) => s.left > l.panel.left && s.right < l.panel.right && s.top > l.panel.top && s.bottom < l.panel.bottom;
  return {
    liquid,
    surfaces: strokes(shapes, THEME.text, 2).map(middle),
    line: strokes(shapes, THEME.staticPale, 1.75)[0],
    /** Kesikli hiza çizgileri */
    guides: shapes.filter((s) => s.kind === 'stroke' && s.dash.length > 0),
    bar,
    length: length?.points as [Point, Point] | undefined,
    divers: divers.filter((s) => !inside(s)).map((s) => ({ at: middle(s), alpha: s.alpha })),
    gauge: texts.filter((t) => t.left > l.panel.left && t.right < l.panel.right && t.top > l.panel.top && t.bottom < l.panel.bottom).map(({ text }) => text.replace(/\s/g, ' ')),
  };
}
const GRID = [-3, -2.2, -1.5, -1, -0.5, -0.1, 0, 0.1, 0.3, 0.6, 1, 1.5, 2, 2.5, 3].flatMap((p) => LIQUIDS.flatMap((fluid) => TILTS.map((tilt) => ({ p, fluid, tilt }))));

describe('manometrenin çizimi', () => {
  it('ölçek sabittir ve hiçbir kontrolle değişmez: iki yüzey her durumda elle bulunan yerdedir', () => {
    const wrong = new Set<string>();
    for (const width of [262, 332, 520, 842]) {
      const l = layoutFor(width);
      const [x0, y0] = l.pivot;
      const near = (found: Point | undefined, [x, y]: Point, where: string) => {
        if (!found || Math.hypot(found[0] - (x0 + x * l.scale), found[1] - (y0 - y * l.scale)) > 0.05) wrong.add(where);
      };
      for (const given of GRID) {
        const { left, right, slope, spills } = hand(given);
        if (spills) continue;
        const where = `${width} ${JSON.stringify(given)}`;
        const { liquid, surfaces } = read(draw(l, stateOf(given.p, given.fluid, given.tilt)), l, given.fluid);
        const [column] = liquid;
        const arm: Point = [(right / slope) * Math.cos(given.tilt * RAD), right];
        near(column?.at(-1), arm, `${where}: sağdaki yüzey`);
        near(surfaces[1], arm, `${where}: sağdaki yüzeyin çizgisi`);
        // Sol kol, yüzey dirseğin yayına inmedikçe açık kolun dibinden 90 mm soldadır; yayda yükseklik yine modelinkidir.
        const straight = left >= 45 * Math.tan((45 - given.tilt / 2) * RAD);
        if (straight) near(column?.[0], [-90, left], `${where}: soldaki yüzey`);
        if (Math.abs(y0 - column![0]![1] - left * l.scale) > 0.05 || column![0]![0] >= x0 - 45 * l.scale) wrong.add(`${where}: soldaki yükseklik`);
        // Boru iki uçta da sıvıdan uzundur: sıvı kolların dışına çizilmez.
        if (right / slope > 400 || left > 400) wrong.add(`${where}: kolun dışında`);
      }
    }
    expect([...wrong].slice(0, 10)).toEqual([]);
  });

  it('gaz havadan yüksek basınçtaysa soldaki yüzey, düşükse sağdaki alçaktadır; çizgi alçağın düzeyinde bir dalgıçtan öbürüne uzanır, iki ucu da sıvının içindedir', () => {
    const wrong = new Set<string>();
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      const [x0, y0] = l.pivot;
      for (const given of GRID) {
        const { low, slope, spills } = hand(given);
        if (spills) continue;
        const where = `${width} ${JSON.stringify(given)}`;
        const { line, guides, bar, liquid, divers, surfaces } = read(draw(l, stateOf(given.p, given.fluid, given.tilt)), l, given.fluid);
        // Ekranda y aşağı büyür: soldaki yüzeyin y'si büyükse o alçaktadır.
        if (given.p !== 0 && Math.sign(surfaces[0]![1] - surfaces[1]![1]) !== Math.sign(given.p)) wrong.add(`${where}: yön`);
        const level = y0 - low * l.scale;
        if (!line || Math.abs(line.top - line.bottom) > 1e-6 || Math.abs(line.top - level) > 0.05) wrong.add(`${where}: çizginin düzeyi`);
        const [first, second] = divers;
        if (divers.length !== 2 || divers.some(({ alpha }) => alpha !== 1)) wrong.add(`${where}: dalgıç sayısı`);
        if ([first, second].some((diver) => Math.abs(diver!.at[1] - level) > 0.05)) wrong.add(`${where}: dalgıçların düzeyi`);
        // Sağdaki dalgıç açık kolun ekseninde, soldaki çizginin başındadır.
        if (Math.abs(second!.at[0] - (x0 + (low / slope) * Math.cos(given.tilt * RAD) * l.scale)) > 0.05) wrong.add(`${where}: sağdaki dalgıç`);
        if (Math.abs(first!.at[0] - line!.left) > 0.05 || first!.at[0] >= x0 - 45 * l.scale) wrong.add(`${where}: soldaki dalgıç`);
        // Çizgi sağdaki dalgıçta biter: iki ucu da borunun içinde, sıvıdadır. Dışarıda aynı düzeyde havanın basıncı vardır.
        if (Math.abs(line!.right - second!.at[0]) > 0.05) wrong.add(`${where}: çizginin sağ ucu`);
        for (const x of [line!.left, line!.right]) if (toPath([x, level], liquid[0]!) > l.bore / 2) wrong.add(`${where}: çizginin ucu sıvının dışında`);
        // h'nin çubuğu daha sağdaysa dibine dalgıçtan kesikli bir hiza çizgisi gider; değilse gitmez.
        const [foot, ...more] = guides.filter((s) => Math.abs(s.top - level) < 0.05 && Math.abs(s.bottom - level) < 0.05);
        const beyond = bar !== undefined && bar.left > second!.at[0];
        if (more.length > 0 || (foot !== undefined) !== beyond) wrong.add(`${where}: hiza çizgisi`);
        else if (foot && (Math.abs(foot.left - second!.at[0]) > 0.05 || Math.abs(foot.right - bar!.left) > 0.05 || foot.lineWidth > 1)) wrong.add(`${where}: hiza çizgisinin uçları`);
      }
    }
    expect([...wrong].slice(0, 10)).toEqual([]);
  });

  it('çizginin iki ucunda, dalgıçların yanında aynı sayı yazar ve tablodakidir; h ile L çizildiği boydadır, okunabilen L her eğimde yazar', () => {
    const wrong = new Set<string>();
    let lengths = 0;
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      const [, y0] = l.pivot;
      for (const given of GRID) {
        const { h, low, high, slope, spills, readable } = hand(given);
        if (spills) continue;
        const where = `${width} ${JSON.stringify(given)}`;
        const state = stateOf(given.p, given.fluid, given.tilt);
        const recording = draw(l, state);
        const { bar, length, divers } = read(recording, l, given.fluid);
        const table = Object.fromEntries(readoutRows(state.q, false).map((row) => [row.id, row.value]));
        const level = `${Math.max(0, given.p).toFixed(1).replace('.', ',')}\u202fkPa`;
        // Aynı sayı iki kez yazar: biri soldaki dalgıcın solunda, öbürü sağdakine daha yakın.
        const [first, second] = divers.map(({ at }) => at) as [Point, Point];
        const readings = recording.texts.filter(({ text, top }) => text === level && top > l.tank.bottom);
        const nearer = readings.filter((t) => Math.abs((t.left + t.right) / 2 - second[0]) < Math.abs((t.left + t.right) / 2 - first[0]));
        if (table.level !== level || !readings.some((t) => t.right < first[0] && toBox(first, t) < 45) || nearer.length !== 1 || toBox(second, nearer[0]!) > 45) wrong.add(`${where}: iki uçtaki basınç`);
        if (given.p === 0) {
          if (bar || length) wrong.add(`${where}: fark yokken ölçü`);
          continue;
        }
        // h düşeydir: alçak yüzeyin düzeyinden yükseğinkine.
        if (!bar || Math.abs(bar.left - bar.right) > 1e-6 || Math.abs(bar.bottom - (y0 - low * l.scale)) > 0.05 || Math.abs(bar.top - (y0 - high * l.scale)) > 0.05) wrong.add(`${where}: h`);
        if (!recording.texts.some(({ text, color }) => text === `h ${table.h}` && color === THEME.elevation)) wrong.add(`${where}: h yazısı`);
        // L açık kola koşuttur ve h/sin θ boyundadır. Yazısı ok sığmayınca da kalır; dik kolda (L = h) ve ölçülemezken yoktur.
        const long = (h / slope) * l.scale;
        const measured = readable && given.tilt < 90;
        const written = recording.texts.filter(({ text }) => text.startsWith('L '));
        if (written.length !== Number(measured) || written.some(({ text, color }) => text !== `L ${table.len}` || color !== THEME.dynamic)) wrong.add(`${where}: L yazısı`);
        if (length === undefined) {
          if (measured && long > 12.01) wrong.add(`${where}: L yok`);
          continue;
        }
        lengths++;
        const [[ax, ay], [bx, by]] = length;
        if (!readable || Math.abs(Math.hypot(bx - ax, by - ay) - long) > 0.05) wrong.add(`${where}: L'nin boyu`);
        if (Math.abs((ay - by) / long - slope) > 1e-3 || bx < ax) wrong.add(`${where}: L'nin yönü`);
      }
    }
    expect([...wrong].slice(0, 10)).toEqual([]);
    expect(lengths).toBeGreaterThan(500);
  });

  it('θ yayı yataydan yukarı, açık kola dek açılır; yazısı yanındadır ve kaydırıcının değeridir', () => {
    const wrong = new Set<string>();
    let [drawn, tilted] = [0, 0];
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const given of GRID) {
        if (hand(given).spills) continue;
        const where = `${width} ${JSON.stringify(given)}`;
        const { shapes, texts } = draw(l, stateOf(given.p, given.fluid, given.tilt));
        const { axis, arc, base } = angleOf(shapes, l);
        const names = texts.filter(({ text }) => /[θ°]/u.test(text));
        tilted += Number(given.tilt < 90);
        // Yay, yatay çizgisi ve yazısı ya birlikte vardır ya hiç yoktur; dik kolda yoktur.
        if (!arc || !base || names.length !== 1 || given.tilt === 90) {
          if (arc || base || names.length > 0) wrong.add(`${where}: eksik ya da fazla`);
          continue;
        }
        drawn++;
        const [[ax, ay], [bx, by]] = axis.slice(-2) as unknown as [Point, Point];
        const [[cx, cy], [dx, dy]] = base.points as unknown as [Point, Point];
        // Köşe kolun alt çeperindedir, çizgi oradan sağa yatay gider.
        const lean = Math.atan2(ay - by, bx - ax);
        if (Math.abs((cx - ax) * Math.sin(lean) + (cy - ay) * Math.cos(lean) - l.bore / 2 - l.wall) > 0.05 || Math.abs(cy - dy) > 1e-6 || dx <= cx) wrong.add(`${where}: köşe`);
        // Yayın noktalarının köşeden görülen açısı 0'dan başlar, hep büyür, çizilen kolun eğiminde biter.
        const turns = (arc.points as Point[]).map(([x, y]) => Math.atan2(cy - y, x - cx) / RAD);
        if (Math.abs(turns[0]!) > 0.01 || turns.some((turn, i) => i > 0 && turn <= turns[i - 1]!)) wrong.add(`${where}: yayın yönü`);
        if (Math.abs(turns.at(-1)! - lean / RAD) > 0.01 || Math.abs(lean / RAD - given.tilt) > 0.01) wrong.add(`${where}: yayın açısı`);
        const [name] = names;
        if (name!.text !== `θ ${given.tilt}°` || Math.min(...(arc.points as Point[]).map((point) => toBox(point, name!))) > 40) wrong.add(`${where}: "${name!.text}"`);
      }
    }
    expect([...wrong].slice(0, 10)).toEqual([]);
    // Yazı yer bulamazsa yay da düşer; bu seyrektir.
    expect(drawn / tilted).toBeGreaterThan(0.95);
  });

  it('ana etki telefonda: gösteride iki yüzeyin arası 390 px’te 100, 320 px’te 70 pikselden çok açılır', () => {
    const gap = (width: number, p: number, fluid: ManometerLiquid = 'water') => {
      const l = layoutFor(width);
      const { surfaces } = read(draw(l, stateOf(p, fluid)), l, fluid);
      return surfaces[0]![1] - surfaces[1]![1];
    };
    expect([gap(332, 0), gap(262, 0)]).toEqual([expect.closeTo(0, 9), expect.closeTo(0, 9)]);
    expect(gap(332, 2)).toBeGreaterThan(100);
    expect(gap(262, 2)).toBeGreaterThan(70);
    // Aynı basınçta cıvanın farkı suyunkinin 13,6'da biridir.
    expect(gap(332, 2) / gap(332, 2, 'mercury')).toBeCloseTo(13.6, 6);
  });

  it('yürüyen dalgıcın göstergesi bulunduğu yerin basıncıdır: inerken büyür, çıkarken küçülür, çizginin iki ucunda aynıdır, yüzeyde sıfır', () => {
    const wrong = new Set<string>();
    for (const width of [332, 520, 842]) {
      const l = layoutFor(width);
      const [x0, y0] = l.pivot;
      for (const [p, fluid, tilt] of [[2, 'water', 90], [-1.5, 'water', 90], [0.5, 'water', 10], [2, 'mercury', 45], [0, 'oil', 90], [-2, 'oil', 60]] as const) {
        const given = { p, fluid, tilt };
        const { left, right, low } = hand(given);
        const state = stateOf(p, fluid, tilt);
        const where = `${width} ${JSON.stringify(given)}`;
        const seen: Array<{ x: number; height: number; onLeft: boolean; value: number; note: string }> = [];
        for (let t = 0; t < 14; t += 0.05) {
          const { divers, gauge } = read(draw(l, state, t), l, fluid);
          // İki eş soluk bekler, yürüyen tam görünür.
          const [walker, ...others] = divers.filter(({ alpha }) => alpha === 1);
          if (!walker || others.length > 0 || divers.length !== 3) { wrong.add(`${where}: dalgıçlar`); break; }
          const value = Number(gauge.find((text) => /kPa$/.test(text))!.replace(' kPa', '').replace(',', '.').replace('−', '-'));
          seen.push({ x: (walker.at[0] - x0) / l.scale, height: (y0 - walker.at[1]) / l.scale, onLeft: walker.at[0] < x0 - 45 * l.scale, value, note: gauge.at(-1)! });
        }
        for (const [i, { x, height, onLeft, value, note }] of seen.entries()) {
          // Elle: gazda p; sıvıda soldaki yüzeyden inilen yükseklik kadar fazlası; sağdaki yüzeyde 0.
          const expected = onLeft && height >= left ? p : height >= right - 0.01 && !onLeft ? 0 : p + (RHO[fluid] * 9.81 * (left - height)) / 1e6;
          if (Math.abs(value - expected) > 0.0501) wrong.add(`${where}: ${height.toFixed(1)} mm'de ${value}, beklenen ${expected.toFixed(2)}`);
          const before = seen[i - 1];
          // Yürüyüş kesintisizdir: yirmide bir saniyede en çok 14 mm; yalnızca tur bitince tanka döner.
          if (before && !(before.note === 'açık yüzey: sıfır' && note === 'gazda: değişmiyor') && Math.hypot(x - before.x, height - before.height) > 14) wrong.add(`${where}: sıçradı`);
          if (!before || Math.abs(before.height - height) < 1e-6 || before.note !== note) continue;
          if (note === 'iniyor: artıyor' && !(height < before.height && value >= before.value)) wrong.add(`${where}: inerken`);
          if (note === 'çıkıyor: azalıyor' && !(height > before.height && value <= before.value)) wrong.add(`${where}: çıkarken`);
          if (note === 'gazda: değişmiyor' && value !== before.value) wrong.add(`${where}: gazda`);
        }
        // Yürüyüş tanktan başlar: önce gaz, sonra çizginin sol ucu, sağ ucu ve açık yüzey.
        const firsts = [seen.findIndex(({ note }) => note === 'gazda: değişmiyor'), seen.findIndex(({ note, onLeft }) => note === 'çizgide basınç eşit' && onLeft), seen.findIndex(({ note, onLeft }) => note === 'çizgide basınç eşit' && !onLeft), seen.findIndex(({ note }) => note === 'açık yüzey: sıfır')];
        if (firsts[0] !== 0 || firsts.some((at, i) => i > 0 && at <= firsts[i - 1]!)) wrong.add(`${where}: sıra ${firsts.join(' ')}`);
        const stops = seen.filter(({ note }) => note === 'çizgide basınç eşit');
        if (!stops.some(({ onLeft }) => onLeft) || !stops.some(({ onLeft }) => !onLeft)) wrong.add(`${where}: iki uçta da durmuyor`);
        if (new Set(stops.map(({ value }) => value)).size !== 1 || stops.some(({ height }) => Math.abs(height - low) > 0.1)) wrong.add(`${where}: uçların basıncı`);
        const open = seen.filter(({ note }) => note === 'açık yüzey: sıfır');
        if (open.length === 0 || open.some(({ value, height }) => value !== 0 || Math.abs(height - right) > 0.1)) wrong.add(`${where}: açık yüzey`);
        for (const note of ['iniyor: artıyor', 'çıkıyor: azalıyor', ...(p > -3 ? ['gazda: değişmiyor'] : [])]) if (!seen.some((entry) => entry.note === note)) wrong.add(`${where}: "${note}" yok`);
      }
    }
    expect([...wrong].slice(0, 10)).toEqual([]);
  });

  it('yürüyüş kare hızına bağlı değildir ve başa döner; kontrol oynayınca dalgıç aynı bacakta kalır', () => {
    const { scene } = stateOf(2);
    const legs = legsOf(scene);
    let small = START;
    for (let i = 0; i < 300; i++) small = advance(small, legs, 0.02);
    const big = advance(START, legs, 6);
    expect(small.leg).toBe(big.leg);
    expect(small.done).toBeCloseTo(big.done, 6);
    // Bir tur 14 saniyeden kısadır; tur bitince baştaki bacağa döner.
    let turn = 0;
    for (let walk = START, last = 0; walk.leg >= last; turn += 0.05) [last, walk] = [walk.leg, advance(walk, legs, 0.05)];
    expect(turn).toBeGreaterThan(6);
    expect(turn).toBeLessThan(14);
    const other = legsOf(stateOf(-1, 'oil', 30).scene);
    expect(whereabouts(big, other, 30).s).toBeGreaterThanOrEqual(other[big.leg]!.from);
    expect(whereabouts(big, other, 30).s).toBeLessThanOrEqual(other[big.leg]!.to);
    expect(advance(START, legs, 0)).toEqual(START);
  });

  it('sıvı taşarken sol kol boş, açık kol ağzına dek doludur; çizgi, ölçü ve dalgıç yoktur, nedeni yazar', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      const state = stateOf(2, 'water', 30);
      const recording = draw(l, state, 3);
      const { liquid, line, bar, length, divers, gauge } = read(recording, l, 'water');
      expect([line, bar, length, divers], String(width)).toEqual([undefined, undefined, undefined, []]);
      const [from, to] = [liquid[0]![0]!, liquid[0]!.at(-1)!];
      // Sıvı dirseğin en altından açık kolun ucuna uzanır.
      expect([(l.pivot[1] - from[1]) / l.scale, (l.pivot[1] - to[1]) / l.scale]).toEqual([expect.closeTo(-19.02, 1), expect.closeTo(200, 6)]);
      expect((to[0] - l.pivot[0]) / l.scale).toBeCloseTo(400 * Math.cos(30 * RAD), 6);
      expect(recording.texts.find(({ text }) => text === 'sıvı taşıyor')?.color).toBe(THEME.warn);
      expect(gauge.slice(-2)).toEqual(['—', 'sıvı taşıyor: okuma yok']);
      expect(recording.texts.some(({ text }) => /mm/.test(text))).toBe(false);
    }
  });

  it('kilitliyken yalnızca düzenek çizilir: basınç, çizgi, ölçü, dalgıç ve gösterge yoktur', () => {
    for (const width of [262, 332, 842]) {
      for (const p of [0, 2]) {
        const l = layoutFor(width);
        const recording = draw(l, stateOf(p, 'water', 90, true), 3);
        const { line, bar, length, divers } = read(recording, l, 'water');
        expect([line, bar, length, divers]).toEqual([undefined, undefined, undefined, []]);
        expect(recording.texts.map(({ text }) => text)).toEqual(['gaz tankı', 'hava']);
      }
    }
  });

  it('renkler lejantınkilerdir: sıvılar, çizgi, h ve L', () => {
    const l = layoutFor(332);
    expect(LEGEND.map(({ swatch }) => swatch)).toEqual(['water', 'oil', 'mercury', 'level', 'height', 'length']);
    for (const fluid of LIQUIDS) {
      const recording = draw(l, stateOf(0.5, fluid, 45));
      const { liquid } = read(recording, l, fluid);
      expect(liquid, fluid).toHaveLength(1);
      expect(strokes(recording.shapes, BACKDROP, l.bore)).toHaveLength(1);
      const ink = (start: string) => recording.texts.find(({ text }) => text.startsWith(start))?.color;
      expect([ink('0,5'), ink('h '), ink('L '), ink('p ')], fluid).toEqual([THEME.staticPale, THEME.elevation, THEME.dynamic, THEME.staticPale]);
    }
  });
});

describe('tuval yazıları', () => {
  it('hiçbir durumda birbirine, boruya, tanka, göstergeye ve ölçülere binmez, tuvalden taşmaz; zorunlu yazılar hep yazılır', () => {
    const failures = new Set<string>();
    const measures = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;
    /** Kalın çizginin eksenindeki noktalar, iki pikselde bir */
    const samples = (points: readonly Point[]): Point[] =>
      points.slice(1).flatMap((to, i) => {
        const from = points[i]!;
        const parts = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 2));
        return Array.from({ length: parts + 1 }, (_, k): Point => [from[0] + ((to[0] - from[0]) * k) / parts, from[1] + ((to[1] - from[1]) * k) / parts]);
      });
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const states = GRID.filter(({ p, tilt }) => width === 262 || (width === 842 && tilt % 10 === 0) || (tilt % 20 === 10 && [-3, -1, -0.1, 0.1, 0.6, 2].includes(p)));
      for (const given of states) for (const locked of given.p === 0 && given.fluid === 'water' ? [false, true] : [false]) {
        const state = stateOf(given.p, given.fluid, given.tilt, locked);
        const { scene } = state;
        const { readable } = hand(given);
        for (const [name, measure] of measures) {
          const labels = placeLabels(l, scene, measure);
          const recording = draw(l, state, undefined, labels);
          const { shapes } = recording;
          const { axis, arc, base } = angleOf(shapes, l);
          const wall = samples(axis);
          const marks = [
            ...strokes(shapes, THEME.staticPale, 1.75), ...strokes(shapes, THEME.elevation, l.compact ? 3 : 4), ...strokes(shapes, THEME.dynamic, 2),
            ...shapes.filter((s) => s.dash.length > 0), ...(arc && base ? [arc, base] : []),
          ].flatMap((s) => samples(s.points));
          const where = `${width} ${name} ${JSON.stringify(given)}${locked ? ' kilitli' : ''}`;
          const measured = given.p === 0 ? [] : given.tilt < 90 && readable ? ['h', 'length'] : ['h'];
          const needed = locked ? ['tank'] : scene.spills ? ['tank', 'p', 'spill'] : ['tank', 'p', 'left', 'right', ...measured];
          for (const id of needed) if (!labels.some((label) => label.id === id)) failures.add(`${where}: ${id} yok`);
          // İki basınç dalgıçların yanındadır; hiçbiri çizginin ötesine, havaya kaçmaz.
          read(recording, l, given.fluid).divers.forEach(({ at }, i) => {
            const label = labels.find(({ id }) => id === ['left', 'right'][i]);
            if (!label || toBox(at, label.box) > 45) failures.add(`${where}: ${i ? 'sağdaki' : 'soldaki'} basınç dalgıçtan uzak`);
          });
          labels.forEach((label, i) => {
            const { box, id } = label;
            if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
            for (const other of labels.slice(i + 1)) if (overlaps(box, other.box, 0)) failures.add(`${where}: ${id} ile ${other.id}`);
            if (id === 'tank' || id === 'p') {
              if (box.left < l.tank.left || box.right > l.tank.right || box.top < l.tank.top || box.bottom > l.tank.bottom) failures.add(`${where}: ${id} tankın dışında`);
              return;
            }
            if (overlaps(box, l.tank, 0) || (!locked && overlaps(box, l.panel, 0))) failures.add(`${where}: ${id} kutunun üstünde`);
            if (wall.some((point) => toBox(point, box) < l.bore / 2 + l.wall - 0.5)) failures.add(`${where}: ${id} borunun üstünde`);
            if (marks.some((point) => toBox(point, box) < 0.5)) failures.add(`${where}: ${id} bir ölçünün üstünde`);
          });
        }
      }
    }
    expect([...failures].slice(0, 20), `${failures.size} ihlal`).toEqual([]);
  });
});

describe('manometrenin metinleri', () => {
  const plain = (text: string) => text.replace(/\s/g, ' ');
  const table = (p: number, fluid: ManometerLiquid = 'water', tilt = 90, locked = false) => readoutRows(stateOf(p, fluid, tilt).q, locked).map((row) => plain(`${row.label} ${row.symbol}`.trim() + `: ${row.value}`));

  it('tablonun ilk dört satırı yürüyüşün hesabıdır: her durumda ekrandaki sayılar da sıfırda kapanır', () => {
    expect(table(2)).toEqual([
      'Tanktaki gazın basıncı p: 2,0 kPa',
      'Soldaki yüzeyden dibe inerken: +1,4 kPa',
      'Dipten sağdaki yüzeye çıkarken: −3,4 kPa',
      'Sağdaki yüzeyde, havada: 0,0 kPa',
      'Yatay çizginin iki ucunda: 2,0 kPa',
      'Yüzeylerin düşey farkı h: 203,9 mm',
      'Eğik kol boyunca uzunluk L: 203,9 mm',
      'Durum: Sağdaki yüzey yukarıda',
    ]);
    expect(table(-2, 'water', 20).slice(4)).toEqual(['Yatay çizginin iki ucunda: 0,0 kPa', 'Yüzeylerin düşey farkı h: 203,9 mm', 'Eğik kol boyunca uzunluk L: —', 'Durum: Soldaki yüzey, açık kolun ağzından da yukarıda']);
    expect(table(2, 'water', 30)).toEqual([
      'Tanktaki gazın basıncı p: 2,0 kPa',
      ...['Soldaki yüzeyden dibe inerken', 'Dipten sağdaki yüzeye çıkarken', 'Sağdaki yüzeyde, havada', 'Yatay çizginin iki ucunda', 'Yüzeylerin düşey farkı h', 'Eğik kol boyunca uzunluk L'].map((name) => `${name}: —`),
      'Durum: Sıvı açık uçtan taşıyor',
    ]);
    expect([table(0).at(-1), table(-1).at(-1)]).toEqual(['Durum: İki yüzey aynı düzeyde', 'Durum: Soldaki yüzey yukarıda']);
    expect(new Set(table(2, 'water', 90, true).map((row) => row.split(': ')[1]))).toEqual(new Set(['—']));
    const tenths = (text: string) => Math.round(Number(text.split(': ')[1]!.replace(' kPa', '').replace(',', '.').replace('−', '-').replace('+', '')) * 10);
    const open: string[] = [];
    for (let i = -30; i <= 30; i++) for (const fluid of LIQUIDS) for (const tilt of TILTS) {
      const rows = table(i / 10, fluid, tilt);
      if (rows.at(-1)!.includes('taşıyor')) continue;
      const [start, down, up, end] = rows.slice(0, 4).map(tenths) as [number, number, number, number];
      if (start + down + up !== end || end !== 0) open.push(`${i / 10} ${fluid} ${tilt}: ${rows.slice(0, 4).join(', ')}`);
    }
    expect(open).toEqual([]);
    // Notta yazan ölçülerle: 2 kPa'da soldaki yüzey 200 − 101,9 mm'dedir, dibe 45 mm daha inilir.
    expect(((200 - 1e6 / 9810 + 45) * 9.81) / 1000).toBeCloseTo(1.4, 1);
    expect(plain(CONSTANTS)).toBe('Basınçlar gösterge basıncıdır; gazın kendi sütunu ihmal edilir. Kollar 400 mm boyunda ve eş kesitlidir. Dik kolda, basınçlar eşitken her kolda 200 mm sıvı durur; dirsek bunun 45 mm altına iner. Eğik kolda ve dirsekte yüzey boruya dik çizilir; gerçekte yataydır, düzeyi borunun ortasından okunur.');
  });

  it('tuvalin metni beş durumda ve aralığın uçlarında doğrudur; basıncı eksi işaretiyle değil sözle söyler', () => {
    const say = (p: number, fluid: ManometerLiquid = 'water', tilt = 90, locked = false) => {
      const { q, params } = stateOf(p, fluid, tilt);
      return plain(stageLabel(q, params, locked));
    };
    const setup = (name: string, tilt: number) => `U borulu manometre: sol kolun ucunda gaz tankı, sağ kolun ucunda hava, içinde ${name}. Açık kolun eğimi ${tilt}°.`;
    expect(say(2)).toBe(`${setup('su', 90)} Gazın basıncı havanınkinden 2,0 kPa yüksek. Sağdaki yüzey soldakinden 203,9 mm yukarıda. Soldaki yüzeyin düzeyinde iki kolda da basınç 2,0 kPa.`);
    expect(say(0.2, 'oil', 10)).toBe(`${setup('yağ', 10)} Gazın basıncı havanınkinden 0,2 kPa yüksek. Sağdaki yüzey soldakinden 25,5 mm yukarıda. Aynı fark eğik kol boyunca 146,8 mm. Soldaki yüzeyin düzeyinde iki kolda da basınç 0,2 kPa.`);
    expect(say(-1.5)).toBe(`${setup('su', 90)} Gazın basıncı havanınkinden 1,5 kPa düşük. Soldaki yüzey sağdakinden 152,9 mm yukarıda. Sağdaki yüzeyin düzeyinde iki kolda da basınç 0,0 kPa.`);
    expect(say(-3, 'oil', 10)).toBe(`${setup('yağ', 10)} Gazın basıncı havanınkinden 3,0 kPa düşük. Soldaki yüzey sağdakinden 382,3 mm yukarıda. Soldaki yüzey açık kolun ağzından da yukarıda: fark kol boyunca ölçülemez. Sağdaki yüzeyin düzeyinde iki kolda da basınç 0,0 kPa.`);
    expect(say(0, 'mercury', 45)).toBe(`${setup('cıva', 45)} Gazın basıncı havanınkiyle aynı. İki yüzey aynı düzeyde, ikisinde de basınç 0,0 kPa.`);
    expect(say(3, 'oil', 10)).toBe(`${setup('yağ', 10)} Gazın basıncı havanınkinden 3,0 kPa yüksek. Bu basınç kolun ölçebileceğinden büyük: sıvı açık uçtan taşıyor, okuma yok.`);
    expect(say(0, 'water', 90, true)).toBe(`${setup('su', 90)} Basınçlar ve yüzeylerin farkı tahminden sonra çizilir.`);
    for (const p of [-3, -1, 0, 2]) expect(say(p)).not.toMatch(/−/);
  });

  it('özet üç kontrolle de değişir; kilitliyken yalnızca düzeneği söyler', () => {
    const say = (p: number, fluid: ManometerLiquid, tilt: number, locked = false) => {
      const { q, params } = stateOf(p, fluid, tilt);
      return plain(summaryText(q, params, locked));
    };
    expect(say(2, 'water', 90)).toBe('Manometrede su, açık kolun eğimi 90°, gazın basıncı havanınkinden 2,0 kPa yüksek. Sağdaki yüzey soldakinden 203,9 mm yukarıda. Soldaki yüzeyin düzeyinde iki kolda da basınç 2,0 kPa.');
    expect(new Set([say(2, 'water', 90), say(2.1, 'water', 90), say(2, 'oil', 90), say(2, 'water', 85)]).size).toBe(4);
    expect(say(2, 'water', 90, true)).not.toMatch(/kPa|mm|yüksek|düşük|yukarıda/);
  });
});
