import { describe, expect, it } from 'vitest';
import { EXTENT, computeLayout, type Layout } from '@/components/sims/mobility/geometry';
import { labelBox, sceneLabels } from '@/components/sims/mobility/labels';
import { SECONDS_PER_TURN, advance, type Run } from '@/components/sims/mobility/motion';
import { drawScene } from '@/components/sims/mobility/renderer';
import { SPECIAL_TEXT, readoutRows, sceneText, stageLabel, summaryText } from '@/components/sims/mobility/text';
import { overlaps, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { actualMobility, countOf, poseAt, restPhase, traceOf, type Chain } from '@/lib/physics/mobility';
import { mobilitySim } from '@/lib/sim/mobility.sim';
import { recordingCanvas, type DrawnShape, type Recording } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.mobility!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const [BLUE, ORANGE, GREEN, YELLOW, GREY] = [THEME.staticColor, THEME.dynamic, THEME.elevation, THEME.warn, THEME.loss];
const PINK = /^rgb\(244 114 182/u;
const chain = (ring: number, brace = false, parallel = false): Chain => ({ ring, brace, parallel });
const ALL = [chain(3), chain(3, true), chain(4), chain(4, true), chain(5), chain(5, true), chain(4, false, true), chain(4, true, true)];
const name = ({ ring, brace, parallel }: Chain) => `${ring}${brace ? '+ara' : ''}${parallel ? ' paralel' : ''}`;
const solve = (c: Chain) => mobilitySim.solve({ ...c });
const plain = (text: string) => text.replace(/\s/gu, ' ');

function draw(l: Layout, c: Chain, { locked = false, phase = restPhase(c) } = {}): Recording {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { pose: poseAt(c, phase), trace: traceOf(c), count: countOf(c), motors: actualMobility(c), labels: locked ? [] : sceneLabels(l, sceneText(solve(c))), locked }, THEME);
  return recording;
}
type P = readonly [number, number];
const far = ([a, b]: readonly P[]) => Math.hypot(b![0] - a![0], b![1] - a![1]);
const middle = (s: DrawnShape): P => [(s.left + s.right) / 2, (s.top + s.bottom) / 2];
/** 7 px'lik çizgiler: önce gövde, sonra halka boyunca hareketli çubuklar, en sonda ara çubuk */
const bars = ({ shapes }: Recording) => shapes.filter((s) => s.kind === 'stroke' && s.lineWidth === 7);
/** 5 px'lik çizgiler: sayımda çubukların renkleri */
const caps = ({ shapes }: Recording) => shapes.filter((s) => s.kind === 'stroke' && s.lineWidth === 5);
/** Sayımın satırındaki 2 px'lik yatay çizgiler: silen mafsallar */
const strikes = ({ shapes }: Recording, l: Layout) => shapes.filter((s) => s.kind === 'stroke' && s.lineWidth === 2 && s.points.length === 2 && s.points.every(([, y]) => y === l.board.beads));
/** Satırdaki boncuklar: dolu daireler */
const beads = ({ shapes }: Recording, l: Layout) => shapes.filter((s) => s.kind === 'fill' && Math.abs(middle(s)[1] - l.board.beads) < 1e-9 && Math.abs(s.right - s.left - 2 * l.board.radius) < 1e-9);
const trace = ({ shapes }: Recording) => shapes.filter((s) => PINK.test(s.color));
/** "M" harflerinin yeri: mekanizmadakiler ve sayımdakiler */
const motors = ({ texts }: Recording, l: Layout) => {
  const all = texts.filter(({ text }) => text === 'M').map((t): P => [(t.left + t.right) / 2, (t.top + t.bottom) / 2]);
  const tally = all.filter(([, y]) => Math.abs(y - l.board.motors) < 1);
  return { tally, linkage: all.filter((at) => !tally.includes(at)) };
};

describe('serbestlik sahnesi: yerleşim', () => {
  it('yazılar birbirine, mekanizmaya, boncuklara ve motorlara binmez; tuvalden taşmaz', () => {
    const failures: string[] = [];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const area = { left: l.linkage.x, right: l.linkage.x + l.linkage.w, top: l.linkage.y, bottom: l.linkage.y + l.linkage.h };
      for (const c of ALL) {
        const drawn = draw(l, c);
        const marks = [...caps(drawn), ...beads(drawn, l), ...motors(drawn, l).tally.map(([x, y]) => ({ left: x - l.board.motorRadius, right: x + l.board.motorRadius, top: y - l.board.motorRadius, bottom: y + l.board.motorRadius }))];
        for (const mark of marks) if (mark.left < 0 || mark.right > width || mark.bottom > l.height) failures.push(`${width} ${name(c)}: işaret taşıyor`);
        const tally = motors(drawn, l).tally;
        if (tally.length === 2 && tally[1]![0] - tally[0]![0] < 2 * l.board.motorRadius) failures.push(`${width}: motorlar birbirine biniyor`);
        for (const [font, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
          const boxes = sceneLabels(l, sceneText(solve(c))).map((label) => [label.id, labelBox(label, measure)] as const);
          boxes.forEach(([id, box], i) => {
            const where = `${width} ${name(c)} ${font}: ${id}`;
            if (box.left < 0 || box.right > width || box.top < 0 || box.bottom > l.height) failures.push(`${where} taşıyor`);
            for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 2, 0)) failures.push(`${where} ile ${other}`);
            if (overlaps(box, area, 0)) failures.push(`${where} mekanizmanın içinde`);
            if (marks.some((mark) => overlaps(box, mark, 0))) failures.push(`${where} bir işaretin üstünde`);
          });
        }
      }
    }
    expect(failures.slice(0, 10)).toEqual([]);
  });

  it('bütün hareket ve bütün izler mekanizmanın kutusundadır; ölçek ve gövde hiçbir kontrolle değişmez', () => {
    const failures: string[] = [];
    const reach = { left: 0, right: 0, bottom: 0, top: 0 };
    for (const c of ALL) {
      const turns = actualMobility(c) === 2 ? 12 : 1;
      for (let i = 0; i < turns * 72; i++) {
        const { ring } = poseAt(c, (i * Math.PI) / 36);
        for (const [x, y] of ring) {
          reach.left = Math.min(reach.left, x);
          reach.right = Math.max(reach.right, x);
          reach.bottom = Math.min(reach.bottom, y);
          reach.top = Math.max(reach.top, y);
        }
      }
    }
    // Pay en çok 0,1 cm: kutu gezilen alandan büyük değildir (altta lekenin tabanı 5,25 cm'dedir).
    for (const side of ['left', 'right', 'bottom', 'top'] as const) expect(Math.abs(EXTENT[side] - reach[side]), side).toBeLessThan(0.1);
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const { linkage: box } = l;
      const grounds = new Set<string>();
      for (const c of ALL) {
        for (let i = 0; i < 24; i++) {
          const drawn = draw(l, c, { phase: (i * Math.PI) / 12 + 0.05 });
          const [ground, ...moving] = bars(drawn);
          grounds.add(JSON.stringify(ground!.points));
          expect(far(ground!.points)).toBeCloseTo(7 * l.scale, 6);
          for (const s of [...moving, ...trace(drawn)]) {
            const slack = s.lineWidth / 2;
            if (s.left < box.x + slack - 1 || s.right > box.x + box.w - slack + 1 || s.top < box.y + slack - 1 || s.bottom > box.y + box.h - slack + 1) failures.push(`${width} ${name(c)} ${i}`);
          }
        }
      }
      expect(grounds.size, `${width}`).toBe(1);
    }
    expect([...new Set(failures)].slice(0, 5)).toEqual([]);
  });
});

