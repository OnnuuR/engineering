import { describe, expect, it } from 'vitest';
import { computeLayout } from '@/components/sims/fatigue/geometry';
import { placeLabels } from '@/components/sims/fatigue/labels';
import { drawScene } from '@/components/sims/fatigue/renderer';
import { stage } from '@/components/sims/fatigue/stage';
import { HIDDEN, countText, readoutRows, sceneState, stageLabel, summaryText, timeText } from '@/components/sims/fatigue/text';
import type { Box, Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { cyclesToFailure } from '@/lib/physics/fatigue';
import { AMPLITUDE_RANGES, START, fatigueSim, type FatigueParams } from '@/lib/sim/fatigue.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 260, 330, 584 ve 840: 320, 390, 1024 ve 1280 px'lik ekranlarda sahnenin gerçek genişliği */
const WIDTHS = [260, 300, 330, 402, 519, 520, 584, 600, 720, 840];
const layoutAt = (width: number, height = Math.floor(stageBoxHeight(stage, width))) => computeLayout(width, height);
/** Kutunun oranından gelen boylar; geniş düzende pencere alçaksa sahne alt sınırına dek kısalır (1280x800'de 840 x 422). */
const SIZES: Array<[width: number, height?: number]> = [...WIDTHS.map((width): [number] => [width]), [584, stage.min], [840, stage.min], [840, 422]];
const steel = (amplitude: number): FatigueParams => ({ material: 'steel', amplitude });
const aluminium = (amplitude: number): FatigueParams => ({ material: 'aluminium', amplitude });
const solve = (p: FatigueParams) => fatigueSim.solve({ ...p });
const sceneOf = (p: FatigueParams, locked = false) => sceneState(p, solve(p), locked);
const plain = (text: string) => text.replace(/\s/g, ' ');
const grid = (['steel', 'aluminium'] as const).flatMap((material) => {
  const { min, max } = AMPLITUDE_RANGES[material];
  return Array.from({ length: max - min + 1 }, (_, i): FatigueParams => ({ material, amplitude: min + i }));
});

const THEME = { text: '#ffffff', muted: '#aaaaaa', staticColor: '#0000ff', dynamic: '#ff8800', bad: '#ff0000' } as Theme;
const FAINT_LINE = 'rgb(170 170 170 / 0.4)';
const OTHER_CURVE = 'rgb(170 170 170 / 0.75)';

function draw(p: FatigueParams, width = 330, locked = false, height?: number) {
  const l = layoutAt(width, height);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneOf(p, locked), THEME);
  const strokes = (color: string, lineWidth: number) => recording.shapes.filter((s) => s.kind === 'stroke' && s.color === color && s.lineWidth === lineWidth);
  const heads = (color: string) => recording.shapes.filter((s) => s.kind === 'fill' && s.color === color && s.points.length === 3);
  const sparks = (color: string) => recording.shapes.filter((s) => s.kind === 'fill' && s.color === color && s.points.length === 2).map((s) => [(s.left + s.right) / 2, (s.top + s.bottom) / 2]);
  /** Eksenlerin yeri çizimin kendisinden okunur: iki eksen çizgisi, 1,5 px, dört köşesiz */
  const [axes, strip] = recording.shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.muted && s.right - s.left > 100);
  return {
    texts: recording.texts.map(({ text, color }) => [plain(text), color] as const),
    shapes: recording.shapes, heads, sparks, strokes, axes: axes!, strip: strip!,
    now: strokes(THEME.dynamic, 4), first: strokes(THEME.staticColor, 3), curve: strokes(THEME.text, 2.5)[0], yields: strokes(THEME.bad, 1.5), faint: strokes(FAINT_LINE, 1), other: strokes(OTHER_CURVE, 1.5)[0],
  };
}
const length = (s: DrawnShape) => s.right - s.left;

