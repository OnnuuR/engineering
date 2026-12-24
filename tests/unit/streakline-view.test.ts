import { describe, expect, it } from 'vitest';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { computeLayout, type Layout } from '@/components/sims/streakline/geometry';
import { labelBox } from '@/components/sims/streakline/labels';
import { drawScene, sceneLabels } from '@/components/sims/streakline/renderer';
import { LEGEND, readoutRows, stageLabel, summaryText } from '@/components/sims/streakline/text';
import { STAGES } from '@/components/sims/views';
import { streaklineSim, type StreaklineParams } from '@/lib/sim/streakline.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.streakline!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [260, 330, 420, 519, 520, 584, 840];
const ORANGE = '#ff9d4d';
const PINK = '#f472b6';
const WHITE = '#e8edf7';
const MUTED = '#a3b0cb';
const THEME: Theme = {
  text: WHITE, muted: MUTED, border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: ORANGE, elevation: '#5fd38d', loss: '#8e9bb5', mark: PINK, warn: '#fbbf24', bad: '#ff7b7b',
};
const draw = (l: Layout, params: StreaklineParams, locked = false) => {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { params, locked }, dejavuMeasure, THEME);
  return recording;
};

type P = readonly [number, number];
/**
 * Beklenen yerler ürün kodundan bağımsız: `released` anında çıkan top, `time` anında [m]. Rüzgâr 2 m/s; 10 s doğuya,
 * sonra θ dönmüş yöne.
 */