describe('serbestlik sahnesi: mekanizma ve iz', () => {
  it('çubuklar rolünün rengindedir ve boyuyla orantılıdır; mafsal sayısı kadar beyaz halka vardır', () => {
    const want: Record<string, Array<[string, number]>> = {
      '3': [[GREY, 7], [BLUE, 3], [ORANGE, 6]],
      '3+ara': [[GREY, 7], [BLUE, 3], [ORANGE, 6], [YELLOW, 2.98]],
      '4': [[GREY, 7], [BLUE, 3], [ORANGE, 6], [GREEN, 5]],
      '4+ara': [[GREY, 7], [BLUE, 3], [ORANGE, 6], [GREEN, 5], [YELLOW, 6.4]],
      '5': [[GREY, 7], [BLUE, 3], [ORANGE, 6], [YELLOW, 3], [GREEN, 5]],
      '5+ara': [[GREY, 7], [BLUE, 3], [ORANGE, 6], [YELLOW, 3], [GREEN, 5], [YELLOW, 6.4]],
      '4 paralel': [[GREY, 7], [BLUE, 3], [ORANGE, 7], [GREEN, 3]],
      '4+ara paralel': [[GREY, 7], [BLUE, 3], [ORANGE, 7], [GREEN, 3], [YELLOW, 7]],
    };
    const l = layoutFor(332);
    for (const c of ALL) {
      const drawn = draw(l, c);
      const got = bars(drawn).map((s) => [s.color, Math.round((far(s.points) / l.scale) * 100) / 100]);
      expect(got, name(c)).toEqual(want[name(c)]);
      const rings = drawn.shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.text && Math.abs(s.right - s.left - 10) < 1e-9 && s.top < l.linkage.y + l.linkage.h);
      expect(new Set(rings.map((s) => middle(s).map((v) => v.toFixed(3)).join())).size, name(c)).toBe(countOf(c).joints);
      // Sayımın üstündeki renkler çubukların renkleridir, aynı sırayla (gövde yoktur).
      expect(caps(drawn).map((s) => s.color), name(c)).toEqual(want[name(c)]!.slice(1).map(([color]) => color));
    }
  });

  it('iz: kilitliyken nokta, tek motorla çizgi, iki motorla dolu leke; telefonda en az 40 px, ölçek sabit', () => {
    for (const width of [262, 332]) {
      const l = layoutFor(width);
      const kinds = ALL.map((c) => {
        const drawn = trace(draw(l, c));
        const filled = drawn.filter((s) => s.kind === 'fill');
        const [outline] = drawn.filter((s) => s.kind === 'stroke');
        const size = [outline!.right - outline!.left, outline!.bottom - outline!.top] as const;
        if (filled.length > 0) {
          // Leke 7,3 x 10,5 cm'dir.
          expect(size[0]! / l.scale).toBeCloseTo(7.32, 1);
          expect(size[1]! / l.scale).toBeCloseTo(10.5, 1);
          expect(Math.min(...size), `${width}`).toBeGreaterThan(40);
          return 'leke';
        }
        if (Math.max(...size) <= 26) return 'nokta';
        expect(Math.min(...size), `${width} ${name(c)}`).toBeGreaterThan(40);
        return 'çizgi';
      });
      expect(kinds).toEqual(['nokta', 'nokta', 'çizgi', 'nokta', 'leke', 'çizgi', 'çizgi', 'çizgi']);
    }
    // Kalem izinin üstünde ve biyelin ortasındadır.
    const l = layoutFor(332);
    for (const c of ALL) {
      const drawn = draw(l, c);
      const pen = drawn.shapes.filter((s) => s.kind === 'fill' && s.color === THEME.mark).map(middle)[0]!;
      const coupler = bars(drawn)[2]!.points;
      expect(far([pen, [(coupler[0]![0] + coupler[1]![0]) / 2, (coupler[0]![1] + coupler[1]![1]) / 2]]), name(c)).toBeLessThan(1e-6);
    }
  });

  it('motorlar gövdenin mafsallarındadır ve gerçek serbestlik kadardır', () => {
    for (const width of [332, 842]) {
      const l = layoutFor(width);
      for (const c of ALL) {
        const drawn = draw(l, c);
        const [ground] = bars(drawn);
        const at = motors(drawn, l).linkage;
        expect(at.map(([x]) => x), name(c)).toEqual(ground!.points.slice(0, actualMobility(c)).map(([x]) => expect.closeTo(x, 6)));
        for (const [, y] of at) expect(y).toBeGreaterThan(ground!.points[0]![1] + 10);
      }
    }
  });
});