describe('yorulma görünümü: yerleşim', () => {
  it.each(SIZES)('yazılar birbirine, eğrilere, fitillere, akma çizgisine ve kenara binmez: %i px, boy %s', (width, height) => {
    const l = layoutAt(width, height);
    const found = new Map<string, string>();
    const touches = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    for (const p of grid)
      for (const locked of p.amplitude === START.amplitude ? [false, true] : [false]) {
        // Engeller çizimin kaydındandır: ince fitiller ve kılavuz çizgileri dışında her çizgi ve dolgu.
        const obstacles = draw(p, width, locked, height).shapes.filter((s) => s.color !== FAINT_LINE && !(s.lineWidth === 1 && s.kind === 'stroke')).flatMap((s): Box[] => {
          if (s.kind === 'fill') return [s];
          const half = s.lineWidth / 2;
          return s.points.slice(1).flatMap(([x1, y1], i) => {
            const [x0, y0] = s.points[i]!;
            const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 3);
            return Array.from({ length: n + 1 }, (_, k): Box => {
              const [x, y] = [x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n];
              return { left: x - half, right: x + half, top: y - half, bottom: y + half };
            });
          });
        });
        for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries()) {
          const labels = placeLabels(l, sceneOf(p, locked), START, measure);
          for (const [i, a] of labels.entries()) {
            const where = `${JSON.stringify(p)}${locked ? ' kilitli' : ''}`;
            if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.set(`${m} ${a.id} tuvalin dışında`, where);
            for (const b of labels.slice(i + 1)) if (touches(a.box, b.box)) found.set(`${m} ${a.id} × ${b.id}`, where);
            for (const o of obstacles) if (touches(a.box, o)) found.set(`${m} ${a.id} × çizim`, where);
          }
        }
      }
    expect([...found].slice(0, 12)).toEqual([]);
  }, 20_000);

  it('eksenler hiçbir durumla değişmez; diyagram ve şerit kutuyu doldurur', () => {
    for (const width of WIDTHS) {
      const l = layoutAt(width);
      const start = draw(START, width);
      for (const p of [steel(200), steel(390), aluminium(95), aluminium(220)]) {
        const { axes, strip } = draw(p, width);
        expect([axes.points, strip.points]).toEqual([start.axes.points, start.strip.points]);
      }
      expect(length(start.axes)).toBe(length(start.strip));
      expect(length(start.axes)).toBeGreaterThan(l.width * 0.75);
      expect(start.axes.bottom - start.axes.top).toBeGreaterThan(l.height * 0.5);
    }
  });
});

