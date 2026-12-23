import { describe, expect, it } from 'vitest';
import { drum, layoutOf, ropeWidth, sceneOf, TILT, type Layout, type Scene } from '@/components/sims/capstan/geometry';
import { HAND, handScale, labelBox, placeLabels, type Label } from '@/components/sims/capstan/labels';
import { HIDDEN, LEGEND, readoutRows, stageLabel, stageTexts } from '@/components/sims/capstan/text';
import { THINGS, thingOf, type Thing } from '@/components/sims/capstan/things';
import type { Box, Measure } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { capstanSim, type CapstanParams } from '@/lib/sim/capstan.sim';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const TURNS = [0.5, 1, 1.5, 2, 2.5, 3];
const MUS = [0.1, 0.15, 0.2, 0.25, 0.3, 0.35, 0.4];
const DIAMETERS = [20, 40, 60];
const GRID: CapstanParams[] = TURNS.flatMap((turns) => MUS.flatMap((mu) => DIAMETERS.map((d) => ({ turns, mu, d }))));
const solve = (p: CapstanParams) => capstanSim.solve({ ...p });
const at = (turns: number, mu = 0.3, d = 40): CapstanParams => ({ turns, mu, d });
const plain = (text: string) => text.replace(/\s/g, ' ');

const box = STAGES.capstan!;
/** 262: 320 px telefon; 332: 390 px; 519/520: eşiğin iki yanı; 842: 1280 px. Geniş ekranda kutu, pencere alçaksa en az boyuna iner. */
const LAYOUTS = [
  ...[262, 300, 332, 372, 440, 519, 520, 600, 700, 842].map((width) => layoutOf(width, Math.floor(stageBoxHeight(box, width)))),
  ...[560, 700, 842].map((width) => layoutOf(width, box.min)),
];
const [NARROW, PHONE, WIDE] = [262, 332, 842].map((width) => LAYOUTS.find((l) => l.width === width)!) as [Layout, Layout, Layout];
const MEASURES: Array<[string, Measure]> = [['geniş yazı', dejavuMeasure], ['dar yazı', narrowMeasure], ['geniş aralık', wideSpacingMeasure]];

type Point = readonly [x: number, y: number];
/** Çizilen dolgunun köşeleri: yolun kendisinden okunur. */
const pointsOf = (path: string): Point[] => [...path.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((match) => [Number(match[1]), Number(match[2])]);
const boxOf = (points: readonly Point[]): Box => ({
  left: Math.min(...points.map(([x]) => x)),
  right: Math.max(...points.map(([x]) => x)),
  top: Math.min(...points.map(([, y]) => y)),
  bottom: Math.max(...points.map(([, y]) => y)),
});
const hits = (a: Box, b: Box, slack = 0.5) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > slack && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > slack;
/** Dolgu, verilen x'te hangi yüksekliklerden geçiyor: üst ve alt kenarı */
function crossing(path: string, x: number): [top: number, bottom: number] {
  const points = pointsOf(path);
  const ys = points.flatMap(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length]!;
    return (x1 - x) * (x2 - x) < 0 ? [y1 + ((y2 - y1) * (x - x1)) / (x2 - x1)] : [];
  });
  return [Math.min(...ys), Math.max(...ys)];
}
const thickness = (path: string, x: number): number => {
  const [top, bottom] = crossing(path, x);
  return bottom - top;
};
/** Dolgunun kenarı boyunca 3 px'ten sık noktalar */
const edgeOf = (path: string): Point[] => {
  const points = pointsOf(path);
  return points.flatMap(([x1, y1], i) => {
    const [x2, y2] = points[(i + 1) % points.length]!;
    const steps = Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 3);
    return Array.from({ length: steps }, (_, k): Point => [x1 + ((x2 - x1) * k) / steps, y1 + ((y2 - y1) * k) / steps]);
  });
};