const place = (released: number, time: number, turn: number): P => {
  const [east, bent] = [2 * Math.max(0, Math.min(time, 10) - released), 2 * Math.max(0, time - Math.max(released, 10))];
  return [east + bent * Math.cos((turn * Math.PI) / 180), bent * Math.sin((turn * Math.PI) / 180)];
};
const blowing = ({ t, turn }: StreaklineParams): P => (t > 10 ? [Math.cos((turn * Math.PI) / 180), Math.sin((turn * Math.PI) / 180)] : [1, 0]);
const toMap = (l: Layout, [x, y]: P): P => [(x - l.x0) / l.metre, (l.y0 - y) / l.metre];
const gap = (a: P, b: P): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const centre = ({ left, right, top, bottom }: Box): P => [(left + right) / 2, (top + bottom) / 2];
/** Tuvaldeki rengin tabanı: "rgb(255 157 77 / 0.4)" ile "#ff9d4d" aynı renktir. */
const base = (color: string): string => {
  const parts = /^rgb\((\d+) (\d+) (\d+)/.exec(color);
  return parts ? `#${parts.slice(1).map((n) => Number(n).toString(16).padStart(2, '0')).join('')}` : color;
};
const isDot = (shape: DrawnShape) => shape.kind === 'fill' && shape.points.length === 2;
const isHead = (shape: DrawnShape) => shape.kind === 'fill' && shape.points.length === 3;
/** Okun baktığı yön, çizilen üçgenden: tabanın ortasından ucuna, haritanın eksenlerinde birim vektör */
const pointing = ({ points: [tip, a, b] }: DrawnShape): P => {
  const [dx, dy] = [tip![0] - (a![0] + b![0]) / 2, tip![1] - (a![1] + b![1]) / 2];
  return [dx / Math.hypot(dx, dy), -dy / Math.hypot(dx, dy)];
};

const TURNS = Array.from({ length: 13 }, (_, i) => 15 * i);
const TIMES = [0.5, 4, 10, 10.1, 13, 16.5, 20];
const STATES: StreaklineParams[] = TIMES.flatMap((t) => TURNS.map((turn) => ({ t, turn })));
const END: StreaklineParams = { t: 20, turn: 90 };

describe('streakline sahnesi', () => {
  it('pembe düz çizgi ilk topun geçtiği yerlerdir, işaretli top da onun ucundadır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const state of STATES) {
        const where = `${width} ${JSON.stringify(state)}`;
        const { shapes } = draw(l, state);
        const paths = shapes.filter(({ kind, color, dash }) => kind === 'stroke' && color === PINK && dash.length === 0);
        expect(paths, where).toHaveLength(1);
        const stops = state.t > 10 ? [0, 10, state.t] : [0, state.t];
        expect(paths[0]!.points, where).toHaveLength(stops.length);
        paths[0]!.points.forEach((point, i) => expect(gap(toMap(l, point), place(0, stops[i]!, state.turn)), where).toBeLessThan(1e-6));
        const balls = shapes.filter((shape) => isDot(shape) && shape.color === PINK);
        expect(balls, where).toHaveLength(1);
        expect(gap(toMap(l, centre(balls[0]!)), place(0, state.t, state.turn)), where).toBeLessThan(1e-6);
      }
    }
  });

  it('beyaz toplar her saniye çıkanların o anki yerleridir; ilk rüzgârda çıkanlar soluktur', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const state of STATES) {
        const where = `${width} ${JSON.stringify(state)}`;
        // İlk top pembedir; altında ondan büyük beyaz halkası vardır.
        const ball = place(0, state.t, state.turn);
        const dots = draw(l, state).shapes.filter((shape) => isDot(shape) && base(shape.color) === WHITE);
        expect(gap(toMap(l, centre(dots.at(-1)!)), ball), where).toBeLessThan(1e-6);
        const puffs = dots.slice(0, -1);
        const releases = Array.from({ length: Math.floor(state.t) }, (_, i) => i + 1);
        expect(puffs, where).toHaveLength(releases.length);
        releases.forEach((released, i) => {
          expect(gap(toMap(l, centre(puffs[i]!)), place(released, state.t, state.turn)), `${where} ${released}`).toBeLessThan(1e-6);
          expect(puffs[i]!.color !== WHITE, `${where} ${released}`).toBe(released < 10);
        });
      }
    }
  });

  it('kesikli turuncu çizgiler o anki rüzgâra koşuttur ve okları onun estiği yöne bakar; biri bacadan geçer', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const state of STATES) {
        const where = `${width} ${JSON.stringify(state)}`;
        const { shapes } = draw(l, state);
        const [ux, uy] = blowing(state);
        const lines = shapes.filter(({ kind, color, dash }) => kind === 'stroke' && base(color) === ORANGE && dash.length > 0);
        expect(lines.length, where).toBeGreaterThanOrEqual(3);
        for (const { points: [from, to] } of lines) {
          const [a, b] = [toMap(l, from!), toMap(l, to!)];
          expect(gap([(b[0] - a[0]) / gap(a, b), (b[1] - a[1]) / gap(a, b)], [ux, uy]), where).toBeLessThan(1e-6);
        }
        // Bacaya dik uzaklıklar: yalnızca biri sıfır, öbürleri 8 m'nin katları.
        const offsets = lines.map(({ points: [from] }) => toMap(l, from!)).map(([x, y]) => (x * uy - y * ux) / 8);
        expect(offsets.filter((offset) => Math.abs(offset) < 1e-6), where).toHaveLength(1);
        for (const offset of offsets) expect(Math.abs(offset - Math.round(offset)), where).toBeLessThan(1e-6);
        // Haritadaki oklar: rüzgâr günlüğünün (üstte) dışındakiler
        const heads = shapes.filter((shape) => isHead(shape) && base(shape.color) === ORANGE && shape.top > l.log.y + l.log.height);
        expect(heads, where).toHaveLength(lines.length);
        for (const head of heads) expect(gap(pointing(head), [ux, uy]), where).toBeLessThan(1e-6);
      }
    }
  });

  it('rüzgâr günlüğü: ilk ok doğuya, ikincisi θ yönüne bakar; o an esen turuncudur ve imleç geçen sürededir', () => {
    const l = layoutFor(330);
    for (const state of STATES) {
      const where = JSON.stringify(state);
      const { shapes } = draw(l, state);
      const heads = shapes.filter((shape) => isHead(shape) && shape.bottom <= l.log.y + l.log.height && shape.top >= l.log.y);
      expect(heads, where).toHaveLength(2);
      const [first, second] = heads as [DrawnShape, DrawnShape];
      expect(first.right).toBeLessThan(l.log.x + l.log.width / 2);
      expect(gap(pointing(first), [1, 0]), where).toBeLessThan(1e-6);
      expect(gap(pointing(second), blowing({ t: 20, turn: state.turn })), where).toBeLessThan(1e-6);
      expect([first.color, second.color], where).toEqual(state.t > 10 ? [MUTED, ORANGE] : [ORANGE, MUTED]);
      const cursor = shapes.find(({ kind, color, left, right }) => kind === 'stroke' && color === WHITE && left === right)!;
      expect((cursor.left - l.log.x) / l.log.width, where).toBeCloseTo(state.t / 20, 9);
    }
    // Pusula: gri ok yukarı bakar; ölçek çizgisi 10 m'dir.
    const { shapes, texts } = draw(l, END);
    const compass = shapes.filter((shape) => isHead(shape) && shape.color === MUTED && shape.left > l.width / 2);
    expect(compass).toHaveLength(1);
    expect(pointing(compass[0]!)).toEqual([0, 1]);
    const ruler = shapes.find(({ kind, color, points }) => kind === 'stroke' && color === MUTED && points.length === 4)!;
    expect((ruler.right - ruler.left) / l.metre).toBeCloseTo(10, 9);
    expect(texts.map(({ text }) => text)).toEqual(expect.arrayContaining(['10\u202fm', 'K', 'rüzgâr, hep 2\u202fm/s', '20\u202fs']));
  });

  it('gösteri sonu: iki L ters sırayla bir kare kapatır; kenarı telefonda en az 100, 320 px’te en az 65 pikseldir', () => {
    for (const [width, least] of [[330, 100], [260, 65]] as const) {
      const l = layoutFor(width);
      const { shapes, texts } = draw(l, END);
      const [start, elbow, tip] = shapes.find(({ kind, color }) => kind === 'stroke' && color === PINK)!.points as unknown as [P, P, P];
      // Topun yolu önce sağa (doğuya), sonra yukarı (kuzeye) gider.
      expect([elbow[1] - start[1], tip[0] - elbow[0]].map(Math.abs).every((d) => d < 1e-6)).toBe(true);
      expect(elbow[0] - start[0]).toBeGreaterThanOrEqual(least);
      expect(elbow[1] - tip[1]).toBeGreaterThanOrEqual(least);
      // Duman bacadan önce yukarı, sonra sağa gider: 15. saniyede çıkan bacanın tam üstünde, 5. saniyede çıkan en üstte sağdadır.
      const puffs = shapes.filter((shape) => isDot(shape) && base(shape.color) === WHITE).map(centre);
      const [old, fresh] = [puffs[4]!, puffs[14]!];
      expect(Math.abs(fresh[0] - start[0])).toBeLessThan(1e-6);
      expect(start[1] - fresh[1]).toBeGreaterThanOrEqual(least / 2);
      expect(old[0] - start[0]).toBeGreaterThanOrEqual(least / 2);
      expect(Math.abs(old[1] - tip[1])).toBeLessThan(1e-6);
      expect(texts.map(({ text }) => text)).toEqual(expect.arrayContaining(['duman', 'ilk top', 'topun yolu', 'akım çizgisi', 'baca']));
    }
  });

  it('ölçek ve bacanın yeri kaydırıcılarla değişmez; hiçbir durumda duman, yol ve top tuvalden taşmaz', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const failures = new Set<string>();
      for (const state of STATES) {
        const { shapes } = draw(l, state);
        const source = shapes.find((shape) => isDot(shape) && shape.color === THEME.loss)!;
        if (gap(centre(source), [l.x0, l.y0]) > 1e-9) failures.add(`${JSON.stringify(state)}: baca oynadı`);
        for (const shape of shapes.filter(({ color, kind }) => color === PINK || (kind === 'fill' && base(color) === WHITE))) {
          if (shape.left < 1 || shape.right > l.width - 1 || shape.top < l.mapTop || shape.bottom > l.height - 1) failures.add(`${JSON.stringify(state)}: ${shape.color} taşıyor`);
        }
      }
      expect([...failures], String(width)).toEqual([]);
    }
  });

  it('kilitliyken yalnızca soruda verilenler çizilir: günlük, pusula, baca, ölçek', () => {
    for (const width of [260, 330, 840]) {
      const l = layoutFor(width);
      for (const state of [{ t: 0, turn: 90 }, END, { t: 15, turn: 180 }]) {
        const { shapes, texts } = draw(l, state, true);
        const map = shapes.filter(({ top }) => top > l.log.y + l.log.height + 4);
        expect(map.filter(({ color }) => [ORANGE, PINK, WHITE].includes(base(color))), JSON.stringify(state)).toEqual([]);
        expect(texts.map(({ text }) => text)).toEqual(['rüzgâr, hep 2\u202fm/s', '0', '10', '20\u202fs', 'K', '10\u202fm', 'baca']);
        expect(draw(l, { ...state, t: Math.max(state.t, 1) }).shapes.some(({ color }) => color === PINK)).toBe(true);
      }
    }
  });

  it.each(WIDTHS)('%i px: yazılar hiçbir durumda birbirine, dumana, topun yoluna ve topa binmez, tuvalden taşmaz', (width) => {
    const l = layoutFor(width);
    const failures = new Set<string>();
    const onCanvas = ([x, y]: P): P => [l.x0 + x * l.metre, l.y0 - y * l.metre];
    for (let step = 0; step <= 40; step++) {
      const t = step / 2;
      for (const turn of TURNS) {
        const samples = Array.from({ length: 41 }, (_, i) => (i * t) / 40);
        const ink = t === 0 ? [] : [...samples.map((time) => onCanvas(place(0, time, turn))), ...samples.map((time) => onCanvas(place(time, t, turn)))];
        const ball = onCanvas(place(0, t, turn));
        for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
          const labels = sceneLabels(l, { params: { t, turn }, locked: false }, measure);
          const where = `${name} t${t} θ${turn}`;
          if (labels.some(({ id }) => id === 'ball') !== t > 0) failures.add(`${where}: ilk topun adı`);
          const boxes = labels.map((label) => [label.id, labelBox(label, measure)] as const);
          boxes.forEach(([id, box], i) => {
            if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
            for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 0)) failures.add(`${where}: ${id} ile ${other}`);
            if (ink.some(([x, y]) => overlaps(box, { left: x - 2, right: x + 2, top: y - 2, bottom: y + 2 }, 0))) failures.add(`${where}: ${id} çizginin üstünde`);
            if (t > 0 && overlaps(box, { left: ball[0] - 6, right: ball[0] + 6, top: ball[1] - 6, bottom: ball[1] + 6 }, 0)) failures.add(`${where}: ${id} topun üstünde`);
          });
        }
      }
    }
    expect([...failures].slice(0, 12)).toEqual([]);
  });

  it.each(WIDTHS)('%i px: akım çizgilerinin okları ilk topun ve adının üstüne düşmez', (width) => {
    const l = layoutFor(width);
    const failures: string[] = [];
    for (let step = 1; step <= 40; step++) {
      for (const turn of TURNS) {
        const params = { t: step / 2, turn };
        const name = labelBox(sceneLabels(l, { params, locked: false }, dejavuMeasure).find(({ id }) => id === 'ball')!, dejavuMeasure);
        const heads = draw(l, params).shapes.filter((shape) => isHead(shape) && base(shape.color) === ORANGE && shape.top > l.log.y + l.log.height);
        if (heads.some((head) => overlaps(head, name, 0))) failures.push(`t${params.t} θ${turn}`);
      }
    }
    expect(failures).toEqual([]);
  });

  it('üç çizginin adı gösteri sonunda ve hazır ayarlarda her genişlikte kendi çizgisinin rengiyle ve onun yanında yazılır', () => {
    const failures: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const turn of [0, 45, 90, 180]) {
        const { texts } = draw(l, { t: 20, turn });
        const named = (text: string) => texts.find((entry) => entry.text === text);
        for (const [text, color] of [['ilk top', PINK], ['topun yolu', PINK], ['duman', WHITE], ['akım çizgisi', ORANGE]] as const) {
          if (named(text)?.color !== color) failures.push(`${width} θ${turn}: ${text} ${named(text)?.color ?? 'yok'}`);
        }
        if ((turn !== 45 && turn !== 90) || !named('duman') || !named('topun yolu')) continue;
        // İki çizgi ayrıyken ad, anlattığı çizgiye öbüründen yakındır.
        const samples = Array.from({ length: 41 }, (_, i) => i / 2);
        const near = (text: string, line: (time: number) => P) => Math.min(...samples.map((time) => gap(toMap(l, centre(named(text)!)), line(time))));
        const [path, smoke] = [(time: number) => place(0, time, turn), (time: number) => place(time, 20, turn)];
        if (near('duman', smoke) >= near('duman', path)) failures.push(`${width} θ${turn}: duman`);
        if (near('topun yolu', path) >= near('topun yolu', smoke)) failures.push(`${width} θ${turn}: topun yolu`);
      }
    }
    expect(failures).toEqual([]);
  });
});