describe('yorulma görünümü: çizim', () => {
  it('diyagramda fitilin yüksekliği genlikle, ucu ömrün logaritmasıyla orantılıdır; şeritte boyu ömrün kendisiyle', () => {
    const failures: string[] = [];
    for (const width of [260, 330, 840])
      for (const p of grid) {
        const { now, axes, strip } = draw(p, width);
        const [plot, bar] = now as [DrawnShape, DrawnShape];
        const cycles = cyclesToFailure(p.material, p.amplitude);
        const height = ((axes.bottom - plot.top) / (axes.bottom - axes.top)) * 420;
        if (Math.abs(height - p.amplitude) > 1e-6) failures.push(`${JSON.stringify(p)} yükseklik ${height}`);
        // 10⁴-10⁹: beş onluk; 600 bin çevrim: bütün şerit.
        const [log, linear] = [(length(plot) / length(axes)) * 5 + 4, (length(bar) / length(strip)) * 600_000];
        if (Math.abs(log - Math.min(9, Math.log10(cycles))) > 1e-6) failures.push(`${JSON.stringify(p)} log ${log}`);
        if (Math.abs(linear - Math.min(600_000, cycles)) > 1e-3) failures.push(`${JSON.stringify(p)} doğrusal ${linear}`);
        if (plot.left !== axes.left || bar.left !== strip.left) failures.push(`${JSON.stringify(p)} başlangıç`);
      }
    expect(failures.slice(0, 5)).toEqual([]);
  });

  it('gösteri: logaritmik eksende küçük kalan fark doğrusal şeritte üç kattan çoktur', () => {
    for (const [width, log, linear] of [[330, 25, 180], [260, 18, 135]] as const) {
      const [before, after] = [draw(steel(350), width).now, draw(steel(315), width).now];
      expect(length(after[0]!) - length(before[0]!)).toBeLessThan(log + 12);
      expect(length(after[0]!) - length(before[0]!)).toBeGreaterThan(log);
      expect(length(after[1]!) - length(before[1]!)).toBeGreaterThan(linear);
      expect(length(after[1]!) / length(before[1]!)).toBeCloseTo(3.449, 3);
    }
  });

  it('sonu ölçeğin dışında kalan fitil sağ kenardan okla çıkar, içinde kalan ucundaki kıvılcımla biter: diyagramda ve şeritte', () => {
    for (const p of grid) {
      const { heads, sparks, axes, strip, now } = draw(p);
      const inPlot = (y: number) => y < axes.bottom;
      // Diyagramdan yalnızca çelikte dayanma sınırını aşmayan genlik çıkar; şeritten 600 bin çevrimi aşan her ömür.
      const scales = [
        { name: 'diyagram', leaves: p.material === 'steel' && p.amplitude <= 300, holds: inPlot, right: axes.right, fuse: now[0]! },
        { name: 'şerit', leaves: cyclesToFailure(p.material, p.amplitude) > 600_000, holds: (y: number) => !inPlot(y), right: strip.right, fuse: now[1]! },
      ];
      for (const { name, leaves, holds, right, fuse } of scales) {
        const where = `${name} ${JSON.stringify(p)}`;
        const arrows = heads(THEME.dynamic).filter((head) => holds(head.top));
        const ends = sparks(THEME.dynamic).filter(([, y]) => holds(y!));
        expect([arrows.length, ends.length], where).toEqual(leaves ? [1, 0] : [0, 1]);
        if (leaves) {
          // Okun ucu eksenin sağındadır ve sağa bakar.
          const [tip, ...base] = arrows[0]!.points;
          expect(tip![0], where).toBeGreaterThan(right);
          for (const [x] of base) expect(tip![0], where).toBeGreaterThan(x);
        } else expect(ends[0], where).toEqual([expect.closeTo(fuse.right, 6), expect.closeTo(fuse.top, 6)]);
      }
    }
  });

  it('S-N eğrisi fitillerin uçlarından geçer; çelikte bir milyon çevrimde yatar, alüminyumda hep iner; noktalı eğri öbür malzemenindir', () => {
    for (const material of ['steel', 'aluminium'] as const) {
      const { curve, faint, axes, other } = draw({ material, amplitude: material === 'steel' ? 350 : 140 });
      const points = curve!.points;
      for (const s of faint.filter((entry) => entry.right < axes.right - 1)) {
        const i = points.findIndex(([, y]) => y >= s.top);
        const [[x0, y0], [x1, y1]] = [points[i - 1]!, points[i]!];
        expect(s.right).toBeCloseTo(x0 + ((x1 - x0) * (s.top - y0)) / (y1 - y0), 0);
      }
      const flat = points.slice(1).filter(([, y], i) => Math.abs(y - points[i]![1]) < 1e-9);
      expect(flat).toHaveLength(material === 'steel' ? 1 : 0);
      if (material === 'steel') {
        const [knee, end] = points.slice(-2) as [[number, number], [number, number]];
        expect((knee[0] - axes.left) / length(axes)).toBeCloseTo(2 / 5, 6);
        expect(end[0]).toBeCloseTo(axes.right, 6);
      } else for (const [i, [, y]] of points.entries()) if (i > 0) expect(y).toBeGreaterThan(points[i - 1]![1]);
      expect(points.at(-1)![0]).toBeCloseTo(axes.right, 6);
      // Öbür malzemenin eğrisi de vardır, ama kesik ve soluk çizilir: o malzeme seçilince çizilen eğrinin aynısıdır.
      expect(other!.dash.length).toBeGreaterThan(0);
      expect(other!.points).toEqual(draw(material === 'steel' ? aluminium(140) : steel(350)).curve!.points);
    }
    // İnce fitiller: çelikte 300 MPa'nın altındakiler sağ kenara varır, alüminyumda hiçbiri varmaz.
    const reach = (p: FatigueParams) => draw(p).faint.filter((s, _, all) => s.right >= Math.max(...all.map((entry) => entry.right)) - 1e-6 && s.right > 300).length;
    expect([reach(steel(350)), reach(aluminium(140))]).toEqual([5, 0]);
  });

  it('akma çizgisi malzemenin akma dayanımındadır ve bütün fitillerin üstündedir', () => {
    for (const p of grid) {
      const { yields, axes, now } = draw(p);
      const line = yields.find((s) => length(s) > 100)!;
      expect(((axes.bottom - line.top) / (axes.bottom - axes.top)) * 420).toBeCloseTo(p.material === 'steel' ? 400 : 276, 6);
      expect(line.top).toBeLessThan(now[0]!.top);
    }
  });

  it('ilk fitil malzemeyle ve genlikle değişmez; renkler: ilk mavi, şimdiki turuncu, eğri beyaz; noktalı eğride öbür malzemenin adı yazar', () => {
    const start = draw(START).first.map(({ points }) => points);
    expect(start).toHaveLength(2);
    for (const p of [steel(200), aluminium(140)]) expect(draw(p).first.map(({ points }) => points)).toEqual(start);
    const { texts } = draw(steel(315));
    expect(texts).toEqual(expect.arrayContaining([['564 bin', THEME.dynamic], ['ilk, 350 MPa: 54 dk', THEME.staticColor], ['şimdi, 315 MPa: 188 dk', THEME.dynamic], ['σ_D 300 MPa', THEME.text], ['alüminyum', THEME.muted]]));
    // Malzeme adı yalnızca noktalı eğrinin yanında yazar ve öbür malzemenindir.
    const names = (p: FatigueParams) => draw(p).texts.filter(([text]) => ['çelik', 'alüminyum'].includes(text));
    expect([names(steel(315)), names(aluminium(140))]).toEqual([[['alüminyum', THEME.muted]], [['çelik', THEME.muted]]]);
  });

  it('kilitliyken yalnızca ilk fitil: eğri, sınırlar, şimdiki fitil ve değerleri yok', () => {
    // Durum gösteri sonundayken bile cevap çizilmez.
    const { texts, shapes, first, now, curve, yields, faint } = draw(steel(315), 330, true);
    expect([now.length, yields.length, faint.length, curve]).toEqual([0, 0, 0, undefined]);
    expect(first).toHaveLength(2);
    expect(shapes.some(({ color }) => [THEME.text, THEME.dynamic, THEME.bad].includes(color))).toBe(false);
    expect(texts.map(([text]) => text).filter((text) => /[a-zç]{3}/.test(text))).toEqual(['N (çevrim), logaritmik', 'N (bin çevrim), doğrusal', 'ilk, 350 MPa: 54 dk', '163 bin']);
    const q = solve(steel(315));
    expect(readoutRows(steel(315), q, true).every(({ value }) => value === HIDDEN)).toBe(true);
    for (const text of [stageLabel(steel(315), q, true), summaryText(steel(315), q, true)]) expect(text).not.toMatch(/\d|milyon|bitmez/);
  });
});

