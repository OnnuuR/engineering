import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { computeLayout, sectionsOf, type Layout } from '@/components/sims/lumped/geometry';
import { placeLabels } from '@/components/sims/lumped/labels';
import { HEAT_SCALE, LEGEND, drawScene } from '@/components/sims/lumped/renderer';
import { readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/lumped/text';
import { overlaps, withAlpha, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { sphereProfile } from '@/lib/physics/lumped';
import { LUMPED_RANGES, MEDIA, SPHERES, lumpedSim, type LumpedParams, type Medium } from '@/lib/sim/lumped.sim';
import { recordingCanvas } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.lumped!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [260, 330, 420, 519, 520, 600, 840];
const grid = ({ min, max, step }: { min: number; max: number; step: number }) => Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 100) / 100);
const STATES: LumpedParams[] = (Object.keys(MEDIA) as Medium[]).flatMap((medium) =>
  grid(LUMPED_RANGES.d).flatMap((d) => grid(LUMPED_RANGES.time).map((time) => ({ time, medium, d }))),
);
/** Soldan sağa; halka sayısı da bu sırayla sınanır (akan suda 0, 2, 4) */
const NAMES = ['bakır', 'çelik', 'patates'];
const START: LumpedParams = { time: 0, medium: 'hava', d: 4 };
const WATER: LumpedParams = { time: 0.5, medium: 'su', d: 4 };
const solve = (p: LumpedParams) => lumpedSim.solve({ ...p });
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
/** Ölçeğin iki ucu, elle: 20 °C ve 80 °C */
const [COLD, HOT] = ['rgb(74 111 165)', 'rgb(194 65 12)'];
/** Isı renginden sıcaklık: kırmızı kanal 74 ile 194 arasında doğrusaldır. */
const degrees = (color: string) => 20 + ((Number(/rgb\((\d+)/.exec(color)![1]) - 74) / 120) * 60;

function draw(l: Layout, p: LumpedParams, locked = false) {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, sceneState(p, solve(p), locked), THEME);
  const column = (i: number) => (s: { left: number; right: number }) => Math.abs((s.left + s.right) / 2 - l.centers[i]!.x) < 1e-6;
  const circles = recording.shapes.map((s) => ({ ...s, radius: (s.right - s.left) / 2 }));
  return {
    recording,
    discs: SPHERES.map((_, i) => circles.filter((s) => s.kind === 'fill').filter(column(i))),
    rings: SPHERES.map((_, i) => circles.filter((s) => s.kind === 'stroke' && s.color === THEME.text).filter(column(i))),
    /** `i`. kürenin sütununda `needle` geçen yazıların yeri: kesitin üstü, altı ya da içi */
    place: (i: number, needle: string) =>
      recording.texts.filter((t) => Math.abs((t.left + t.right) / 2 - l.centers[i]!.x) < l.width / 6 && t.text.replace(/\s/g, ' ').includes(needle))
        .map((t) => (t.bottom <= l.y - l.radius ? 'üst' : t.top >= l.y + l.radius ? 'alt' : 'kesit')),
  };
}