describe('serbestlik sahnesi: sayım', () => {
  it('çubuk başına üç boncuk, mafsal başına iki boncuğu silen çizgi; kalan boncuk F\'dir ve altında motoru vardır', () => {
    for (const width of [262, 842]) {
      const l = layoutFor(width);
      for (const c of ALL) {
        const drawn = draw(l, c);
        const { links, joints, mobility } = countOf(c);
        const all = beads(drawn, l);
        const struck = strikes(drawn, l);
        expect([all.length, struck.length], name(c)).toEqual([3 * (links - 1), joints]);
        // Her çizgi tam iki boncuğun yerini örter; hiçbir boncuk iki kez silinmez.
        const covered = struck.flatMap((s) => {
          const slots = Array.from({ length: 16 }, (_, i) => i).filter((i) => {
            const x = l.board.x + l.board.pitch * (i + 0.5);
            return s.left < x && s.right > x;
          });
          expect(slots, name(c)).toHaveLength(2);
          return slots;
        });
        expect(new Set(covered).size, name(c)).toBe(covered.length);
        const left = all.filter((s) => !covered.some((i) => Math.abs(l.board.x + l.board.pitch * (i + 0.5) - middle(s)[0]) < 1e-6));
        expect(left, name(c)).toHaveLength(Math.max(0, mobility));
        expect(left.every((s) => s.color === THEME.text), name(c)).toBe(true);
        expect(motors(drawn, l).tally.map(([x]) => x), name(c)).toEqual(left.map((s) => expect.closeTo(middle(s)[0], 6)));
        // Boncuk yetmezse son çizgi kırmızıdır ve boş bir yeri siler.
        const red = drawn.shapes.filter((s) => s.color === THEME.bad);
        expect(red.length, name(c)).toBe(mobility < 0 ? 2 : 0);
        if (mobility < 0) expect(covered.length - all.length).toBe(-mobility);
      }
    }
  });

  it('eşit ve paralel kollar: sayımda boncuk ve motor kalmaz, mekanizmada motor ve çizgi vardır', () => {
    const l = layoutFor(332);
    const drawn = draw(l, chain(4, true, true));
    expect(motors(drawn, l)).toMatchObject({ tally: [], linkage: [expect.anything()] });
    expect(drawn.texts.map(({ text }) => text)).toEqual(expect.arrayContaining(['Kalemin izi: çizgi, tek motor', 'F = 12 − 12 = 0']));
    const [outline] = trace(drawn).filter((s) => s.kind === 'stroke');
    expect((outline!.right - outline!.left) / l.scale).toBeCloseTo(6, 2);
  });

  it('kilitliyken iz, motor, sayım ve yazı yok; zincir ve kalem durur', () => {
    for (const c of ALL) {
      const l = layoutFor(332);
      const drawn = draw(l, c, { locked: true });
      expect(drawn.texts, name(c)).toEqual([]);
      expect(trace(drawn), name(c)).toEqual([]);
      expect([...caps(drawn), ...beads(drawn, l), ...strikes(drawn, l)], name(c)).toEqual([]);
      expect(bars(drawn), name(c)).toHaveLength(countOf(c).links);
      expect(drawn.shapes.filter((s) => s.color === THEME.mark), name(c)).toHaveLength(1);
    }
  });
});

