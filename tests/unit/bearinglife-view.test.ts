import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/bearinglife/geometry';
import { labelBox, sceneLabels } from '@/components/sims/bearinglife/labels';
import { REST_TURNS, shownTurns } from '@/components/sims/bearinglife/loop';
import { LEGEND, drawScene } from '@/components/sims/bearinglife/renderer';
import { readoutRows, stageLabel, summaryText } from '@/components/sims/bearinglife/text';
import { overlaps, type Box, type Measure, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { bearinglifeSim, type BearinglifeParams } from '@/lib/sim/bearinglife.sim';
import { RecordedPath, recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.bearinglife!, width)));
/** 320, 360, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [260, 300, 330, 420, 519, 520, 600, 840];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const OPEN: BearinglifeParams = { load: 2.5, speed: 1440, elapsed: 20_000 };
const END: BearinglifeParams = { ...OPEN, load: 5 };
const solve = (params: BearinglifeParams) => bearinglifeSim.solve({ ...params });
const squash = (text: string) => text.replace(/\s+/g, ' ');

/** Bilyeler `Path2D` içinde yaydır; kayıt her yayı, dolanan noktalarıyla ayrı bir bilye olarak tutar. */
class ArcPath extends RecordedPath {
  arc(x: number, y: number, radius: number): void {
    this.points.push([x - radius, y - radius], [x + radius, y + radius]);
  }
}
beforeEach(() => vi.stubGlobal('Path2D', ArcPath));
afterEach(() => vi.unstubAllGlobals());

function draw(l: Layout, params: BearinglifeParams, { locked = false, turns = REST_TURNS, measure = dejavuMeasure as Measure } = {}) {
  const q = solve(params);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { locked, failed: q.failed as number, elapsed: params.elapsed, lifeHours: q.lifeHours as number, turns, labels: sceneLabels(l, q, locked, measure) }, THEME);
  return recording;
}
type Drawing = ReturnType<typeof draw>;
type Point = readonly [number, number];
const groups = (points: readonly Point[], size: number): Point[][] => Array.from({ length: points.length / size }, (_, i) => points.slice(i * size, (i + 1) * size));
const middle = (points: readonly Point[]): Point => [
  points.reduce((sum, [x]) => sum + x, 0) / points.length,
  points.reduce((sum, [, y]) => sum + y, 0) / points.length,
];
const spot = ([x, y]: Point) => `${x.toFixed(2)};${y.toFixed(2)}`;

/** Yalnızca çizimden okunanlar: bileziklerin, bilyelerin ve çarpıların merkezleri [px] */
function panelOf({ shapes }: Drawing) {
  const isRing = (shape: Drawing['shapes'][number]) => shape.kind === 'stroke' && shape.points.length > 0 && shape.points.length % 6 === 0;
  // Bir rulman iki bileziktir: dışın başlangıcı ve kutusu (3 nokta), sonra içinki.
  const rings = (color: string | RegExp) =>
    shapes.filter((shape) => isRing(shape) && (typeof color === 'string' ? shape.color === color : color.test(shape.color))).flatMap((shape) =>
      groups(shape.points, 6).map((points) => ({ at: spot(middle(points.slice(1, 3))), outer: (points[2]![0] - points[1]![0]) / 2, inner: (points[5]![0] - points[4]![0]) / 2 })),
    );
  const balls = shapes.filter((shape) => shape.kind === 'fill' && shape.color === THEME.text && shape.points.length % 21 === 0).flatMap((shape) => groups(shape.points, 21).map((points) => groups(points, 3).map((ball) => ball[0]!)));
  const crosses = shapes.filter((shape) => shape.kind === 'stroke' && shape.color === THEME.bad).flatMap((shape) => groups(shape.points, 4));
  return { working: rings(THEME.staticColor), stopped: rings(/ \/ /), balls, crosses };
}
/** Cetvel: zemin, geçen sürenin çubuğu, imlecin üçgeni, bayrağın direği (ya da okun gövdesi) ve flaması */
function rulerOf({ shapes }: Drawing) {
  const triangles = (color: string) => shapes.filter((shape) => shape.kind === 'fill' && shape.color === color && shape.points.length === 3);
  return {
    track: shapes.find((shape) => shape.kind === 'fillRect' && shape.color === THEME.border)!,
    bar: shapes.find((shape) => shape.kind === 'fillRect' && shape.color === THEME.text),
    cursor: triangles(THEME.text)[0]?.points,
    pennant: triangles(THEME.mark)[0]?.points,
    pole: shapes.find((shape) => shape.kind === 'stroke' && shape.color === THEME.mark)?.points,
  };
}