describe('üç küre sahnesi', () => {
  it('halkalar çizim kaydından: durgun havada yok; akan suda bakırda 0, çelikte 2, patateste 4, her biri 10 °C daha soğuk', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      expect(draw(l, { ...START, time: 0.7 }).rings.map((r) => r.length)).toEqual([0, 0, 0]);
      const { rings } = draw(l, WATER);
      expect(rings.map((r) => r.length)).toEqual([0, 2, 4]);
      rings.forEach((ring, i) => {
        // Bağımsız: halkanın çizildiği yerdeki sıcaklık, çözümün kendisinden
        const at = sphereProfile((1000 * 0.04) / 6 / SPHERES[i]!.k, 0.5);
        ring.forEach((circle, n) => {
          expect(60 * (at(0) - at(circle.radius / l.radius))).toBeCloseTo(10 * (n + 1), 3);
          expect((circle.top + circle.bottom) / 2).toBeCloseTo(l.y, 9);
        });
      });
    }
  });

  it('Bi < 0,1 olan hiçbir durumda halka çizilmez; en çok beş halka çıkar', () => {
    const l = layoutFor(330);
    const wrong: string[] = [];
    let most = 0;
    for (const p of STATES) {
      const q = solve(p);
      draw(l, p).rings.forEach((ring, i) => {
        most = Math.max(most, ring.length);
        if ((q[`${SPHERES[i]!.id}Bi`] as number) < 0.1 && ring.length > 0) wrong.push(`${JSON.stringify(p)} ${SPHERES[i]!.id}`);
      });
    }
    expect(STATES).toHaveLength(3 * 19 * 41);
    expect(wrong.slice(0, 5)).toEqual([]);
    expect(most).toBe(5);
  });

  it('çizim boyu çapla değişmez: üç küre eşit, eşit aralıklı ve tuvalin içinde', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const sizes = [1, 4, 10].flatMap((d) => draw(l, { time: 1, medium: 'su', d }).discs.map((disc) => Math.max(...disc.map((s) => s.radius))));
      for (const size of sizes) expect(size).toBeCloseTo(l.radius, 9);
      const [a, b, c] = l.centers.map(({ x }) => x) as [number, number, number];
      expect(b - a).toBeCloseTo(c - b, 9);
      expect([a - l.radius, c + l.radius <= width]).toEqual([expect.toSatisfy((left: number) => left >= 2), true]);
    }
    // Telefonda bir küre 390 px'te en az 90 px, 320 px'te en az 74 px genişliktedir; 1280 px'te sahnenin yarısından uzun.
    expect([330, 260].map((width) => 2 * layoutFor(width).radius)).toEqual([expect.toSatisfy((w: number) => w >= 90), expect.toSatisfy((w: number) => w >= 74)]);
    expect((2 * layoutFor(840).radius) / layoutFor(840).height).toBeGreaterThan(0.6);
  });

  it('renk sıcaklıktır: dış kabuk yüzeyin, iç kabuk merkezin değerinde; ölçeğin uçları lejanttaki şeridin uçlarıdır', () => {
    const l = layoutFor(840);
    for (const p of [WATER, { ...START, time: 1.2 }, { time: 1, medium: 'uflenen', d: 10 }] as LumpedParams[]) {
      const q = solve(p);
      draw(l, p).discs.forEach((disc, i) => {
        const { id } = SPHERES[i]!;
        expect(Math.abs(degrees(disc[0]!.color) - (q[`${id}Surface`] as number)), id).toBeLessThan(0.6);
        expect(Math.abs(degrees(disc.at(-1)!.color) - (q[`${id}Center`] as number)), id).toBeLessThan(0.6);
      });
    }
    expect(draw(l, START).discs.map((disc) => disc.map((s) => s.color))).toEqual([[HOT], [HOT], [HOT]]);
    const hex = (color: string) => `#${color.match(/\d+/g)!.map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;
    expect([...HEAT_SCALE]).toEqual([hex(COLD!), hex(HOT!)]);
    const style = readFileSync('src/components/sims/lumped/LumpedView.svelte', 'utf8').split('<style>')[1]!;
    expect(style).toContain(`.swatch--heat {\n    width: 2.4em;\n    background: linear-gradient(90deg, ${HEAT_SCALE[0]}, ${HEAT_SCALE[1]});`);
    expect(style).toMatch(/\.swatch--ring \{\s*border: 2px solid var\(--text\);/);
    expect(LEGEND.map(({ swatch, text }) => [swatch, text.replace(/\s/g, ' ')])).toEqual([
      ['heat', "Sıcaklık: 20 °C'den 80 °C'ye"], ['ring', "Halka: merkezden dışarı her 10 °C'lik düşüş"],
    ]);
  });

  it('sık halkalar birbirine yapışmaz: aralarında her genişlikte zemin görünür; telefonda çeliğin halkaları 10 px’ten ayrıktır', () => {
    for (const width of WIDTHS) {
      const [, steel, potato] = draw(layoutFor(width), WATER).rings;
      for (const ring of [steel!, potato!]) {
        ring.slice(1).forEach((outer, i) => {
          const inner = ring[i]!;
          expect(outer.radius - outer.lineWidth / 2 - (inner.radius + inner.lineWidth / 2)).toBeGreaterThan(0.4);
        });
      }
      expect(steel![1]!.radius - steel![0]!.radius).toBeGreaterThan(10);
    }
  });

  it('ortam bandı: suda mavi zemin ve akış çizgisi, üflenen havada yalnızca akış çizgisi, durgun havada hiçbiri', () => {
    const l = layoutFor(330);
    const scene = (medium: Medium) => draw(l, { ...WATER, medium }).recording.shapes;
    const [blue, streaks] = [(m: Medium) => scene(m).filter((s) => s.color === withAlpha(THEME.staticDeep, 0.42)).length, (m: Medium) => scene(m).filter((s) => s.dash.length > 0).length];
    expect((['hava', 'uflenen', 'su'] as const).map((m) => [blue(m), streaks(m)])).toEqual([[0, 0], [0, 5], [1, 5]]);
  });

  it('yazılar bütün ızgarada birbirine ve kürelere binmez, tuvalden taşmaz; ad ile merkezin değeri kendi küresinin üstünde, yüzeyinki altındadır', () => {
    const failures = new Set<string>();
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const discs = l.centers.map(({ x }) => ({ left: x - l.radius, right: x + l.radius, top: l.y - l.radius, bottom: l.y + l.radius }));
      for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
        for (const p of STATES) {
          // Yazıların genişliğini değiştirmeyen ara adımlar atlanır.
          if (Math.round(p.time * 100) % 15 || (p.d * 2) % 3) continue;
          for (const locked of [false, true]) {
            const labels = placeLabels(l, sceneState(p, solve(p), locked), measure);
            const where = `${width} ${name} ${JSON.stringify(p)}${locked ? ' kilitli' : ''}`;
            labels.forEach(({ id, box }, i) => {
              if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
              for (const other of labels.slice(i + 1)) if (overlaps(box, other.box, 0)) failures.add(`${where}: ${id} ile ${other.id}`);
              if (discs.some((disc) => overlaps(box, disc, 0))) failures.add(`${where}: ${id} kürenin üstünde`);
            });
          }
        }
      }
      expect(l.font).toBeGreaterThanOrEqual(12);
      // Kürenin adı, merkezin adı ve değeri kendi küresinin üstünde, yüzeyinki ve Bi altındadır.
      const { place } = draw(l, WATER);
      const [, biot, center, surface] = readoutRows(solve(WATER), false);
      for (const i of [0, 1, 2]) {
        expect(place(i, NAMES[i]!), `${width}, ${NAMES[i]}`).toEqual(['üst']);
        expect([place(i, `${center!.cells[i]} °C`), place(i, `${surface!.cells[i]} °C`), place(i, `Bi ${biot!.cells[i]}`)], `${width}, küre ${i}`).toEqual([['üst'], ['alt'], ['alt']]);
        expect([place(i, 'merkez'), place(i, 'yüzey')]).toEqual([['üst'], ['alt']]);
      }
    }
    expect([...failures].slice(0, 12)).toEqual([]);
  });

  it('kilitliyken küreler başlangıçtaki hâlindedir: halka, değer, süre ve Bi yazmaz', () => {
    for (const p of [START, WATER]) {
      const { rings, discs, recording } = draw(layoutFor(330), p, true);
      expect(rings.flat()).toEqual([]);
      expect(discs.map((disc) => disc.map((s) => s.color))).toEqual([[HOT], [HOT], [HOT]]);
      expect(recording.texts.map(({ text }) => text.replace(/\s/g, ' '))).toEqual([
        ...NAMES, `${p.medium === 'su' ? 'akan su' : 'durgun hava'}, çap 4 cm`, 'başta 80 °C', 'ortam 20 °C',
      ]);
      // Ad kilitliyken de kendi küresinin üstündedir.
      for (const width of WIDTHS) {
        const { place } = draw(layoutFor(width), p, true);
        expect(NAMES.map((name, i) => place(i, name)), `${width}`).toEqual([['üst'], ['üst'], ['üst']]);
      }
    }
  });
});

describe('üç küre metinleri', () => {
  const squash = (text: string) => text.replace(/\s/g, ' ');

  it('tablo: değerler elle hesaplananlardır; ortam değişince birim aynı kalır, süreler doğrudan karşılaştırılır; kilitliyken yalnızca k yazar', () => {
    const rows = (p: LumpedParams, locked = false) => readoutRows(solve(p), locked).map((row) => [row.label, ...row.cells]);
    expect(rows(WATER)).toEqual([
      ['k (W/(m·K))', '400', '15', '0,5'],
      ['Bi', '0,01667', '0,444', '13,33'],
      ['Merkez (°C)', '57,1', '73,1', '80,0'],
      ['Yüzey (°C)', '56,2', '51,1', '31,4'],
      // 17,2 s, 30,8 s ve 419,5 s
      ['Merkezin ortamla farkı yarıya iner (dk)', '0,3', '0,5', '7,0'],
    ]);
    expect(rows({ ...START, time: 0.7 }).slice(1)).toEqual([
      ['Bi', '0,00017', '0,004', '0,13'],
      ['Merkez (°C)', '49,8', '50,0', '55,1'],
      ['Yüzey (°C)', '49,8', '49,8', '49,0'],
      ['Merkezin ortamla farkı yarıya iner (dk)', '27,7', '28,0', '34,8'],
    ]);
    // h büyüdükçe satırdaki üç sayı da her çapta küçülür: hızlanan küre tabloda yavaşlamış görünmez.
    const slower: string[] = [];
    for (const d of grid(LUMPED_RANGES.d)) {
      const [air, blown, water] = (['hava', 'uflenen', 'su'] as const).map((medium) => rows({ ...START, medium, d }).at(-1)!);
      expect([blown![0], water![0]]).toEqual([air![0], air![0]]);
      const minutes = (cell: string) => Number(cell.replace(',', '.'));
      for (const i of [1, 2, 3]) if (!(minutes(air![i]!) > minutes(blown![i]!) && minutes(blown![i]!) > minutes(water![i]!))) slower.push(`${d} cm: ${air![i]}, ${blown![i]}, ${water![i]}`);
    }
    expect(slower).toEqual([]);
    const locked = rows(WATER, true);
    expect(locked[0]).toEqual(['k (W/(m·K))', '400', '15', '0,5']);
    expect(new Set(locked.slice(1).flatMap((row) => row.slice(1)))).toEqual(new Set(['—']));
  });

  it('özet ve tuvalin adı her kontrolle değişir; kilitliyken sonucu söylemez', () => {
    const say = (p: LumpedParams, locked = false) => [summaryText(p, solve(p), locked), stageLabel(p, solve(p), locked)].map(squash);
    const [summary, label] = say(WATER);
    expect(summary).toBe('Akan suda çapı 4 cm olan küreler, 12 s sonra: merkez sıcaklığı bakırda 57,1 °C, çelikte 73,1 °C, patateste 80,0 °C. Halka sayısı bakırda 0, çelikte 2, patateste 4.');
    expect(label).toBe(
      "Yan yana üç küre kesiti: bakır, paslanmaz çelik ve patates. Çapları 4 cm. Akan suda 12 s geçti. Halka sayısı bakırda 0, çelikte 2, patateste 4; her halka, merkezden dışarı 10 °C'lik bir düşüştür. Değerler tabloda.",
    );
    for (const patch of [{ time: 0.55 }, { medium: 'uflenen' }, { d: 4.5 }] as Array<Partial<LumpedParams>>) {
      const [other, name] = say({ ...WATER, ...patch });
      expect([other === summary, name === label], JSON.stringify(patch)).toEqual([false, false]);
    }
    for (const text of say(WATER, true)) expect(text).not.toMatch(/merkez sıcaklığı|Halka|57,1|73,1/);
    expect(lumpedSim.params.find(({ id }) => id === 'time')).toMatchObject({ kind: 'number', unit: 'τ' });
    const time = lumpedSim.params[0]!;
    expect(time.kind === 'number' && time.valueText?.(0.7)).toBe('0,70 zaman sabiti');
  });

  it('kesitler önbellekten de doğru gelir: araya başka durum girince yeniden hesaplanır', () => {
    const rings = (p: LumpedParams) => sectionsOf(p).map((section) => section.rings.length);
    expect([rings(WATER), rings(WATER), rings(START), rings({ ...WATER, d: 10, time: 1 }), rings(WATER)]).toEqual([[0, 2, 4], [0, 2, 4], [0, 0, 0], [0, 3, 5], [0, 2, 4]]);
  });
});