describe('serbestlik sahnesi: hareket', () => {
  /** Görünüm her karede yeni bir zincir nesnesi verir (gösteri depoya her karede yazar). */
  const play = (from: Run | null, c: Chain, seconds: number, still = false) => {
    let run = from;
    for (let i = 0; i < 50; i++) run = advance(run, { ...c }, seconds / 50, still);
    return run!;
  };
  const turns = (run: Run, from: number) => (run.phase - from) / (2 * Math.PI);

  it('eşit ama yeni bir zincir hareketi kesmez: gösteri sürerken de kalem gezer; bir tur tek motorda 6, iki motorda 9 s', () => {
    for (const [c, seconds] of [[chain(4), 6], [chain(5, true), 6], [chain(4, true, true), 6], [chain(5), 9]] as const) {
      const start = advance(null, { ...c }, 0, false);
      expect(start.phase, name(c)).toBe(restPhase(c));
      expect(turns(play(start, c, seconds), start.phase), name(c)).toBeCloseTo(1, 9);
      expect(SECONDS_PER_TURN[actualMobility(c) as 1 | 2]).toBe(seconds);
      // Durdurulan hareket yerinde kalır; durağan sayfa hep duran karededir.
      const paused = play(start, c, 2);
      expect(play(paused, c, 0).phase).toBe(paused.phase);
      expect(play(paused, c, 2, true).phase).toBe(restPhase(c));
    }
  });

  it('tek motorlu iki zincir arasında girişin açısı korunur; öbür değişmelerde hareket duran kareden başlar', () => {
    const moving = play(null, chain(4), 2);
    for (const next of [chain(5, true), chain(4, false, true)]) expect(advance(moving, next, 0.02, false).phase, name(next)).toBe(moving.phase);
    for (const next of [chain(5), chain(4, true), chain(3)]) expect(advance(moving, next, 0.02, false).phase, name(next)).toBe(restPhase(next));
    expect(advance(play(null, chain(5), 2), chain(4), 0.02, false).phase).toBe(restPhase(chain(4)));
    // Ara çubuk çıkınca hareket, kilitlendiği konumdan sürer.
    const locked = play(moving, chain(4, true), 2);
    expect(poseAt(chain(4), advance(locked, chain(4), 0.02, false).phase).ring).toEqual(poseAt(chain(4, true), locked.phase).ring);
  });
});