const LOADS = [2, 2.1, 2.2, 2.3, 2.5, 3, 4, 5, 7.5, 10];
const SPEEDS = [600, 1440, 1680, 3000];
const TIMES = Array.from({ length: 31 }, (_, i) => i * 1000);
const GRID = LOADS.flatMap((load) => SPEEDS.flatMap((speed) => TIMES.map((elapsed): BearinglifeParams => ({ load, speed, elapsed }))));

describe('panodaki rulmanlar', () => {
  it('her karede 100 ayrı rulman vardır: yorulmuş sayısı kadarı çarpılı, bilyesiz ve sönük; kalanı bilyeli', () => {
    const failures: string[] = [];
    for (const width of [260, 330, 840]) {
      const l = layoutFor(width);
      for (const params of [OPEN, END, { ...OPEN, elapsed: 0 }, { load: 10, speed: 3000, elapsed: 30_000 }, { ...OPEN, speed: 2880 }]) {
        const failed = solve(params).failed as number;
        const { working, stopped, balls, crosses } = panelOf(draw(l, params));
        const where = `${width} ${JSON.stringify(params)}`;
        if (crosses.length !== failed || stopped.length !== failed || working.length !== 100 - failed || balls.length !== 100 - failed) failures.push(`${where}: ${crosses.length} çarpı, ${balls.length} bilyeli`);
        if (new Set([...working, ...stopped].map(({ at }) => at)).size !== 100) failures.push(`${where}: üst üste rulman`);
        const same = (a: string[], b: string[]) => [...a].sort().join() === [...b].sort().join();
        if (!same(crosses.map((points) => spot(middle(points))), stopped.map(({ at }) => at))) failures.push(`${where}: çarpı başka yerde`);
        if (!same(balls.map((points) => spot(middle(points))), working.map(({ at }) => at))) failures.push(`${where}: bilyeler başka yerde`);
      }
    }
    expect(failures).toEqual([]);
    expect([OPEN, END].map((params) => panelOf(draw(layoutFor(330), params)).crosses.length)).toEqual([10, 91]);
  });

  it('sönme sırası sabittir: yük artınca yenileri eklenir, geri gelince aynı kare döner', () => {
    const l = layoutFor(330);
    const crossesAt = (load: number) => panelOf(draw(l, { ...OPEN, load })).crosses.map((points) => spot(middle(points)));
    let before: string[] = [];
    for (const load of [2, 2.5, 3, 3.5, 4, 4.5, 5, 6]) {
      const now = crossesAt(load);
      expect(now.length, String(load)).toBeGreaterThan(before.length);
      expect(before.filter((at) => !now.includes(at)), String(load)).toEqual([]);
      before = now;
    }
    expect(crossesAt(6)).toHaveLength(100);
    expect(draw(l, OPEN)).toEqual(draw(l, OPEN));
    // Sıra karışıktır: açılışın 10 çarpısı ne tek satırda ne tek sütundadır.
    const [xs, ys] = [0, 1].map((axis) => new Set(crossesAt(2.5).map((at) => at.split(';')[axis])));
    expect(Math.min(xs!.size, ys!.size)).toBeGreaterThanOrEqual(6);
  });

  it('telefonda 10 × 10, geniş ekranda 20 × 5 durur; rulmanlar ayrıktır, bilyeler iki bileziğin arasındadır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const { working, balls } = panelOf(draw(l, { ...OPEN, elapsed: 0 }));
      const places = working.map(({ at }) => at.split(';').map(Number) as [number, number]);
      const [columns, rows] = [new Set(places.map(([x]) => x)).size, new Set(places.map(([, y]) => y)).size];
      expect([columns, rows], String(width)).toEqual(width < 520 ? [10, 10] : [20, 5]);
      const { outer, inner } = working[0]!;
      const gap = Math.min(...places.slice(1).map(([x, y]) => Math.hypot(x - places[0]![0], y - places[0]![1])));
      expect(gap, String(width)).toBeGreaterThan(2 * outer + 1.5);
      expect(outer, String(width)).toBeGreaterThan(10);
      for (const [i, group] of balls.entries()) for (const [x, y] of group) {
        const radius = Math.hypot(x - places[i]![0], y - places[i]![1]);
        expect(radius).toBeGreaterThan(inner + 1.5);
        expect(radius).toBeLessThan(outer - 1.5);
      }
    }
  });

  it('dönüş: bilyeler iç bileziğin 0,4 katı hızla ve devir sayısıyla orantılı dolanır; yorulan dönmez', () => {
    const l = layoutFor(330);
    /** İlk çalışan rulmanın ilk bilyesinin açısı [tur] */
    const angle = (turns: number) => {
      const [group] = panelOf(draw(l, OPEN, { turns })).balls;
      const [cx, cy] = middle(group!);
      return Math.atan2(group![0]![1] - cy, group![0]![0] - cx) / (2 * Math.PI);
    };
    const turned = (turns: number) => (((angle(turns) - angle(0)) % 1) + 1) % 1;
    expect(turned(0.5)).toBeCloseTo(0.2, 6);
    expect(turned(1)).toBeCloseTo(0.4, 6);
    // Ekranda 1440 d/dk iki saniyede bir turdur; iki kat hız iki kat tur, süreyle de orantılı.
    expect(shownTurns(2, 1440)).toBeCloseTo(1, 12);
    expect(shownTurns(2, 2880)).toBeCloseTo(2, 12);
    expect(shownTurns(1, 600)).toBeCloseTo(600 / 60 / 48, 12);
    const [still, moved] = [panelOf(draw(l, END)), panelOf(draw(l, END, { turns: 0.3 }))];
    expect(moved.crosses).toEqual(still.crosses);
    expect(moved.stopped).toEqual(still.stopped);
    expect(moved.balls).not.toEqual(still.balls);
  });
});