describe('yorulma görünümü: metin', () => {
  it('ömür ve süre en çok üç anlamlı basamakla ve uygun birimle yazılır', () => {
    expect([45_806, 163_393, 961_650, 1_079_400, 5_244_100, 9_960_000, 104_840_000, Infinity].map((n) => plain(countText(n)))).toEqual(['46 bin', '163 bin', '962 bin', '1,1 milyon', '5,2 milyon', '10 milyon', '105 milyon', 'bitmez']);
    expect([6.37, 9.97, 54.46, 187.9, 599.4, 742, 1748, 5990, 11_860, 215_890, Infinity].map((t) => plain(timeText(t)))).toEqual(['6,4 dk', '10 dk', '54 dk', '188 dk', '599 dk', '12 saat', '29 saat', '100 saat', '8 gün', '150 gün', 'bitmez']);
  });

  it('tablo, tuval, özet ve ekran okuyucu adı aynı değerleri yazar', () => {
    const rowsOf = (p: FatigueParams) => readoutRows(p, solve(p), false).map(({ value }) => plain(value));
    expect(rowsOf(steel(315))).toEqual(['315 MPa', '564 bin çevrim', '188 dk', '300 MPa', '400 MPa', '600 MPa']);
    expect(rowsOf(steel(290))).toEqual(['290 MPa', 'bitmez', 'bitmez', '300 MPa', '400 MPa', '600 MPa']);
    expect(rowsOf(aluminium(140))).toEqual(['140 MPa', '5,2 milyon çevrim', '29 saat', 'yok', '276 MPa', '310 MPa']);
    for (const p of grid) {
      const [amplitude, life, time] = rowsOf(p) as [string, string, string];
      const texts = draw(p).texts.map(([text]) => text);
      expect(texts).toEqual(expect.arrayContaining([life.replace(' çevrim', ''), `şimdi, ${amplitude}: ${time}`]));
      const [summary, label] = [summaryText(p, solve(p), false), stageLabel(p, solve(p), false)].map(plain) as [string, string];
      for (const text of [summary, label]) for (const value of [amplitude, life]) expect(text).toContain(value);
      expect(label).toContain(time);
    }
    expect(plain(summaryText(steel(315), solve(steel(315)), false))).toBe("Çelik, gerilme genliği 315 MPa: ömür 564 bin çevrim, 3000 d/dk'da 188 dk.");
    expect(plain(summaryText(steel(290), solve(steel(290)), false))).toBe('Çelik, gerilme genliği 290 MPa: ömür bitmez, parça yorulmayla kırılmaz.');
    expect(plain(summaryText(aluminium(100), solve(aluminium(100)), false))).toBe("Alüminyum, gerilme genliği 100 MPa: ömür 343 milyon çevrim, 3000 d/dk'da 79 gün.");
  });
});