describe('serbestlik metinleri', () => {
  it('tablo: sekiz zincir elle, kilit çizgiyle', () => {
    const values = (c: Chain, locked = false) => readoutRows(solve(c), locked).map((row) => plain(row.value));
    expect(Object.fromEntries(ALL.map((c) => [name(c), values(c)]))).toEqual({
      '3': ['3', '3', '6', '6', '0', 'nokta'],
      '3+ara': ['4', '5', '9', '10', '−1', 'nokta'],
      '4': ['4', '4', '9', '8', '1', 'çizgi, 14,8 cm'],
      '4+ara': ['5', '6', '12', '12', '0', 'nokta'],
      '5': ['5', '5', '12', '10', '2', 'leke, 59,5 cm²'],
      '5+ara': ['6', '7', '15', '14', '1', 'çizgi, 15,4 cm'],
      '4 paralel': ['4', '4', '9', '8', '1', 'çizgi, 18,8 cm'],
      '4+ara paralel': ['5', '6', '12', '12', '0', 'çizgi, 18,8 cm'],
    });
    expect(new Set(values(chain(5), true))).toEqual(new Set(['—']));
    expect(readoutRows(solve(chain(4)), false).map(({ label, symbol }) => `${label} ${symbol}`.trim())).toEqual([
      'Uzuv sayısı (gövde dahil) n', 'Mafsal sayısı j', 'Çubukların getirdiği hareket 3(n − 1)', 'Mafsalların aldığı hareket 2j', 'Sayımın verdiği serbestlik F', 'Kalemin izi',
    ]);
  });

  it('tuvalin yazıları tablodaki sayılardır; başlık izi ve motoru söyler', () => {
    expect(ALL.map((c) => Object.values(sceneText(solve(c))).map(plain))).toEqual([
      ['Kalemin izi: nokta, kilitli', '2 hareketli çubuk × 3 = 6', '3 mafsal × 2 = 6', 'F = 6 − 6 = 0'],
      ['Kalemin izi: nokta, kilitli', '3 hareketli çubuk × 3 = 9', '5 mafsal × 2 = 10', 'F = 9 − 10 = −1'],
      ['Kalemin izi: çizgi, tek motor', '3 hareketli çubuk × 3 = 9', '4 mafsal × 2 = 8', 'F = 9 − 8 = 1'],
      ['Kalemin izi: nokta, kilitli', '4 hareketli çubuk × 3 = 12', '6 mafsal × 2 = 12', 'F = 12 − 12 = 0'],
      ['Kalemin izi: leke, iki motor', '4 hareketli çubuk × 3 = 12', '5 mafsal × 2 = 10', 'F = 12 − 10 = 2'],
      ['Kalemin izi: çizgi, tek motor', '5 hareketli çubuk × 3 = 15', '7 mafsal × 2 = 14', 'F = 15 − 14 = 1'],
      ['Kalemin izi: çizgi, tek motor', '3 hareketli çubuk × 3 = 9', '4 mafsal × 2 = 8', 'F = 9 − 8 = 1'],
      ['Kalemin izi: çizgi, tek motor', '4 hareketli çubuk × 3 = 12', '6 mafsal × 2 = 12', 'F = 12 − 12 = 0'],
    ]);
  });

  it('özet ve resmin adı her kontrolle değişir; kilitliyken sonucu söylemez', () => {
    const say = (c: Chain, locked = false) => plain(summaryText({ ...c }, solve(c), locked));
    expect(new Set(ALL.map((c) => say(c))).size).toBe(8);
    expect(say(chain(5))).toBe('Beş çubuklu halka: 5 uzuv, 5 mafsal, F = 2; kalem leke bırakır, iki motor gerekir.');
    expect(say(chain(3, true))).toBe('Üç çubuklu halka, ara çubuk takılı: 4 uzuv, 5 mafsal, F = −1; mekanizma kilitli, kalem tek noktada durur.');
    expect(say(chain(4, true, true))).toBe('Dört çubuklu halka, kollar eşit ve paralel, ara çubuk takılı: 5 uzuv, 6 mafsal, F = 0; kalem çizgi çizer, tek motor gerekir. Sayım 0 olduğu hâlde mekanizma yürüyor.');
    const label = (c: Chain, locked: boolean) => plain(stageLabel({ ...c }, solve(c), locked));
    expect(label(chain(4), false)).toBe('Mafsallarla bağlı çubuklar; biyelin ortasında bir kalem. Dört çubuklu halka. Sonuç: kalem çizgi çizer, tek motor gerekir. Sayım: F = 9 − 8 = 1.');
    for (const c of ALL) for (const text of [say(c, true), label(c, true)]) expect(text).not.toMatch(/motor|kilitli|çizgi|leke|nokta|F =|\d/u);
    expect(label(chain(4), true)).toMatch(/Kalemin izi ve sayım tahminden sonra görünür\.$/u);
    expect(SPECIAL_TEXT).toMatch(/^Sayım 0 diyor, mekanizma yürüyor: .* eşit ve paralel .*Formül boylara bakmaz\.$/u);
  });
});
