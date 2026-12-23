import { describe, expect, it } from 'vitest';
import { stage } from '@/components/sims/truss/stage';
import { HIDDEN, LEGEND, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/truss/text';
import { trussSim, type TrussParams } from '@/lib/sim/truss.sim';
import type { DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';
import { barsCut, byJoints, cutPlace, type JointBar, type JointKind } from './support/truss-joints';
import { clashesOf, crossingOf, drawTruss, INK, pinsOf, type DrawnArrow, type Drawing, type Spot } from './support/truss-scene';

/** 262: 320 px telefon; 330: 390 px; 519/520: eşiğin iki yanı; 640 ve üstü: geniş ekran (1280 px'te 842) */
const WIDTHS = [262, 288, 330, 358, 420, 519, 520, 599, 640, 760, 860];
const KINDS: JointKind[] = ['top', 'diagonal', 'bottom'];
const CUTS = [2, 3, 4, 5, 6, 7];
const STATES: TrussParams[] = [3, 6, 9].flatMap((a) => CUTS.flatMap((cut) => KINDS.map((seek) => ({ cut, seek, a }))));
const START: TrussParams = { cut: 2, seek: 'diagonal', a: 6 };
const solve = (p: TrussParams) => trussSim.solve({ ...p });
const plain = (text: string) => text.replace(/\s/g, ' ');
const comma = (value: number) => String(Math.abs(value)).replace('.', ',');
const nameOf = (p: TrussParams, width?: number) => `${JSON.stringify(p)}${width ? ` ${width} px` : ''}`;
const near = (a: number, b: number, slack = 1e-6) => Math.abs(a - b) <= slack;

/** Büyütmedeki kesim çizgisinin x'i ve sol parçanın kesilen üç çubuğu, çizimden */
function cutOf({ shapes, l }: Drawing) {
  const line = shapes.find(({ color, dash, top }) => color === INK.cut && dash.length > 0 && top > l.zoom.box.top)!;
  const x = line.left;
  const steel = shapes.filter(({ kind, color, alpha, lineWidth, right }) => kind === 'stroke' && color === '#8e9bb5' && alpha === 1 && lineWidth > 5 && near(right, x));
  const bars = steel.map(({ points: [a, b] }) => (near(a![0], x) ? { inner: b!, end: a! } : { inner: a!, end: b! }));
  const flat = bars.filter(({ inner, end }) => near(inner[1], end[1])).sort((a, b) => a.end[1] - b.end[1]);
  const slanted = bars.filter(({ inner, end }) => !near(inner[1], end[1]));
  return { x, bars: { top: flat[0]!, bottom: flat[1]!, diagonal: slanted[0]! }, count: bars.length };
}
/** Büyütmedeki çubuk kuvveti okları: yatay ikisinden üstteki ve alttaki başlıkların, eğik olan çaprazındır. */
function pullsOf(d: Drawing) {
  const cut = cutOf(d);
  const arrows = d.zoom.filter(({ color }) => color === INK.tension || color === INK.compression);
  const middle = (cut.bars.top.end[1] + cut.bars.bottom.end[1]) / 2;
  const flat = ({ tail, tip }: DrawnArrow) => near(tail[1], tip[1]);
  const of = (kind: JointKind) => arrows.filter((arrow) => (kind === 'diagonal' ? !flat(arrow) : flat(arrow) && arrow.tip[1] < middle === (kind === 'top')));
  return { cut, arrows, top: of('top'), diagonal: of('diagonal'), bottom: of('bottom') };
}
const lengthOf = ({ tail, tip }: DrawnArrow) => Math.hypot(tip[0] - tail[0], tip[1] - tail[1]);
/** Üstteki köprünün üstündeki yatay, kesiksiz pembe parçalar: moment kolları, satır satır (sol uç, sağ uç) */
function armsOf({ shapes, l }: Drawing): Array<[number, number]> {
  const rows = new Map<number, DrawnShape[]>();
  for (const shape of shapes) if (shape.kind === 'stroke' && shape.color === INK.pin && shape.dash.length === 0 && shape.top === shape.bottom && shape.top < l.zoom.box.top) rows.set(shape.top, [...(rows.get(shape.top) ?? []), shape]);
  return [...rows].sort(([a], [b]) => a - b).map(([, parts]) => [Math.min(...parts.map(({ left }) => left)), Math.max(...parts.map(({ right }) => right))]);
}
/** Üstteki köprünün x ekseni, iki mesnedin tepki okundan: piksel -> metre */
function metresOf({ over }: Drawing): (x: number) => number {
  const ups = over.filter(({ tail, tip }) => tip[1] < tail[1]).map(({ tip }) => tip[0]).sort((a, b) => a - b);
  return (x) => ((x - ups[0]!) / (ups[1]! - ups[0]!)) * 12;
}
/** Aranmayan iki çubuğun ortak düğümü, düğüm listesinden */
const meeting = (p: TrussParams): Spot => {
  const [first, second] = KINDS.filter((kind) => kind !== p.seek).map((kind) => barsCut(p.cut, p.a)[kind]) as [JointBar, JointBar];
  return [first.from, first.to].find((node) => [second.from, second.to].some((other) => other.join() === node.join()))!;
};
/** "N × 2 − 12 × 7,5 + 24 × 1,5 = 0" yazısının sol yanı, N yerine sayı konunca */
function leftSide(equation: string, n: number): number {
  const [left, right] = equation.split('=').map((part) => part.trim());
  expect(right).toBe('0');
  expect(left!.match(/N/g)).toHaveLength(1);
  return [...left!.replace(/\s/g, '').matchAll(/([+−]?)([^+−]+)/gu)].reduce((sum, [, sign, term]) => {
    const value = term!.split('×').reduce((product, factor) => product * (factor === 'N' ? n : Number(factor.replace(',', '.'))), 1);
    return sum + (sign === '−' ? -value : value);
  }, 0);
}

describe('kafes görünümü: yerleşim', () => {
  // Geniş ekranda pencere alçaksa kutu en küçük boyuna (400 px) iner: 1280x800'de çizim 424-442 px'tir.
  it.each([...WIDTHS.map((width) => [width, undefined] as const), ...[520, 640, 760, 842].map((width) => [width, stage.min] as const)])(
    'yazılar birbirine, çubuklara, oklara, raptiyeye, ölçü çizgilerine ve kenara binmez: %i px',
    (width, height) => {
      const found = new Map<string, string>();
      for (const [name, measure] of Object.entries({ dejavuMeasure, narrowMeasure, wideSpacingMeasure }))
        for (const p of STATES)
          for (const locked of p.cut === 2 && p.seek === 'diagonal' ? [false, true] : [false])
            for (const hit of clashesOf(drawTruss(p, { width, height, locked, measure }))) found.set(`${name} ${hit}`, `${nameOf(p)}${locked ? ' kilitli' : ''}`);
      expect([...found].slice(0, 12)).toEqual([]);
    },
  );

  it('oklar tuvalin içinde kalır, çapraz oku başlıkların arasında; ölçek durumdan duruma değişmez', () => {
    for (const width of WIDTHS) {
      const wrong: string[] = [];
      const units = new Set<string>();
      for (const p of STATES) {
        const d = drawTruss(p, { width });
        const { cut, arrows, diagonal } = pullsOf(d);
        for (const { tail, tip } of [...arrows, ...d.zoom, ...d.over]) for (const [x, y] of [tail, tip]) if (x < 0 || x > d.l.zoom.box.right && y > d.l.zoom.box.top || y > d.l.zoom.box.bottom) wrong.push(`ok taşıyor ${nameOf(p, width)}`);
        const ys = [diagonal[0]!.tail[1], diagonal[0]!.tip[1]];
        if (Math.min(...ys) < cut.bars.top.end[1] + 3 || Math.max(...ys) > cut.bars.bottom.end[1] - 3) wrong.push(`çapraz oku başlığa değiyor ${nameOf(p, width)}`);
        for (const kind of KINDS) {
          const { force } = barsCut(p.cut, p.a)[kind];
          units.add((lengthOf(pullsOf(d)[kind][0]!) / Math.abs(force)).toFixed(6));
        }
      }
      expect(wrong.slice(0, 5)).toEqual([]);
      expect([...units], `${width} px: kN başına piksel`).toHaveLength(1);
    }
  });

  it('390 px telefonda ana etki: 15 kN\'luk çapraz oku en az 40 piksel; gösteride kesim köprüde 70 pikselden çok yürür', () => {
    const [start, end] = [drawTruss(START), drawTruss({ ...START, cut: 4 })];
    for (const d of [start, end]) expect(lengthOf(pullsOf(d).diagonal[0]!)).toBeGreaterThanOrEqual(40);
    const line = (d: Drawing) => d.shapes.find(({ color, dash }) => color === INK.cut && dash.length > 0)!.left;
    expect(line(end) - line(start)).toBeGreaterThan(70);
  });
});

describe('kafes görünümü: çizim modelin söylediğini söyler (54 durum, düğüm yönteminin sayılarına karşı)', () => {
  it('üç kesik uçta üç ok: çekmede uçtan dışarı ve turuncu, basmada uca doğru ve mavi; dış kuvvetlerle birlikte sıfıra toplanır', () => {
    const wrong: string[] = [];
    for (const width of [330, 760])
      for (const p of STATES) {
        const d = drawTruss(p, { width });
        const pulls = pullsOf(d);
        const say = (what: string) => wrong.push(`${what} ${nameOf(p, width)}`);
        expect([pulls.arrows.length, pulls.cut.count, pulls.top.length, pulls.diagonal.length, pulls.bottom.length], nameOf(p, width)).toEqual([3, 3, 1, 1, 1]);
        const unit = lengthOf(pulls.diagonal[0]!) / Math.abs(barsCut(p.cut, p.a).diagonal.force);
        const sum = [0, 0];
        for (const kind of KINDS) {
          const arrow = pulls[kind][0]!;
          const { inner, end } = pulls.cut.bars[kind];
          const { force } = barsCut(p.cut, p.a)[kind];
          const [dx, dy] = [arrow.tip[0] - arrow.tail[0], arrow.tip[1] - arrow.tail[1]];
          const bar = Math.hypot(end[0] - inner[0], end[1] - inner[1]);
          // Sol parçanın içinden kesik uca giden yöne izdüşüm: artıysa ok parçadan dışarı çeker.
          const outward = (dx * (end[0] - inner[0]) + dy * (end[1] - inner[1])) / bar;
          if (!near(outward, force * unit, 1e-4)) say(`${kind}: ${outward / unit} kN yerine ${force} kN`);
          if (arrow.color !== (force > 0 ? INK.tension : INK.compression)) say(`${kind}: renk`);
          // Ok kesimin sağındadır; kesik uca yakın ucu çekmede kuyruk, basmada baştır.
          if (Math.min(arrow.tail[0], arrow.tip[0]) < pulls.cut.x) say(`${kind}: ok kesimin solunda`);
          const close = force > 0 ? arrow.tail : arrow.tip;
          if (Math.hypot(close[0] - end[0], close[1] - end[1]) > 4) say(`${kind}: kesik uçta değil`);
          sum[0]! += dx / unit;
          sum[1]! -= dy / unit;
        }
        const outside = byJoints(p.a).reactions.left - (p.a < cutPlace(p.cut) ? 24 : 0);
        if (!near(sum[0]!, 0, 1e-4) || !near(sum[1]! + outside, 0, 1e-4)) say(`toplam ${sum} dış ${outside}`);
        // Aranan ok belirgin, denklemden düşen ikisi soluktur.
        for (const kind of KINDS) if (kind === p.seek ? pulls[kind][0]!.alpha !== 1 : pulls[kind][0]!.alpha > 0.5) say(`${kind}: belirginlik`);
      }
    expect(wrong.slice(0, 6)).toEqual([]);
  });

  it('raptiye, soluk iki okun doğrularının kesiştiği yerdedir: aranmayan iki çubuğun düğümü; çapraz aranırken yoktur', () => {
    let outside = 0;
    for (const width of [330, 760])
      for (const p of STATES) {
        const d = drawTruss(p, { width });
        const pins = pinsOf(d);
        const pulls = pullsOf(d);
        const [first, second] = KINDS.filter((kind) => kind !== p.seek).map((kind) => pulls[kind][0]!) as [DrawnArrow, DrawnArrow];
        const crossing = crossingOf([first.tail, first.tip], [second.tail, second.tip]);
        if (p.seek === 'diagonal') {
          expect(crossing, nameOf(p)).toBeNull();
          expect([pins, d.shapes.filter(({ color }) => color.includes('255 0 170') || color === INK.pin), d.texts.filter(({ color }) => color === INK.pin)]).toEqual([[], [], []]);
          continue;
        }
        expect(pins, nameOf(p)).toHaveLength(2);
        const [over, zoom] = [...pins].sort((a, b) => a[1] - b[1]) as [Spot, Spot];
        expect(zoom, nameOf(p, width)).toEqual([expect.closeTo(crossing![0], 4), expect.closeTo(crossing![1], 4)]);
        const [nodeX, nodeY] = meeting(p);
        expect(metresOf(d)(over[0]), nameOf(p, width)).toBeCloseTo(nodeX, 6);
        // Üstteki köprüde de düğümün üstündedir: üst düğümler alttakilerin 2 m üstünde çizilir.
        const nodes = d.shapes.filter(({ kind, color, points, top }) => kind === 'fill' && color === INK.external && points.length === 2 && top < d.l.zoom.box.top);
        expect(nodes.some(({ left, right, top, bottom }) => near((left + right) / 2, over[0]) && near((top + bottom) / 2, over[1])), nameOf(p, width)).toBe(true);
        expect(over[1] < (d.l.over.base + d.l.arms.left) / 2 + 10, nameOf(p, width)).toBe(nodeY === 2);
        // Kesimin sağındaysa sol parçanın dışındadır; model ile aynı bayrak.
        expect(zoom[0] > pulls.cut.x, nameOf(p, width)).toBe(solve(p).outside);
        if (zoom[0] > pulls.cut.x) outside++;
      }
    expect(outside).toBe(2 * 18);
  });

  it('tuvaldeki denklem, düğüm yönteminin kuvvetiyle sağlanır; sayıları çizilen kollardır', () => {
    for (const width of [262, 330, 860])
      for (const p of STATES) {
        const d = drawTruss(p, { width, measure: dejavuMeasure });
        const { force } = barsCut(p.cut, p.a)[p.seek];
        const equation = d.said.find((text) => text.endsWith('= 0'))!;
        expect(leftSide(equation, force), `${equation} ${nameOf(p, width)}`).toBeCloseTo(0, 9);
        // Çekme varsayımı ters çevrilmiş kuvvetle denklem sağlanmaz: işaret denklemin kendisindedir.
        expect(Math.abs(leftSide(equation, -force))).toBeGreaterThan(1);
        expect(d.said, nameOf(p, width)).toContain(`N = ${force < 0 ? '−' : ''}${comma(force)} kN`);
        expect(d.said.some((text) => text === `${comma(force)} kN ${force > 0 ? 'çekme' : 'basma'}` || (width < 520 && text === `${comma(force)} kN`)), nameOf(p, width)).toBe(true);

        const metres = metresOf(d);
        const arms = armsOf(d).map(([left, right]) => [metres(left), metres(right)].map((value) => Math.round(value * 1e6) / 1e6));
        if (p.seek === 'diagonal') {
          expect(arms).toEqual([]);
          continue;
        }
        // Tablonun "saat yönünde" dediği moment, saat yönünün tersini artı alan denklemde eksiyle durur.
        expect(leftSide(equation, 0), `${equation} ${nameOf(p, width)}`).toBeCloseTo(-(solve(p).m as number), 9);
        const [pin] = meeting(p);
        const loaded = p.a < cutPlace(p.cut) && pin > p.a;
        expect(arms, nameOf(p, width)).toEqual([...(loaded ? [[p.a, pin]] : []), [0, pin]]);
        const pink = d.texts.filter(({ color }) => color === INK.pin).map(({ text }) => plain(text));
        expect(pink.sort(), nameOf(p, width)).toEqual([...(loaded ? [`${comma(pin - p.a)} m`] : []), `${comma(pin)} m`, '2 m'].sort());
        // Uzun yazılışta kollar çarpan olarak durur; 320 px telefonda dört çarpan sığmaz, çarpımlar yazılır.
        if (width > 262 || !loaded) expect(equation, nameOf(p, width)).toContain(`− ${comma(byJoints(p.a).reactions.left)} × ${comma(pin)}`);
        if (width > 262 && loaded) expect(equation, nameOf(p, width)).toContain(`+ 24 × ${comma(pin - p.a)} = 0`);
      }
  });

  it('aranan başlığın kolu raptiyeden onun okuna iner: 2 m', () => {
    for (const p of STATES.filter(({ seek }) => seek !== 'diagonal')) {
      const d = drawTruss(p);
      const zoom = pinsOf(d).sort((a, b) => a[1] - b[1])[1]!;
      const parts = d.shapes.filter(({ kind, color, dash, left, right, top }) => kind === 'stroke' && color === INK.pin && dash.length === 0 && left === right && top >= d.l.zoom.box.top);
      expect(Math.min(...parts.map(({ left }) => left)), nameOf(p)).toBeCloseTo(zoom[0], 6);
      const ends = [Math.min(...parts.map(({ top }) => top)), Math.max(...parts.map(({ bottom }) => bottom))];
      const line = pullsOf(d)[p.seek][0]!.tip[1];
      expect(ends, nameOf(p)).toEqual([expect.closeTo(Math.min(zoom[1], line), 6), expect.closeTo(Math.max(zoom[1], line), 6)]);
    }
  });

  it('çaprazın düşeyi sol parçadaki düşey toplamı karşılar: tepki kadar aşağı, yük geçilince yukarı', () => {
    for (const width of [330, 760])
      for (const p of STATES.filter(({ seek }) => seek === 'diagonal')) {
        const d = drawTruss(p, { width });
        const [diagonal] = pullsOf(d).diagonal as [DrawnArrow];
        const outside = byJoints(p.a).reactions.left - (p.a < cutPlace(p.cut) ? 24 : 0);
        const unit = lengthOf(diagonal) / Math.abs(barsCut(p.cut, p.a).diagonal.force);
        const [leg, ...others] = d.zoom.filter(({ color, width: thick }) => color === INK.external && thick === 2);
        expect(others).toEqual([]);
        expect((leg!.tip[1] - leg!.tail[1]) / unit, nameOf(p, width)).toBeCloseTo(outside, 6);
        expect([leg!.tail[1], leg!.tip[1]]).toEqual([diagonal.tail[1], diagonal.tip[1]]);
        expect(d.said).toContain(`düşeyi ${comma(outside)} kN`);
      }
  });

  it('dış kuvvetler: yük düğümünden aşağı, tepkiler mesnetlere yukarı, boyları oranlı; kesimin sağındakiler soluk', () => {
    for (const p of STATES.filter(({ seek }) => seek === 'top')) {
      const d = drawTruss(p);
      const metres = metresOf(d);
      const { left, right } = byJoints(p.a).reactions;
      const drawn = d.over.map(({ tail, tip, alpha }) => ({ at: Math.round(metres(tip[0]) * 1e6) / 1e6, up: tail[1] - tip[1], on: alpha === 1 }));
      const unit = -drawn.find(({ up }) => up < 0)!.up / 24;
      const x = cutPlace(p.cut);
      expect(drawn.map(({ at, up, on }) => ({ at, kN: Math.round((up / unit) * 1e6) / 1e6, on })).sort((a, b) => a.at - b.at), nameOf(p)).toEqual(
        [{ at: 0, kN: left, on: true }, { at: p.a, kN: -24, on: p.a < x }, { at: 12, kN: right, on: false }],
      );
      expect(d.over.every(({ color }) => color === INK.external)).toBe(true);
      expect(d.said.filter((text) => /^\d+ kN$/.test(text))).toEqual(expect.arrayContaining([`${left} kN`, `${right} kN`, '24 kN']));
      // Kesimin yeri, çizginin kendisinden.
      expect(metres(d.shapes.find(({ color, dash }) => color === INK.cut && dash.length > 0)!.left)).toBeCloseTo(x, 6);
      // Büyütmede görünen dış kuvvetler aynı ölçekte: yük yalnızca sol parçadaysa vardır.
      const unitBelow = lengthOf(pullsOf(d).top[0]!) / Math.abs(barsCut(p.cut, p.a).top.force);
      const below = d.zoom.filter(({ color }) => color === INK.external).map(({ tail, tip }) => Math.round(((tail[1] - tip[1]) / unitBelow) * 1e6) / 1e6);
      expect(below.sort((a, b) => a - b), nameOf(p)).toEqual([...(p.a < x && p.a > x - 2.3 ? [-24] : []), ...(p.cut === 2 ? [left] : [])]);
    }
  });

  it('üstteki köprüde yalnızca aranan türdeki çubuklar renklidir; kalınlıkları kuvvetle orantılı, sağ parça soluk', () => {
    for (const p of STATES) {
      const d = drawTruss(p);
      const metres = metresOf(d);
      const x = cutPlace(p.cut);
      const strokes = d.shapes.filter(({ kind, points, bottom, color, dash, lineWidth }) => kind === 'stroke' && points.length === 2 && bottom < d.l.zoom.box.top && dash.length === 0 && [INK.tension, INK.compression, '#8e9bb5'].includes(color as never) && lineWidth > 0.5);
      for (const { kind, from, to, force } of byJoints(p.a).bars) {
        const parts = strokes.filter(({ left, right, points }) => metres(left) > from[0] - 1e-6 && metres(right) < to[0] + 1e-6 && (kind === 'diagonal' ? points[0]![1] !== points[1]![1] : points[0]![1] === points[1]![1]) && (kind === 'diagonal' || (points[0]![1] < (d.l.over.base + 42) / 2) === (kind === 'top')));
        expect(parts.length, `${kind} ${from} ${nameOf(p)}`).toBe(from[0] < x && x < to[0] ? 2 : 1);
        for (const part of parts) {
          const own = kind === p.seek;
          expect([part.color, part.lineWidth, part.alpha === 1], `${kind} ${from} ${nameOf(p)}`).toEqual([
            own ? (force > 0 ? INK.tension : INK.compression) : '#8e9bb5', own ? expect.closeTo(Math.abs(force) / 4, 6) : 2, metres(part.right) <= x + 1e-6,
          ]);
        }
      }
    }
  });
});

describe('kafes görünümü: kayma, kilit ve metin', () => {
  it('kesim çaprazdan çapraza kayarken her ara yerde, düğümün tam üstünde de, orada kestiği çubukların kuvvetleri çizilir', () => {
    for (let step = 0; step <= 150; step++) {
      const x = 2.25 + step * 0.05;
      const at = Math.round(x * 100) / 100;
      const cut = Math.floor(at / 1.5 + 1e-9) + 1;
      const d = drawTruss({ cut, seek: 'bottom', a: 6 }, { x: at });
      const pulls = pullsOf(d);
      const { top, bottom } = barsCut(cut, 6);
      expect(pulls.arrows, `${at} m`).toHaveLength(3);
      const unit = lengthOf(pullsOf(drawTruss({ cut: 4, seek: 'bottom', a: 6 })).bottom[0]!) / 27;
      expect([lengthOf(pulls.top[0]!) / unit, lengthOf(pulls.bottom[0]!) / unit], `${at} m`).toEqual([expect.closeTo(-top.force, 6), expect.closeTo(bottom.force, 6)]);
    }
  });

  it('parçalar açılırken sağ parça kesimden uzaklaşır; kapalıyken bitişiktir', () => {
    const right = (open: number) => {
      const d = drawTruss({ ...START, cut: 4 }, { open });
      const { x } = cutOf(d);
      const starts = d.shapes.filter(({ kind, color, lineWidth, left, right: end }) => kind === 'stroke' && color === '#8e9bb5' && lineWidth > 5 && left >= x - 1e-6 && end > x + 1);
      return Math.min(...starts.map(({ left }) => left)) - x;
    };
    expect(right(0)).toBeCloseTo(0, 6);
    expect(right(1)).toBeGreaterThan(50);
    expect(right(0.5)).toBeCloseTo(right(1) / 2, 6);
  });

  it('kilitliyken köprü bütündür: kesim, raptiye, renkli çubuk, çubuk kuvveti ve denklem yoktur; aranan çubuk da belli olmaz', () => {
    const hidden = [INK.tension, INK.compression, INK.pin, INK.cut] as string[];
    for (const seek of KINDS) {
      const d = drawTruss({ ...START, seek }, { locked: true });
      expect([...d.said].sort(), seek).toEqual(['A', 'B', '12 kN', '12 kN', '24 kN', '3 m', '3 m', '3 m', '3 m', '2 m'].sort());
      expect(d.shapes.filter(({ color }) => hidden.includes(color) || color.includes('255 0 170')), seek).toEqual([]);
      expect(d.zoom).toEqual([]);
      // Soluk parça da yoktur: kesimin yeri belli olmaz.
      expect(d.shapes.filter(({ alpha }) => alpha !== 1)).toEqual([]);
    }
    const q = solve(START);
    expect(readoutRows(q, true).map(({ value }) => plain(value))).toEqual(['12 kN', HIDDEN, HIDDEN, HIDDEN, HIDDEN]);
    for (const text of [stageLabel(START, q, true), summaryText(START, q, true)]) expect(plain(text)).not.toMatch(/15|çeki|bası|çekme|basma|raptiye/iu);
  });

  it('tablo, resmin adı ve özet 54 durumda düğüm yönteminin söylediğini söyler', () => {
    for (const p of STATES) {
      const q = solve(p);
      const { force } = barsCut(p.cut, p.a)[p.seek];
      const { left } = byJoints(p.a).reactions;
      const loaded = p.a < cutPlace(p.cut);
      const v = left - (loaded ? 24 : 0);
      const signed = (value: number) => `${value < 0 ? '−' : ''}${comma(value)}`;
      const name = { top: 'Üst başlık', diagonal: 'Çapraz', bottom: 'Alt başlık' }[p.seek];
      const result = `${name} ${comma(force)} kN ile ${force > 0 ? 'çekiliyor' : 'basılıyor'}.`;
      const place = `Yük 24 kN, sol mesnetten ${p.a} m uzaktaki alt düğümde asılı. Kesim soldan ${p.cut}. çaprazdan geçiyor.`;
      let how = `İki başlık paralel olduğu için raptiye yok. Sol parçadaki dış kuvvetlerin düşey toplamı ${comma(v)} kN, ${v > 0 ? 'yukarı' : 'aşağı'}.`;
      let moment = 'raptiye yok';
      if (p.seek !== 'diagonal') {
        const [pin] = meeting(p);
        // Saat yönünün tersi artı: raptiyenin solundaki sol tepki eksi, yük artı döndürür. Toplam hep eksidir: saat yönünde.
        const turn = -left * pin + (loaded ? 24 * (pin - p.a) : 0);
        expect(turn, nameOf(p)).toBeLessThan(0);
        moment = `${comma(turn)} kN·m`;
        how = `Raptiye sol mesnetten ${comma(pin)} m uzakta, sol parçanın ${pin > cutPlace(p.cut) ? 'dışında' : 'üstünde'}. Sol parçadaki dış kuvvetlerin ona göre momenti saat yönünde ${moment}.`;
      }
      // Yer darsa denklemin kısası çizilir; en kısasında M'nin kendisi yazar. Hepsi aynı dengedir.
      for (const equation of sceneTexts(q, p.seek).equation) expect(leftSide(plain(equation), force), `${equation} ${nameOf(p)}`).toBeCloseTo(0, 9);
      expect(plain(summaryText(p, q, false))).toBe(`${place} ${how} ${result}`);
      expect(plain(stageLabel(p, q, false))).toBe(`İki ucundan mesnetli, dört gözlü kafes köprü. Gözler 3 m, yükseklik 2 m. ${place} ${how} ${result}`);
      expect(readoutRows(q, false).map(({ value }) => plain(value)), nameOf(p)).toEqual([`${left} kN`, `${signed(v)} kN`, moment, `${signed(force)} kN`, force > 0 ? 'çekme' : 'basma']);
    }
  });

  it('özet her kontrolle değişir; tablo ve lejant neyi gösterdiğini adıyla söyler', () => {
    expect(readoutRows(solve(START), false).map(({ label, symbol, sub }) => `${label} ${symbol}${sub}`.trim())).toEqual([
      'Sol tepki RA', 'Solda düşey dış kuvvet toplamı V', 'Raptiyeye göre momentleri, saat yönünde M', 'Aranan çubuğun kuvveti N', 'Çekme mi, basma mı?',
    ]);
    const said = (p: TrussParams) => summaryText(p, solve(p), false);
    for (const change of [{ cut: 3 }, { seek: 'top' }, { a: 9 }] as const) expect(said({ ...START, ...change }), JSON.stringify(change)).not.toBe(said(START));
    expect(Object.fromEntries(LEGEND.map(({ swatch, text }) => [swatch, text]))).toEqual({
      tension: 'Çekme: ok kesik uçtan dışarı',
      compression: 'Basma: ok kesik uca doğru',
      pin: 'Raptiye: moment aldığın nokta',
      cut: 'Kesim: altta yakından, sağı soluk',
      external: 'Yük ve mesnet tepkileri',
      map: 'Üstte renkli çubuk: kalınlığı kuvveti kadar',
    });
  });
});