/** Yükün resmi askısıyla birlikte: halatın ucundan aşağı, ortası asılı halatta. */
const iconBox = (l: Layout, { half, height }: Thing): Box => ({ left: l.hang - half * l.icon, right: l.hang + half * l.icon, top: l.hook, bottom: l.hook + height * l.icon });
/** Çizilen parçalar; ürünün yazı yerleşiminden bağımsız kurulur. */
function solids(l: Layout, scene: Scene, p: CapstanParams): Array<[string, Box]> {
  const radius = (p.d / 2) * l.cm;
  const { to } = scene.tail;
  const s = handScale(l);
  return [
    ['baba', { left: l.axis - radius, right: l.axis + radius, top: l.rim - l.cap - 2 * TILT * (radius + l.cap), bottom: l.quay.foot }],
    ['el', { left: to.x - HAND.x * s, right: to.x + HAND.x * s, top: to.y - HAND.y * s, bottom: to.y + HAND.y * s }],
    ['makara', { left: l.edge - 8, right: l.hang, top: l.base, bottom: l.base + 2 * l.wheel }],
    ['yük', iconBox(l, thingOf(solve(p).mass as number))],
  ];
}
const labelsOf = (l: Layout, p: CapstanParams, measure: Measure = dejavuMeasure, locked = false): Label[] => placeLabels(l, sceneOf(l, p), stageTexts(p, solve(p)), measure, locked);

describe('halat babası: yerleşim', () => {
  it('126 durum, bütün genişliklerde ve üç yazı ölçüsünde yazılar birbirine, halata, babaya, ele, makaraya ve yüke binmez; taşmaz', () => {
    const found = new Set<string>();
    for (const l of LAYOUTS) {
      for (const p of GRID) {
        const scene = sceneOf(l, p);
        const parts = solids(l, scene, p);
        const ropes = [...scene.front, ...scene.back, ...scene.lead, scene.tail].flatMap(({ outline }) => edgeOf(outline));
        for (const [name, measure] of MEASURES) {
          const labels = placeLabels(l, scene, stageTexts(p, solve(p)), measure, false);
          const report = (text: string) => found.size < 30 && found.add(`${name} ${l.width}x${l.height}: ${text} ${JSON.stringify(p)}`);
          labels.forEach((label, i) => {
            const own = labelBox(label);
            if (own.left < 2 || own.right > l.width - 2 || own.top < 2 || own.bottom > l.height - 2) report(`${label.id} taşıyor`);
            if (label.size < 13) report(`${label.id} küçük`);
            for (const other of labels.slice(i + 1)) if (hits(own, labelBox(other))) report(`${label.id} ile ${other.id}`);
            for (const [part, area] of parts) if (hits(own, area)) report(`${label.id} ${part} üstünde`);
            if (ropes.some(([x, y]) => x > own.left && x < own.right && y > own.top && y < own.bottom)) report(`${label.id} halatın üstünde`);
            const onWall = ['load', 'mass', 'thing'].includes(label.id);
            if (onWall && (own.right > l.edge - 4 || own.top < l.quay.front + 2)) report(`${label.id} rıhtımın ön yüzünden taşıyor`);
          });
        }
      }
    }
    expect([...found]).toEqual([]);
  });
});