describe('streakline metinleri', () => {
  const squash = (text: string) => text.replaceAll('\u202f', ' ');
  const say = (t: number, turn: number, locked = false) => squash(summaryText({ t, turn }, streaklineSim.solve({ t, turn }), locked));
  const rows = (t: number, turn: number, locked = false) => readoutRows({ t, turn }, streaklineSim.solve({ t, turn }), locked).map(({ label, value }) => `${label}: ${squash(value)}`);

  it('tablo elle: gösteri sonu, dönüşten önce, dönmeyen rüzgâr, t = 0 ve kilit', () => {
    expect(rows(20, 90)).toEqual(['Şu anki rüzgâr: kuzeye', 'Dumanın boyu (topun aldığı yol): 40,0 m', 'Dumanın köşesi, bacadan: 20,0 m kuzeye', 'İlk top, bacadan: 28,3 m', 'Üç çizgi: ayrı']);
    expect(rows(6, 90)).toEqual(['Şu anki rüzgâr: doğuya', 'Dumanın boyu (topun aldığı yol): 12,0 m', 'Dumanın köşesi, bacadan: köşe yok', 'İlk top, bacadan: 12,0 m', 'Üç çizgi: üst üste']);
    expect(rows(15, 0).slice(2)).toEqual(['Dumanın köşesi, bacadan: köşe yok', 'İlk top, bacadan: 30,0 m', 'Üç çizgi: üst üste']);
    expect(rows(13, 60)[0]).toBe('Şu anki rüzgâr: doğu ile kuzey arasına (60°)');
    expect(rows(0, 90).at(-1)).toBe('Üç çizgi: henüz yok');
    expect(rows(20, 180).slice(1)).toEqual(['Dumanın boyu (topun aldığı yol): 40,0 m', 'Dumanın köşesi, bacadan: 20,0 m batıya', 'İlk top, bacadan: 0,0 m', 'Üç çizgi: ayrı, ama aynı doğruda']);
    expect(new Set(readoutRows(END, streaklineSim.solve({ ...END }), true).map(({ value }) => value))).toEqual(new Set(['—']));
  });

  it('özet dumanın ve topun yolunu ters sırayla, uçlarda ve katlanan dumanda da doğru söyler; iki kaydırıcıyı da izler', () => {
    expect(say(20, 90)).toBe(
      '20,0 s geçti, rüzgâr kuzeye esiyor. Duman bacadan 20,0 m kuzeye, oradan 20,0 m doğuya uzanıyor. İlk top ise önce 20,0 m doğuya, sonra 20,0 m kuzeye gitti; şimdi bacadan 28,3 m uzakta. Üç çizgi ayrı.',
    );
    expect(say(15, 180)).toBe(
      '15,0 s geçti, rüzgâr batıya esiyor. Duman bacadan 10,0 m batıya, oradan 20,0 m doğuya uzanıyor; kendi üstüne katlanıyor. İlk top ise önce 20,0 m doğuya, sonra 10,0 m batıya gitti; şimdi bacadan 10,0 m uzakta. Üç çizgi ayrı, ama aynı doğruda.',
    );
    expect(say(20, 180)).toContain('İlk top ise önce 20,0 m doğuya, sonra 20,0 m batıya gitti; şimdi yine bacanın üstünde.');
    expect(say(20, 0)).toBe('20,0 s geçti, rüzgâr doğuya esiyor. Duman, ilk topun yolu ve akım çizgisi üst üste: bacadan 40,0 m doğuya dümdüz.');
    expect(say(10, 150)).toBe('10,0 s geçti, rüzgâr doğuya esiyor. Duman, ilk topun yolu ve akım çizgisi üst üste: bacadan 20,0 m doğuya dümdüz.');
    expect(say(12, 150)).toContain('rüzgâr kuzey ile batı arasına (150°) esiyor. Duman bacadan 4,0 m kuzey ile batı arasına (150°), oradan 20,0 m doğuya uzanıyor.');
    expect(say(0, 90)).toBe('0,0 s geçti, rüzgâr doğuya esiyor. Bacadan henüz duman çıkmadı.');
    expect(say(19.9, 90)).not.toBe(say(20, 90));
    expect(say(20, 105)).not.toBe(say(20, 90));
    expect(say(20, 90, true)).toBe('20,0 s geçti, rüzgâr kuzeye esiyor.');
  });

  it('tuvalin adı düzeneği ve şekli söyler; kilitliyken dumanı anlatmaz; lejant dört satırdır', () => {
    const label = (t: number, turn: number, locked: boolean) => squash(stageLabel({ t, turn }, streaklineSim.solve({ t, turn }), locked));
    expect(label(0, 90, true)).toBe(
      'Tepeden bakılan bir harita, kuzeyi yukarıda: içinde bir baca, üstünde rüzgâr günlüğü. İlk 10 saniye rüzgâr doğuya, sonra kuzeye eser; hızı hep 2 m/s. Duman ve çizgiler tahminden sonra görünür.',
    );
    expect(label(0, 0, true)).toContain('rüzgâr günlüğü. Rüzgâr hep doğuya eser; hızı hep 2 m/s.');
    expect(label(20, 90, false)).toContain('Duman bacadan 20,0 m kuzeye, oradan 20,0 m doğuya uzanıyor.');
    expect(label(20, 90, false)).toMatch(/Akım çizgileri kuzeye bakan koşut doğrular\.$/);
    expect(label(8, 90, false)).toMatch(/Akım çizgileri doğuya bakan koşut doğrular\.$/);
    expect(LEGEND.map(({ swatch, text }) => [swatch, text])).toEqual([
      ['smoke', 'İz çizgisi: bacadan çıkan bütün toplar, yani duman'],
      ['early', 'Soluk toplar: ilk rüzgârda çıkanlar'],
      ['path', 'Yörünge: ilk topun yolu'],
      ['stream', 'Akım çizgileri: şu anki rüzgâr'],
    ]);
  });
});