describe('zaman cetveli', () => {
  it('bayrak L₁₀ ömründe, imleç geçen sürede durur; ölçek sabittir, bayrak çubuğun üstünden, imleç altından gösterir', () => {
    const failures: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const params of GRID) {
        const hours = solve(params).lifeHours as number;
        const { track, bar, cursor, pennant, pole } = rulerOf(draw(l, params));
        const at = (value: number) => track.left + ((track.right - track.left) * value) / 30_000;
        const where = `${width} ${JSON.stringify(params)}`;
        const now = cursor![0]![0];
        if (Math.abs(now - at(params.elapsed)) > 0.01 || Math.abs((bar?.right ?? track.left) - now) > 0.01) failures.push(`${where}: imleç`);
        // İmlecin tepesi çubuğa bakar, tabanı aşağıdadır.
        if (!(cursor![0]![1] > track.bottom && cursor![1]![1] > cursor![0]![1] && cursor![2]![1] > cursor![0]![1])) failures.push(`${where}: imleç ters`);
        // Flamanın ucu sağdadır ve tuvalin içindedir.
        if (!(pennant![1]![0] > pennant![0]![0] && pennant![1]![0] <= l.width && pennant![2]![1] < track.top)) failures.push(`${where}: flama`);
        if (hours <= 30_000) {
          if (Math.abs(pole![0]![0] - at(hours)) > 0.01 || pole![0]![0] !== pole![1]![0] || pole![0]![1] >= track.top || pole![1]![1] < track.bottom) failures.push(`${where}: direk`);
        } else if (pole![0]![1] !== pole![1]![1] || pole![1]![0] <= pole![0]![0] || Math.abs(pole![1]![0] - track.right) > 0.01) failures.push(`${where}: ok`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('yazılar kendi işaretindedir: "L₁₀" bayrağın üstünde, "şimdi" imlecin altında, bölmeler yerinde; kenarda yalnızca cetvele sığacak kadar kayar', () => {
    const failures: string[] = [];
    // Açılışta bayrak ile imleç aynı yerdedir: iki yazı yer değiştirse bunu ancak gösteri sonu ve öbür durumlar gösterir.
    const states = [END, ...TIMES.map((elapsed) => ({ ...END, elapsed })), ...LOADS.flatMap((load) => SPEEDS.map((speed) => ({ load, speed, elapsed: 20_000 })))];
    for (const width of WIDTHS) for (const params of states) {
      const l = layoutFor(width);
      const drawing = draw(l, params);
      const { track, cursor, pennant, pole } = rulerOf(drawing);
      const where = `${width} ${JSON.stringify(params)}`;
      const written = (start: string) => drawing.texts.find(({ text }) => squash(text).startsWith(start))!;
      const centre = ({ left, right }: Box) => (left + right) / 2;
      const off = (name: string, distance: number) => void (Math.abs(distance) > 0.01 && failures.push(`${where}: "${name}" ${distance.toFixed(1)} px uzakta`));
      const [flag, now] = [written('L₁₀: '), written('şimdi: ')];
      for (const [name, text, mark] of [['L₁₀', flag, pole![1]![0]], ['şimdi', now, cursor![0]![0]]] as const) {
        // Ortası işarette dursa cetvelden taşacak pay: yazı içeri yalnızca o kadar kayar.
        const half = dejavuMeasure(text.text, l.font, 700) / 2;
        off(name, centre(text) - mark - Math.max(track.left + half - mark, 0) + Math.max(mark + half - track.right, 0));
      }
      if (flag.bottom > pennant![0]![1] || now.top < cursor![1]![1]) failures.push(`${where}: yazı işaretinin yanlış yanında`);
      const step = (track.right - track.left) / 3;
      off('0 saat', written('0 saat').left - track.left);
      off('10.000', centre(written('10.000')) - track.left - step);
      off('20.000', centre(written('20.000')) - track.left - 2 * step);
      off('30.000', written('30.000').right - track.right);
    }
    expect(failures.slice(0, 12)).toEqual([]);
  });

  it('yük ya da hız artınca bayrak sola gider; ana etki 390 px telefonda 100 pikselden, 320 pikselde 80 pikselden büyük', () => {
    const poleX = (l: Layout, params: BearinglifeParams) => rulerOf(draw(l, params)).pole![0]![0];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const loads = [2.5, 3, 4, 5, 10].map((load) => poleX(l, { ...OPEN, load }));
      const speeds = [1440, 1680, 2160, 3000].map((speed) => poleX(l, { ...OPEN, speed }));
      for (const list of [loads, speeds]) expect(list.every((x, i) => i === 0 || x < list[i - 1]!), String(width)).toBe(true);
    }
    const run = (width: number) => poleX(layoutFor(width), OPEN) - poleX(layoutFor(width), END);
    expect(run(330)).toBeCloseTo((310 * 17_500) / 30_000, 6);
    expect(run(330)).toBeGreaterThan(100);
    expect(run(260)).toBeGreaterThan(80);
  });

  it('L₁₀ anında imleç bayrağın tam altındadır', () => {
    for (const params of [OPEN, { load: 5, speed: 1440, elapsed: 2500 }, { load: 2.5, speed: 2880, elapsed: 10_000 }]) {
      const { cursor, pole } = rulerOf(draw(layoutFor(330), params));
      expect(cursor![0]![0]).toBeCloseTo(pole![0]![0], 6);
    }
  });
});

describe('yazılar, renkler ve kilit', () => {
  it('yazılar birbirine, panoya, çubuğa, flamaya ve imlece binmez; tuvalden taşmaz', () => {
    const failures: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
        for (const locked of [false, true]) for (const params of locked ? [OPEN] : GRID) {
          const boxes = sceneLabels(l, solve(params), locked, measure).map((label) => [label.id, labelBox(label, measure)] as const);
          const where = `${width} ${name} ${locked ? 'kilitli' : JSON.stringify(params)}`;
          boxes.forEach(([id, box], i) => {
            if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.push(`${where}: ${id} taşıyor`);
            for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 2, 0)) failures.push(`${where}: ${id} ile ${other}`);
          });
        }
        // Engeller çizimden okunur; yerleri yazının genişliğine bağlı değildir.
        for (const params of [OPEN, END, { load: 2, speed: 600, elapsed: 30_000 }, { load: 10, speed: 3000, elapsed: 0 }]) {
          const drawing = draw(l, params, { measure });
          const { track, cursor, pennant } = rulerOf(drawing);
          const panel = drawing.shapes.filter((shape) => shape.points.length > 0 && shape.points.length % 6 === 0 && shape.kind === 'stroke');
          const boxOf = (points: readonly Point[]) => ({ left: Math.min(...points.map(([x]) => x)), right: Math.max(...points.map(([x]) => x)), top: Math.min(...points.map(([, y]) => y)), bottom: Math.max(...points.map(([, y]) => y)) });
          const obstacles = [...panel, track, boxOf(cursor!), boxOf(pennant!)];
          for (const text of sceneLabels(l, solve(params), false, measure)) if (obstacles.some((box) => overlaps(labelBox(text, measure), box, 0))) failures.push(`${width} ${name} ${JSON.stringify(params)}: ${text.id} çizimin üstünde`);
        }
      }
    }
    expect([...new Set(failures)].slice(0, 12)).toEqual([]);
  });

  it('canlı sayılar tablodakilerdir; yazı, çizim ve lejant aynı rengi taşır', () => {
    const drawing = draw(layoutFor(330), END);
    const inks = Object.fromEntries(drawing.texts.map(({ text, color }) => [squash(text), color]));
    expect(Object.keys(inks)).toEqual(['yorulmuş 91', 'çalışan 9', 'L₁₀: 2500 saat', 'şimdi: 20.000 saat', '0 saat', '10.000', '20.000', '30.000']);
    expect(readoutRows(solve(END), false).map(({ label, symbol, value }) => [label, symbol, squash(value)])).toEqual([
      ['Yük oranı', 'C/P', '6,0'],
      ['L₁₀ ömrü', '(devir)', '216 milyon devir'],
      ['L₁₀ ömrü', '(saat)', '2500 saat'],
      ['Milin attığı devir', '', '1728 milyon devir'],
      ['Yorulmuş rulman', '(beklenen)', '91'],
    ]);
    const { working, crosses } = panelOf(drawing);
    const { bar, pennant } = rulerOf(drawing);
    expect([working.length, crosses.length, bar !== undefined, pennant !== undefined]).toEqual([9, 91, true, true]);
    // Lejantın anahtarı -> tuvalin rengi -> görünümün stilindeki değişken
    const style = readFileSync(new URL('../../src/components/sims/bearinglife/BearinglifeView.svelte', import.meta.url), 'utf8');
    const variables = { running: ['--c-static', THEME.staticColor, 'çalışan 9'], failed: ['--bad', THEME.bad, 'yorulmuş 91'], flag: ['--c-mark', THEME.mark, 'L₁₀: 2500 saat'], now: ['--text', THEME.text, 'şimdi: 20.000 saat'] } as const;
    expect(LEGEND.map(({ swatch, text }) => [swatch, text])).toEqual([
      ['running', 'Çalışan rulman (dönüşü ağır çekim)'],
      ['failed', 'Yorulmuş rulman'],
      ['flag', 'L₁₀ bayrağı'],
      ['now', 'Geçen süre; ucunda imleç'],
    ]);
    for (const { swatch } of LEGEND) {
      const [variable, color, text] = variables[swatch];
      expect(inks[text], swatch).toBe(color);
      expect(style.replace(/\s+/g, ' '), swatch).toContain(`.swatch--${swatch} { background: var(${variable}); }`);
    }
  });

  it('kilitliyken pano sağlamdır; bayrak, imleç, geçen süre ve hiçbir okuma yoktur', () => {
    for (const width of [330, 840]) for (const params of [OPEN, END]) {
      const drawing = draw(layoutFor(width), params, { locked: true });
      const { working, stopped, crosses } = panelOf(drawing);
      expect([working.length, stopped.length, crosses.length]).toEqual([100, 0, 0]);
      const { bar, cursor, pennant, pole } = rulerOf(drawing);
      expect([bar, cursor, pennant, pole]).toEqual([undefined, undefined, undefined, undefined]);
      expect(drawing.texts.map(({ text }) => squash(text))).toEqual(['100 eş rulman', '0 saat', '10.000', '20.000', '30.000']);
      expect(readoutRows(solve(params), true).map(({ value }) => value)).toEqual(['—', '—', '—', '—', '—']);
      expect(stageLabel(solve(params), true)).toBe('100 eş rulmanlık pano ve altında 0 ile 30.000 saat arasını gösteren zaman cetveli. Yorulanlar, L₁₀ bayrağı ve imleç tahminden sonra çizilir.');
    }
    expect(squash(summaryText(solve(END), true))).toBe('Yük 5,0 kN, devir sayısı 1440 d/dk.');
  });

  it('ekran okuyucu metni uçlarda da doğrudur; özet her kontrolü söyler', () => {
    const scenery = '100 eş rulmanlık pano ve altında 0 ile 30.000 saat arasını gösteren zaman cetveli. ';
    const labelOf = (params: BearinglifeParams) => squash(stageLabel(solve(params), false)).replace(scenery, '');
    expect(labelOf(OPEN)).toBe('Panoda yorulmuş rulman 10, çalışan 90. İmleç 20.000 saat noktasında, L₁₀ bayrağı 20.000 saat noktasında.');
    expect(labelOf({ ...OPEN, elapsed: 0 })).toBe('Panoda 100 rulmanın hepsi çalışıyor. İmleç 0 saat noktasında, L₁₀ bayrağı 20.000 saat noktasında.');
    expect(labelOf({ load: 10, speed: 3000, elapsed: 30_000 })).toBe('Panoda 100 rulmanın hepsi yorulmuş. İmleç 30.000 saat noktasında, L₁₀ bayrağı 150 saat noktasında.');
    expect(labelOf({ load: 2, speed: 600, elapsed: 30_000 })).toBe('Panoda yorulmuş rulman 2, çalışan 98. İmleç 30.000 saat noktasında, L₁₀ bayrağı cetvele sığmıyor, 93.750 saat.');
    const summary = (params: BearinglifeParams) => squash(summaryText(solve(params), false));
    expect(summary(END)).toBe('Yük 5,0 kN, devir sayısı 1440 d/dk: L₁₀ ömrü 216 milyon devir, 2500 saat. 20.000 saat sonunda yorulmuş rulman 91, çalışan 9.');
    expect(summary({ ...END, elapsed: 0 })).toContain('0 saat sonunda 100 rulmanın hepsi çalışıyor.');
    expect(new Set([END, { ...END, load: 5.1 }, { ...END, speed: 1560 }, { ...END, elapsed: 19_500 }].map(summary)).size).toBe(4);
  });
});