describe('halat babası: çizim', () => {
  /** Halatın logaritmik kalınlığı, elle: çekmenin elinkine oranı r iken */
  const widthFor = (l: Layout, r: number) => ropeWidth(l, 0) + (ropeWidth(l, 1) - ropeWidth(l, 0)) * Math.log(r);

  it('halat elden yüke doğru kalınlaşır; her tur aynı kalınlığı ekler, ek μ ile orantılıdır (dolgudan ölçülür)', () => {
    const wrong: string[] = [];
    for (const l of [NARROW, PHONE, WIDE]) {
      const perTurn = (mu: number) => (ropeWidth(l, 1) - ropeWidth(l, 0)) * mu * 2 * Math.PI;
      for (const p of GRID) {
        const { front, lead, tail } = sceneOf(l, p);
        const report = (text: string) => wrong.push(`${l.width} ${text} ${JSON.stringify(p)}`);
        const free = thickness(tail.outline, (tail.to.x + l.axis) / 2);
        const loaded = thickness(lead[0]!.outline, (l.axis + l.edge) / 2);
        if (Math.abs(free - widthFor(l, 1)) > 0.05 || Math.abs(loaded - widthFor(l, Math.exp(p.mu * 2 * Math.PI * p.turns))) > 0.05) report(`uçlar ${free} ${loaded}`);
        if (loaded <= free) report('yük tarafı ince');
        // Babanın önünde, eksenin biraz solunda: ardışık sarımlar arasında tam bir tur vardır.
        const x = l.axis - 0.3 * ((p.d / 2) * l.cm);
        const wraps = front.map(({ outline }) => outline).filter((path) => boxOf(pointsOf(path)).left < x - 1);
        const widths = wraps.map((path) => thickness(path, x));
        widths.slice(1).forEach((width, i) => {
          if (Math.abs(widths[i]! - width - perTurn(p.mu)) > 0.12 * perTurn(p.mu) + 0.15) report(`sarım ${i}: ${widths[i]} ile ${width}`);
        });
        // Sarımlar yükten ele doğru yükselir ve birbirine değmez.
        const spans = wraps.map((path) => crossing(path, x));
        spans.slice(1).forEach(([, bottom], i) => {
          if (bottom >= spans[i]![0] - 2) report(`sarım ${i} ile ${i + 1} değiyor`);
        });
      }
    }
    expect(wrong.slice(0, 6)).toEqual([]);
  });

  it('babanın sol kenarından geçen sarım sayısı tur sayısıdır (yarım tur da bir kez geçer); çarpan yazısı da o kadardır', () => {
    for (const l of [NARROW, WIDE]) {
      for (const p of GRID) {
        const { front } = sceneOf(l, p);
        const edge = l.axis - (p.d / 2) * l.cm;
        const passes = front.filter(({ outline }) => boxOf(pointsOf(outline)).left < edge).length;
        expect(passes, `${l.width} ${JSON.stringify(p)}`).toBe({ 0.5: 1, 1: 1, 1.5: 2, 2: 2, 2.5: 3, 3: 3 }[p.turns]);
        expect(labelsOf(l, p).filter(({ id }) => id.startsWith('factor'))).toHaveLength(passes);
      }
    }
  });

  it('el tam turda babanın solunda ve önünde, yarım turda sağında ve arkasındadır; halatı babadan uzağa çeker; yük hep sağda asılıdır', () => {
    for (const l of LAYOUTS) {
      for (const p of GRID) {
        const { tail, lead } = sceneOf(l, p);
        const [from, to] = [boxOf(pointsOf(tail.outline)), tail.to];
        const radius = (p.d / 2) * l.cm;
        const whole = Number.isInteger(p.turns);
        const where = `${l.width} ${JSON.stringify(p)}`;
        expect([tail.side, tail.behind], where).toEqual(whole ? [-1, false] : [1, true]);
        const s = handScale(l);
        if (whole) expect(to.x + HAND.x * s, where).toBeLessThan(l.axis - radius);
        else {
          expect(to.x - HAND.x * s, where).toBeGreaterThan(l.axis + radius);
          expect(to.x + HAND.x * s, where).toBeLessThan(l.edge);
        }
        expect(from.right - from.left, where).toBeGreaterThan(radius);
        // Yük tarafı: babanın önünden sağa, makaradan aşağı.
        const [across, , down] = lead.map(({ outline }) => boxOf(pointsOf(outline))) as [Box, Box, Box];
        expect(across.left, where).toBeCloseTo(l.axis, 0);
        expect(across.right, where).toBeCloseTo(l.hang - l.wheel, 1);
        expect((down.left + down.right) / 2, where).toBeCloseTo(l.hang, 1);
        expect(down.bottom, where).toBeCloseTo(l.hook + 1, 1);
      }
    }
  });

  it('çap yalnızca babanın enini değiştirir: sarımların yüksekliği ve kalınlığı, el, yük ve yazılar yerinde kalır', () => {
    for (const l of [NARROW, PHONE, WIDE]) {
      for (const turns of TURNS) {
        const [thin, middle, thick] = DIAMETERS.map((d) => sceneOf(l, at(turns, 0.3, d))) as [Scene, Scene, Scene];
        const width = (d: number) => {
          const { left, right } = boxOf([...drum(l.axis, (d / 2) * l.cm, l.rim, l.quay.foot).matchAll(/([\d.]+) (-?[\d.]+)(?=A|V)/g)].map((match) => [Number(match[1]), Number(match[2])] as const));
          return right - left;
        };
        expect(width(60) / width(20)).toBeCloseTo(3, 1);
        expect([thin.radius, middle.radius, thick.radius].map((radius) => radius / thin.radius)).toEqual([1, 2, 3].map((k) => expect.closeTo(k, 6)));
        const axisPoints = ({ front }: Scene) => front.map(({ centre }) => pointsOf(centre).reduce((best, point) => (Math.abs(point[0] - l.axis) < Math.abs(best[0] - l.axis) ? point : best))[1]);
        for (const other of [middle, thick]) {
          expect(other.lead).toEqual(thin.lead);
          expect(other.tail.to.x).toBeCloseTo(thin.tail.to.x, 6);
          expect(other.front.map(({ width: w }) => w)).toEqual(thin.front.map(({ width: w }) => expect.closeTo(w, 9)));
          axisPoints(other).forEach((y, i) => expect(Math.abs(y - axisPoints(thin)[i]!)).toBeLessThan(1.5));
        }
      }
      expect(DIAMETERS.map((d) => labelsOf(l, at(2, 0.3, d)).filter(({ id }) => !id.startsWith('between')).map(({ text }) => text))).toEqual(Array(3).fill(labelsOf(l, at(2)).filter(({ id }) => !id.startsWith('between')).map(({ text }) => text)));
    }
  });

  it('yük: kütlenin karşılığı doğru şeydir; askısıyla birlikte rıhtımın dışında ve çizimin içindedir', () => {
    // Izgaradaki 24 ayrı kütle [kg], elle eşlenmiş.
    const expected: Record<string, number[]> = {
      bavul: [14, 16, 19, 22, 26, 31, 36, 42],
      insan: [49, 67, 92, 108, 126],
      piyano: [172, 236, 276],
      at: [442, 517],
      otomobil: [829, 1135, 1554],
      kamyonet: [2489, 2912],
      kamyon: [5459, 7473, 19179],
    };
    const found: Record<string, number[]> = {};
    for (const mass of [...new Set(GRID.map((p) => Math.round(solve(p).mass as number)))].sort((a, b) => a - b)) (found[thingOf(mass).id] ??= []).push(mass);
    expect(found).toEqual(expected);
    expect(THINGS.map(({ text }) => text)).toEqual(['dolu bir bavul kadar', 'bir insan kadar', 'bir piyano kadar', 'bir at kadar', 'bir otomobil kadar', 'bir kamyonet kadar', 'bir kamyon kadar']);
    for (const l of LAYOUTS) {
      for (const thing of THINGS) {
        const area = iconBox(l, thing);
        expect([area.left > l.edge, area.right < l.width - 1, area.bottom < l.height - 2], `${l.width}x${l.height} ${thing.id}`).toEqual([true, true, true]);
      }
    }
    // Resmin bildirilen kutusu gerçekten çizilen köşeleri kapsar.
    for (const { id, parts, half, height } of THINGS) {
      for (const { d } of parts.filter(({ tone }) => tone === 'body')) {
        const points = [...d.matchAll(/[ML](-?[\d.]+)[ ,]?(-?[\d.]+)/g)].map((match) => [Number(match[1]), Number(match[2])] as const);
        for (const [x, y] of points) expect(Math.abs(x) <= half + 0.5 && y >= 0 && y <= height, `${id} ${x},${y}`).toBe(true);
      }
    }
  });

  it('gösteri telefonda bir sarım ekler, halatı kalınlaştırır ve yükü insandan ata çevirir; ara durumlarda da çizim bozulmaz', () => {
    const [before, after] = [sceneOf(PHONE, at(1)), sceneOf(PHONE, at(2))];
    expect(after.front.length - before.front.length).toBe(1);
    expect(before.tail.to.y - after.tail.to.y, 'el bir tur yukarı çıkar').toBeGreaterThanOrEqual(30);
    expect(after.lead[0]!.width - before.lead[0]!.width).toBeGreaterThan(2.5);
    const [person, horse] = [1, 2].map((turns) => iconBox(PHONE, thingOf(solve(at(turns)).mass as number))) as [Box, Box];
    expect((horse.right - horse.left) / (person.right - person.left)).toBeGreaterThan(2.5);
    for (const l of [NARROW, WIDE]) {
      for (let turns = 0.5; turns <= 3; turns += 0.05) {
        const { front, back, lead, tail } = sceneOf(l, { turns, mu: 0.4, d: 60 });
        for (const { outline, edges, centre } of [...front, ...back, ...lead, tail]) expect(`${outline}${edges}${centre}`).not.toMatch(/NaN|Infinity|undefined/);
        expect(tail.to.x > 0 && tail.to.x < l.edge && tail.to.y > 0, `${l.width} ${turns}`).toBe(true);
      }
    }
  });
});

describe('halat babası: metin', () => {
  const texts = (p: CapstanParams) => {
    const { hand, factors, between, load, mass, thing } = stageTexts(p, solve(p));
    return { hand: plain(hand[0]), factors: factors.map(({ text }) => text), between: between.map(plain), load: plain(load[0]), mass: plain(mass[0]), thing: thing[0] };
  };

  it('çizimin yazıları elle yazılmış durumlarla aynıdır; çarpanlar ve ara çekmeler yükten ele doğru sıralıdır', () => {
    expect(texts(at(2))).toEqual({ hand: 'T₁ = 100 N', factors: ['×6,6', '×6,6'], between: ['659 N'], load: 'T₂ = 4338 N', mass: '442 kg', thing: 'bir at kadar' });
    expect(texts(at(3))).toEqual({ hand: 'T₁ = 100 N', factors: ['×6,6', '×6,6', '×6,6'], between: ['4338 N', '659 N'], load: 'T₂ = 28.568 N', mass: '2912 kg', thing: 'bir kamyonet kadar' });
    expect(texts(at(1.5))).toEqual({ hand: 'T₁ = 100 N', factors: ['×6,6', '×2,6'], between: ['257 N'], load: 'T₂ = 1690 N', mass: '172 kg', thing: 'bir piyano kadar' });
    expect(texts(at(0.5, 0.4))).toEqual({ hand: 'T₁ = 100 N', factors: ['×3,5'], between: [], load: 'T₂ = 351 N', mass: '36 kg', thing: 'dolu bir bavul kadar' });
    // Çarpanların çarpımı orandır (yuvarlama payıyla).
    for (const p of GRID) {
      const product = texts(p).factors.reduce((sum, text) => sum * Number(text.slice(1).replace(',', '.')), 1);
      expect(Math.abs(product / Math.exp(p.mu * 2 * Math.PI * p.turns) - 1), JSON.stringify(p)).toBeLessThan(0.09);
    }
  });

  it('çarpanlar sarımlarının yanında, yukarıdan aşağı elden yüke dizilir; geniş çizimde ara çekme iki çarpanın arasındadır', () => {
    for (const p of GRID) {
      const labels = labelsOf(WIDE, p);
      const y = (id: string) => labels.find((label) => label.id === id)?.y;
      const factors = labels.filter(({ id }) => id.startsWith('factor')).map((label) => label.y);
      expect([...factors].sort((a, b) => b - a), JSON.stringify(p)).toEqual(factors);
      for (const { id, y: own } of labels.filter((label) => label.id.startsWith('between'))) {
        const turn = Number(id.split('-')[1]);
        expect(own < y(`factor-${turn - 1}`)! && own > y(`factor-${turn}`)!, `${id} ${JSON.stringify(p)}`).toBe(true);
      }
      expect(labels.filter(({ id }) => id.startsWith('between'))).toHaveLength(Math.ceil(p.turns) - 1);
      expect(labelsOf(PHONE, p).some(({ id }) => id.startsWith('between'))).toBe(false);
    }
  });

  it('kilitliyken çarpan ve ara çekme çizilmez, tablo çarpanı, oranı ve sürtünmeyi gizler; bir turun yükü sorudaki gibidir', () => {
    for (const l of [NARROW, WIDE]) expect(labelsOf(l, at(1), dejavuMeasure, true).map(({ id }) => id)).toEqual(['hand', 'load', 'mass', 'thing']);
    const table = (locked: boolean) => readoutRows(solve(at(1)), locked).map(({ name, symbol, value }) => plain(`${name} ${symbol}: ${value}`));
    expect(table(true)).toEqual([
      'Sarım açısı β: 6,28 rad', 'Babaya değen halat : 1,26 m', 'Elin çekmesi T₁: 100 N', 'Bir turun çarpanı : —', 'Çekmelerin oranı T₂/T₁: —',
      'En büyük sürtünme T₂ − T₁: —', 'Yükün kütle karşılığı : 67 kg', 'En büyük yük T₂: 659 N',
    ]);
    expect(table(false).slice(3, 6)).toEqual(['Bir turun çarpanı : 6,6', 'Çekmelerin oranı T₂/T₁: 6,6', 'En büyük sürtünme T₂ − T₁: 559 N']);
    expect(HIDDEN).toBe('—');
  });

  it('özet her kontrolle değişir; kilitliyken çarpan vermez', () => {
    const label = (p: CapstanParams, locked = false) => plain(stageLabel(p, solve(p), locked));
    expect(label(at(2))).toBe(
      "Rıhtımdaki babaya halat 2 tur sarılı. Baba 40 cm çapında, sürtünme katsayısı 0,30. El boştaki ucu 100 N ile çekiyor; öbür uçta bir yük asılı. " +
        'Halat kaymadan tutulan en büyük yük 4338 N: 442 kg, bir at kadar. Her tam tur çekmeyi 6,6 katına çıkarır; babaya değen halat 2,51 m.',
    );
    expect(label(at(0.5))).toContain('Rıhtımdaki babaya halat yarım tur sarılı.');
    expect(new Set([at(2), at(2.5), at(2, 0.35), at(2, 0.3, 60)].map((p) => label(p))).size).toBe(4);
    for (const p of GRID) expect(label(p, true)).not.toMatch(/katına|çarpan \d/u);
    expect(label(at(1), true)).toMatch(/659 N: 67 kg, bir insan kadar\. Turların etkisi tahminden sonra çizilir\.$/u);
  });

  it('açıklama listesi üç maddedir: halat, çarpan, yük', () => {
    expect(LEGEND.map(({ swatch }) => swatch)).toEqual(['rope', 'factor', 'load']);
    expect(LEGEND[0]!.text).toMatch(/çekme büyüdükçe kalınlaşır/u);
    expect(LEGEND[1]!.text).toMatch(/kaç katına çıkardığı$/u);
  });
});
