import { readFileSync } from 'node:fs';
import path from 'node:path';
import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import { SLOW_MOTION, UPRIGHT, advance, computeLayout, isMoving, settled, type Layout } from '@/components/sims/balancing/geometry';
import { labelBox, sceneLabels } from '@/components/sims/balancing/labels';
import { drawScene } from '@/components/sims/balancing/renderer';
import { LEGEND, SLOW_NOTE, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/balancing/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { balancingSim, type BalancingParams, type Method } from '@/lib/sim/balancing.sim';
import { RecordedPath, recordingCanvas, type DrawnShape, type Recording } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.balancing!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const ANGLES = Array.from({ length: 13 }, (_, i) => 15 * i);
const METHODS: Method[] = ['none', 'one', 'two'];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const [EXCESS, WEIGHT, PULL, MASS] = [THEME.bad, THEME.elevation, THEME.staticColor, THEME.text];
const DEG = Math.PI / 180;
const OPEN: BalancingParams = { speed: 0, angle: 180, method: 'none' };
const END: BalancingParams = { ...OPEN, speed: 3000 };
const at = (angle: number, method: Method, speed = 3000): BalancingParams => ({ speed, angle, method });
const solve = (params: BalancingParams) => balancingSim.solve({ ...params });
const plain = (text: string) => text.replace(/\s/g, ' ');

/** Ürünün işlevlerinden bağımsız: yatakların çekişi [N], sol fazlalık birinci eksende, sağdaki saat yönünde φ kadar ötede */
function byHand({ speed, angle, method }: BalancingParams) {
  const pull = 0.005 * ((speed * Math.PI) / 30) ** 2;
  const other = [Math.cos(angle * DEG), -Math.sin(angle * DEG)] as const;
  const [first, second] = [[1, 0] as const, other];
  const share = (a: number, b: number) => [0, 1].map((i) => (method === 'two' ? 0 : pull * (a * first[i]! + b * second[i]!))) as [number, number];
  const [near, far] = method === 'one' ? [1 / 3, -1 / 3] : [5 / 6, 1 / 6];
  return { pull, left: share(near, far), right: share(far, near) };
}

beforeAll(() => vi.stubGlobal('Path2D', RecordedPath));
afterAll(() => vi.unstubAllGlobals());

function draw(l: Layout, params: BalancingParams, { turn = UPRIGHT, locked = false }: { turn?: number; locked?: boolean } = {}): Recording {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { labels: sceneLabels(l, sceneTexts(solve(params), params, locked)), params, turn, locked }, THEME);
  return recording;
}

const middle = (box: Box) => [(box.left + box.right) / 2, (box.top + box.bottom) / 2] as const;
/** Çizilenin kendisinden okunan nesneler; hangi görünüşe ait oldukları görünüşün başlığından bulunur. */
function read({ shapes, texts }: Recording) {
  const label = (text: RegExp) => texts.find((item) => text.test(item.text))!;
  const [endTitle, sideTitle] = [label(/^sol uçtan bakış$/), label(/^yandan bakış$/)];
  const stacked = sideTitle.top > endTitle.bottom + 1;
  const inSide = (shape: Box) => (stacked ? middle(shape)[1] > sideTitle.bottom : middle(shape)[0] > sideTitle.left - 1);
  const of = (kind: DrawnShape['kind'], color: string) => shapes.filter((shape) => shape.kind === kind && shape.color === color);
  /** Dolu ve boş işaretler: daire yay olarak (iki köşe), kare dikdörtgen olarak kaydedilir. */
  const marks = (kinds: Array<[DrawnShape['kind'], 'solid' | 'hollow']>, color: string) =>
    kinds.flatMap(([kind, fill]) => of(kind, color).filter((shape) => shape.points.length === 2).map((shape) => ({ fill, side: inSide(shape), x: middle(shape)[0], y: middle(shape)[1], size: shape.right - shape.left, order: shapes.indexOf(shape) })));
  const housings = of('fillRect', THEME.muted);
  const xs = [...new Set(housings.map((shape) => middle(shape)[0]))].sort((a, b) => a - b);
  const discs = of('strokeRect', THEME.muted);
  const rim = shapes.find((shape) => shape.kind === 'stroke' && shape.color === THEME.muted && shape.points.length === 2 && shape.right - shape.left > 40 && !inSide(shape) && shape.bottom - shape.top > 40)!;
  const hub = { x: middle(rim)[0], y: middle(rim)[1], radius: (rim.right - rim.left) / 2 };
  const shaft = of('fillRect', THEME.loss)[0]!;
  const axis = middle(shaft)[1];
  const curves = of('stroke', THEME.text).filter((shape) => shape.points.length > 3);
  const reach = (shape: DrawnShape) => Math.hypot(shape.points[0]![0] - hub.x, shape.points[0]![1] - hub.y);
  /** Uçtan bakıştaki noktanın açısı [°], saat yönünün tersine artı */
  const angleOf = ([x, y]: readonly [number, number]) => Math.atan2(hub.y - y, x - hub.x) / DEG;
  const white = of('fill', MASS);
  return {
    label,
    hub,
    axis,
    shaft,
    discs,
    bearings: { left: xs[0]!, right: xs.at(-1)! },
    /** Yataktan ölçülen yer [mm]: yatak arası 600 mm */
    millimetres: (x: number) => (600 * (x - xs[0]!)) / (xs.at(-1)! - xs[0]!),
    excesses: marks([['fill', 'solid'], ['stroke', 'hollow']], EXCESS),
    weights: marks([['fillRect', 'solid'], ['strokeRect', 'hollow']], WEIGHT),
    arrows: of('fill', PULL).map((shape) => ({ x: middle(shape)[0], tip: shape.points[0]!, tail: shape.points[3]!, top: shape.top, bottom: shape.bottom })),
    bars: of('fillRect', 'rgb(106 168 255 / 0.22)'),
    phi: curves.find((shape) => reach(shape) < hub.radius),
    way: curves.find((shape) => reach(shape) > hub.radius),
    wayHead: white.find((shape) => shape.points.length === 3),
    centre: middle(white.find((shape) => shape.points.length === 2)!),
    angleOf,
    order: { discs: shapes.indexOf(discs[0]!) },
  };
}
const turnOf = (degrees: number) => degrees * DEG;
/** İki açı arasındaki fark [°], −180 ile 180 arasında */
const between = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180;

describe('rotorun yandan bakışı: yatakların çekişi', () => {
  it('gösteri sonunda sol ok yukarı, sağ ok aşağıdır; ikisi eşit boydadır ve telefonda en az 45 pikseldir', () => {
    for (const [width, least] of [[262, 45], [332, 45], [842, 85]] as const) {
      const { arrows, bearings, axis } = read(draw(layoutFor(width), END));
      expect(arrows).toHaveLength(2);
      const [left, right] = arrows as [(typeof arrows)[0], (typeof arrows)[0]];
      expect([left.x, right.x]).toEqual([expect.closeTo(bearings.left, 6), expect.closeTo(bearings.right, 6)]);
      expect(left.tip[1], `${width}`).toBeLessThan(axis - least);
      expect(right.tip[1], `${width}`).toBeGreaterThan(axis + least);
      expect(axis - left.tip[1]).toBeCloseTo(right.tip[1] - axis, 6);
      for (const arrow of arrows) expect(arrow.tail[1]).toBeCloseTo(axis, 6);
    }
  });

  it('ok ve şerit çekişle orantılıdır; ölçek hiçbir durumda değişmez. Fazlalıklar aynı yandayken iki ok da yukarıdadır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const scale = (params: BalancingParams, turn: number) => {
        const { arrows, bars, axis, bearings } = read(draw(l, params, { turn }));
        const hand = byHand(params);
        return [hand.left, hand.right].flatMap(([x, y], i) => {
          const up = x * Math.sin(turn) + y * Math.cos(turn);
          expect(bars[i]!.bottom - axis).toBeCloseTo(axis - bars[i]!.top, 6);
          const reach = (axis - bars[i]!.top) / Math.hypot(x, y);
          const arrow = arrows.find((item) => Math.abs(item.x - [bearings.left, bearings.right][i]!) < 1);
          // Bir pikselden kısa ok çizilmez.
          if (!arrow) expect(Math.abs(up * reach)).toBeLessThan(1);
          return arrow ? [reach, (axis - arrow.tip[1]) / up] : [reach];
        });
      };
      const [perNewton] = scale(END, UPRIGHT);
      for (const params of [END, at(0, 'none'), at(90, 'none'), at(150, 'none', 2000), at(90, 'one'), at(45, 'one', 2500), at(180, 'one', 1000)])
        for (const turn of [90, 40, 200, 290]) for (const value of scale(params, turnOf(turn))) expect(value, `${width} ${JSON.stringify(params)} ${turn}`).toBeCloseTo(perNewton!, 9);
      const same = read(draw(l, at(0, 'none')));
      for (const arrow of same.arrows) expect(same.axis - arrow.tip[1]).toBeCloseTo(493.48 * perNewton!, 2);
      // En büyük çekiş tuvalin içinde kalır.
      expect(Math.min(...same.bars.map((bar) => bar.top))).toBeGreaterThan(0);
    }
  });

  it('bir turda oklar şeridin iki ucuna gider: karşılıklı fazlalıklarda hep zıt, aynı yandakilerde hep aynı yöne', () => {
    const l = layoutFor(332);
    for (const [angle, way] of [[180, -1], [0, 1]] as const) {
      const ups = Array.from({ length: 24 }, (_, i) => {
        const { arrows, axis } = read(draw(l, at(angle, 'none'), { turn: turnOf(7 + 15 * i) }));
        return arrows.map((arrow) => axis - arrow.tip[1]) as [number, number];
      });
      for (const [left, right] of ups) expect(right).toBeCloseTo(way * left, 6);
      const { bars, axis } = read(draw(l, at(angle, 'none')));
      expect(Math.max(...ups.map(([left]) => left)) / (axis - bars[0]!.top)).toBeGreaterThan(0.98);
      expect(Math.min(...ups.map(([left]) => left)) / (axis - bars[0]!.top)).toBeLessThan(-0.98);
    }
    // Dik açıda iki ok aynı anda uca varmaz: aralarında 67° vardır.
    const best = (index: number) => {
      const heights = Array.from({ length: 360 }, (_, i) => {
        const { arrows, axis, bearings } = read(draw(l, at(90, 'none'), { turn: turnOf(i) }));
        const arrow = arrows.find((item) => Math.abs(item.x - [bearings.left, bearings.right][index]!) < 1);
        return arrow ? axis - arrow.tip[1] : 0;
      });
      return heights.indexOf(Math.max(...heights));
    };
    expect(Math.abs(between(best(1), best(0)))).toBeCloseTo(67, -1);
    expect(between(best(1), best(0))).toBeGreaterThan(0);
  });

  it('lejantın dediği: ok çekişin düşey parçası, şeridin yarısı ve yatakta yazan sayı tamamıdır. Dik açıda oklar farklı, şeritler ve sayılar eşittir', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      // Ölçek gösteri sonundan okunur: orada sol çekiş bütünüyle düşeydir.
      const end = read(draw(l, END));
      const perNewton = (end.axis - end.arrows[0]!.tip[1]) / byHand(END).left[0];
      const newtons = (height: number) => (height / perNewton).toFixed(1);
      // Sol fazlalık yukarıda, sağdaki yandan bakana dönüktür: düşeyde yalnızca soldakinin 493,5 N'u görünür, 5/6'sı sol yatakta.
      const recording = draw(l, at(90, 'none'));
      const { arrows, bars, axis } = read(recording);
      expect(arrows.map((arrow) => newtons(axis - arrow.tip[1])), `${width}`).toEqual(['411.2', '82.2']);
      expect(bars.map((bar) => newtons(axis - bar.top)), `${width}`).toEqual(['419.4', '419.4']);
      expect(recording.texts.map(({ text }) => plain(text)).filter((text) => text.endsWith(' N')), `${width}`).toEqual(['419,4 N', '419,4 N']);
    }
  });

  it('dengelenen ya da duran rotorda ok ve şerit yoktur', () => {
    for (const params of [at(0, 'one'), at(90, 'two'), at(180, 'two'), OPEN, at(90, 'none', 0)]) {
      const { arrows, bars } = read(draw(layoutFor(332), params));
      expect([arrows, bars], JSON.stringify(params)).toEqual([[], []]);
    }
  });
});

describe('rotorun iki görünüşü birbirini tutar', () => {
  it('diskler, orta ağırlık ve fazlalıklar yazılan ölçülerdedir; bir kütlenin eksenden yüksekliği iki görünüşte aynıdır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const params of [END, at(90, 'one'), at(60, 'two'), at(0, 'none')]) {
        for (const turn of [90, 25, 230]) {
          const scene = read(draw(l, params, { turn: turnOf(turn) }));
          const where = `${width} ${JSON.stringify(params)} ${turn}`;
          expect(scene.discs.map((disc) => scene.millimetres(middle(disc)[0])), where).toEqual([expect.closeTo(100, 6), expect.closeTo(500, 6)]);
          for (const marks of [scene.excesses, scene.weights]) {
            const [end, side] = [marks.filter((mark) => !mark.side), marks.filter((mark) => mark.side)];
            expect(end).toHaveLength(side.length);
            for (const mark of side) {
              const twin = end.find((other) => other.fill === mark.fill)!;
              expect(scene.axis - mark.y, where).toBeCloseTo(scene.hub.y - twin.y, 6);
              expect(Math.hypot(twin.x - scene.hub.x, twin.y - scene.hub.y) / scene.hub.radius, where).toBeCloseTo(100 / 120, 6);
              const place = mark.fill === 'hollow' ? 500 : marks === scene.weights && params.method === 'one' ? 300 : 100;
              expect(scene.millimetres(mark.x), where).toBeCloseTo(place, 6);
            }
          }
          // Genişte iki görünüşün ekseni aynı yüksekliktedir.
          if (!l.compact) expect(scene.hub.y).toBeCloseTo(scene.axis, 6);
        }
      }
    }
  });

  it('sağ fazlalık soldakinden saat yönünde φ kadar ötededir; yay ikisinin arasını tarar. Dönme yayının ucu saat yönünün tersine bakar', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      for (const angle of ANGLES) {
        for (const turn of [90, 200]) {
          const scene = read(draw(l, at(angle, 'none'), { turn: turnOf(turn) }));
          const [left, right] = ['solid', 'hollow'].map((fill) => scene.excesses.find((mark) => !mark.side && mark.fill === fill)!) as [(typeof scene.excesses)[0], (typeof scene.excesses)[0]];
          const [a, b] = [scene.angleOf([left.x, left.y]), scene.angleOf([right.x, right.y])];
          expect(between(a, turn)).toBeCloseTo(0, 6);
          expect(Math.abs(between(b, turn - angle))).toBeCloseTo(0, 6);
          if (angle === 0) {
            expect(scene.phi).toBeUndefined();
            continue;
          }
          const steps = scene.phi!.points.slice(1).map((point, i) => between(scene.angleOf(point), scene.angleOf(scene.phi!.points[i]!)));
          expect(steps.reduce((sum, step) => sum + step, 0), `${width} ${angle}`).toBeCloseTo(angle, 6);
          expect(between(scene.angleOf(scene.phi!.points.at(-1)!), a)).toBeCloseTo(0, 6);
        }
      }
      const { way, wayHead, angleOf, hub } = read(draw(l, END));
      const [tail, neck] = [angleOf(way!.points[0]!), angleOf(way!.points.at(-1)!)];
      expect(neck).toBeGreaterThan(tail + 20);
      expect(angleOf(wayHead!.points[0]!)).toBeGreaterThan(neck);
      expect(Math.hypot(way!.points[0]![0] - hub.x, way!.points[0]![1] - hub.y)).toBeGreaterThan(hub.radius);
      // Duran rotorda dönme yayı yoktur.
      const still = read(draw(l, OPEN));
      expect([still.way, still.wayHead]).toEqual([undefined, undefined]);
    }
  });

  it('ağırlık fazlalığın karşısındadır; alanı kütlesiyle orantılıdır. Karşılıklı fazlalıklarda tek ağırlık çizilmez', () => {
    const l = layoutFor(332);
    for (const angle of ANGLES.slice(0, -1)) {
      const scene = read(draw(l, at(angle, 'one')));
      const [weight] = scene.weights.filter((mark) => !mark.side);
      expect(Math.abs(between(scene.angleOf([weight!.x, weight!.y]), 90 - angle / 2)), `${angle}`).toBeCloseTo(180, 6);
      const full = read(draw(l, at(0, 'one'))).weights[0]!.size;
      expect((weight!.size / full) ** 2).toBeCloseTo(Math.cos((angle / 2) * DEG), 6);
      // 100 g'lık ağırlığın alanı, 50 g'lıkların her birinin iki katıdır.
      const two = read(draw(l, at(angle, 'two')));
      expect((full / two.weights.find((mark) => mark.fill === 'solid')!.size) ** 2).toBeCloseTo(2, 6);
      for (const fill of ['solid', 'hollow'] as const) {
        const [excess, own] = [two.excesses, two.weights].map((marks) => marks.find((mark) => mark.fill === fill && !mark.side)!);
        expect(Math.abs(between(two.angleOf([own!.x, own!.y]), two.angleOf([excess!.x, excess!.y])))).toBeCloseTo(180, 6);
      }
    }
    expect(read(draw(l, at(180, 'one'))).weights).toEqual([]);
    // Uçtan bakışta üst üste gelen dolu ve boş işaretlerin ikisi de görünür: boş olan daha büyüktür.
    const { excesses, weights } = read(draw(l, at(180, 'two')));
    const size = (marks: typeof excesses, fill: string) => marks.find((mark) => mark.fill === fill)!.size;
    expect([size(excesses, 'hollow') > size(excesses, 'solid') + 5, size(weights, 'hollow') > size(excesses, 'solid') + 5, size(excesses, 'hollow') > size(weights, 'solid') * Math.SQRT2]).toEqual([true, true, true]);
  });

  it('kütle merkezi yalnızca statik dengede eksendedir; yoksa iki fazlalığın ortasına kayar', () => {
    const l = layoutFor(332);
    for (const method of METHODS)
      for (const angle of ANGLES)
        for (const turn of [90, 310]) {
          const params = at(angle, method);
          const { centre, hub, angleOf } = read(draw(l, params, { turn: turnOf(turn) }));
          const away = Math.hypot(centre[0] - hub.x, centre[1] - hub.y);
          const where = `${JSON.stringify(params)} ${turn}`;
          expect(away < 1e-6, where).toBe(solve(params).statically);
          if (away > 1e-6) {
            expect(between(angleOf(centre), turn - angle / 2), where).toBeCloseTo(0, 6);
            expect(away / hub.radius, where).toBeCloseTo((50 / 120) * Math.cos((angle / 2) * DEG), 6);
          }
        }
  });

  it('kütle diskin arkasına geçince disk onu örter, önüne gelince kütle diskin üstündedir', () => {
    const l = layoutFor(332);
    // Uçtan bakışın sağ yanı yandan bakana yakındır.
    for (const [turn, near] of [[30, true], [330, true], [150, false], [210, false]] as const) {
      const scene = read(draw(l, at(0, 'none'), { turn: turnOf(turn) }));
      const mark = scene.excesses.find((item) => item.side && item.fill === 'solid')!;
      const twin = scene.excesses.find((item) => !item.side && item.fill === 'solid')!;
      expect(twin.x > scene.hub.x, `${turn}`).toBe(near);
      expect(mark.order > scene.order.discs, `${turn}`).toBe(near);
    }
  });
});

describe('rotorun hareketi', () => {
  it('saat yönünün tersine, modeldeki hızın yüzde biriyle döner: 3000 d/dk ekranda iki saniyede bir turdur', () => {
    expect(SLOW_MOTION).toBe(100);
    expect(SLOW_NOTE).toBe('Hareket 100 kat yavaşlatılmıştır');
    const l = layoutFor(332);
    const seen = (turn: number) => {
      const { excesses, angleOf } = read(draw(l, END, { turn }));
      const mark = excesses.find((item) => !item.side && item.fill === 'solid')!;
      return angleOf([mark.x, mark.y]);
    };
    let turn = UPRIGHT;
    let total = 0;
    for (let i = 0; i < 120; i++) {
      const next = advance(END, turn, 1 / 60);
      const moved = between(seen(next), seen(turn));
      expect(moved).toBeCloseTo(3, 6);
      total += moved;
      turn = next;
    }
    expect(total).toBeCloseTo(360, 6);
    expect(between((advance({ ...END, speed: 1000 }, UPRIGHT, 0.5) - UPRIGHT) / DEG, 0)).toBeCloseTo(30, 9);
  });

  it('duran rotorun ağır yanı alta iner ve orada kalır; statik dengedeki rotor bırakıldığı konumda durur', () => {
    const l = layoutFor(332);
    for (const angle of ANGLES) {
      for (const method of METHODS) {
        const params = at(angle, method, 0);
        for (const start of [90, 10, 200, 275]) {
          let turn = turnOf(start);
          for (let i = 0; i < 600; i++) turn = advance(params, turn, 1 / 60);
          const where = `${angle} ${method} ${start}`;
          const { centre, hub, angleOf } = read(draw(l, params, { turn }));
          if (solve(params).statically) {
            expect(between(turn / DEG, start), where).toBeCloseTo(0, 9);
          } else {
            expect(centre[1], where).toBeGreaterThan(hub.y + 1);
            expect(between(angleOf(centre), -90), where).toBeCloseTo(0, 4);
          }
          // Yerine varan rotor için çizim döngüsü durur.
          expect(isMoving(params, turn), where).toBe(false);
        }
        // Hareket oynatılmazken: duran dengesiz rotorun ağır yanı alttadır; dengedeki ya da dönen rotor verilen konumda kalır.
        for (const start of [UPRIGHT, 0.3]) {
          const still = read(draw(l, params, { turn: settled(params, start) }));
          if (!solve(params).statically) expect(between(still.angleOf(still.centre), -90)).toBeCloseTo(0, 6);
          else expect(settled(params, start)).toBe(start);
          expect(settled({ ...params, speed: 100 }, start)).toBe(start);
        }
        expect(isMoving({ ...params, speed: 100 }, 0)).toBe(true);
      }
    }
  });
});

describe('rotorun yazıları ve renkleri', () => {
  it('tuvaldeki sayılar tablodakidir', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const params of [END, OPEN, at(0, 'none'), at(90, 'none'), at(90, 'one'), at(180, 'one'), at(105, 'two')]) {
        const rows = Object.fromEntries(readoutRows(solve(params), params, false).map((row) => [row.id, plain(row.value)]));
        const texts = draw(l, params).texts.map(({ text }) => plain(text));
        const senses: Record<string, string> = { '—': 'çekiş yok', '0°': 'aynı yöne', '180°': 'zıt yönlere' };
        expect(texts, `${width} ${JSON.stringify(params)}`).toEqual([
          'sol uçtan bakış', `statik denge: ${rows.static}`, `φ = ${params.angle}°`, params.speed === 0 ? 'duruyor' : `${params.speed} d/dk`,
          ...(params.method === 'none' ? [] : [`takılan ${rows.weight}`]),
          'yandan bakış', `dinamik denge: ${rows.dynamic}`, '100', '400 mm', '100', 'sol yatak', rows.bearing, 'sağ yatak', rows.bearing, senses[rows.spread!] ?? `${rows.spread} arayla`,
        ]);
      }
    }
    // Yön yazısı ızgarada yalnızca tam 0° ve 180°'de sözle yazılır.
    for (const angle of ANGLES.slice(1, -1)) expect(plain(sceneTexts(solve(at(angle, 'none')), at(angle, 'none'), false).sense!)).toMatch(/^\d+° arayla$/);
  });

  it('lejantın renkleri çizimin renkleridir: fazlalık kırmızı, ağırlık yeşil, çekiş mavi, kütle merkezi beyaz', () => {
    const source = readFileSync(path.resolve('src/components/sims/balancing/BalancingView.svelte'), 'utf8');
    const swatch = (name: string) => /background: ([^;]+);/.exec(new RegExp(`\\.swatch--${name} \\{([^}]+)\\}`).exec(source)![1]!)![1]!;
    expect(LEGEND.map((item) => [item.swatch, swatch(item.swatch)])).toEqual([
      ['excess', 'var(--bad)'],
      ['weight', 'var(--c-elevation)'],
      ['pull', 'var(--c-static)'],
      ['mass', 'var(--text)'],
    ]);
    const recording = draw(layoutFor(332), at(90, 'one'));
    const scene = read(recording);
    // İki görünüşte iki fazlalık, bir ağırlık; iki yatakta birer ok ve şerit
    expect([scene.excesses.length, scene.weights.length, scene.arrows.length, scene.bars.length]).toEqual([4, 2, 2, 2]);
    const ink = (text: RegExp) => new Set(recording.texts.filter((item) => text.test(plain(item.text))).map(({ color }) => color));
    expect([ink(/^takılan 71 g$/), ink(/^232,6 N$|^zıt yönlere$/), ink(/denge|^φ/)]).toEqual([new Set([WEIGHT]), new Set([PULL]), new Set([THEME.text])]);
    expect(LEGEND.map((item) => plain(item.text))).toEqual([
      'Fazlalık: her diskte 50 g, eksenden 100 mm uzakta. Dolu daire sol diskte, halka sağ diskte',
      'Taktığın dengeleme ağırlığı. Dolu kare solda ya da ortada, boş kare sağda',
      'Milin yatağı çekişi. Ok, yandan görünen düşey parçasıdır; soluk şeridin yarısı ve yatakta yazan sayı çekişin tamamıdır',
      'Kütle merkezi. Eksenden kaçıklığı çok büyütülmüştür',
    ]);
  });

  it('kilitliyken ok, şerit, çekiş ve dinamik dengenin sonucu çizilmez; soruda yazan duruş ve statik denge görünür', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      // Kilit, hız sıfırken de değil, görünümün kendisinde korunur: dönen durumda da ok çizilmez.
      for (const params of [OPEN, END]) {
        const recording = draw(l, params, { locked: true });
        const scene = read(recording);
        expect([scene.arrows, scene.bars]).toEqual([[], []]);
        expect(scene.excesses).toHaveLength(4);
        expect(recording.shapes.some((shape) => shape.color === PULL)).toBe(false);
      }
      expect(draw(l, OPEN, { locked: true }).texts.map(({ text }) => plain(text))).toEqual([
        'sol uçtan bakış', 'statik denge: var', 'φ = 180°', 'duruyor', 'yandan bakış', 'dinamik denge: ?', '100', '400 mm', '100', 'sol yatak', '?', 'sağ yatak', '?',
      ]);
    }
  });

  it('yazılar bütün ızgarada birbirine, rotora, okların şeridine ve ölçü çizgisine binmez; tuvalden taşmaz', () => {
    const failures = new Set<string>();
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      // Rotor döner: engel, uçtan bakışta dönme yayıyla birlikte bütün daire, yandan bakışta en uzun şerittir.
      const widest = read(draw(l, at(0, 'none')));
      const head = Math.hypot(widest.wayHead!.points[1]![0] - widest.hub.x, widest.wayHead!.points[1]![1] - widest.hub.y);
      const plate = widest.discs;
      const ring = widest.excesses.find((mark) => mark.fill === 'hollow')!.size / 2;
      const base = Math.max(...plate.map((disc) => disc.bottom)) + ring;
      const obstacles: Array<[string, Box]> = [
        ['uçtan bakış', { left: widest.hub.x - head, right: widest.hub.x + head, top: widest.hub.y - head, bottom: widest.hub.y + head }],
        ['mil', widest.shaft],
        ...widest.bars.map((bar): [string, Box] => ['şerit', bar]),
        ...plate.map((disc): [string, Box] => ['disk', { ...disc, left: disc.left - ring, right: disc.right + ring, bottom: Math.min(base, disc.bottom + ring) }]),
      ];
      expect(Math.max(widest.hub.y + head, ...widest.bars.map((bar) => bar.bottom))).toBeLessThan(l.height);
      expect(widest.hub.x - head).toBeGreaterThanOrEqual(0);
      for (const locked of [false, true])
        for (const method of locked ? ['none' as const] : METHODS)
          for (const angle of locked ? [180] : ANGLES)
            for (const speed of locked ? [0] : [0, 100, 1000, 2000, 3000]) {
              const params = at(angle, method, speed);
              const labels = sceneLabels(l, sceneTexts(solve(params), params, locked));
              for (const [name, measure] of [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const) {
                const boxes = labels.map((label) => [label.id, labelBox(label, measure)] as const);
                const where = `${width} ${locked ? 'kilitli ' : ''}${name}`;
                boxes.forEach(([id, box], i) => {
                  if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) failures.add(`${where}: ${id} taşıyor`);
                  for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 0)) failures.add(`${where}: ${id} ile ${other}`);
                  for (const [shape, b] of obstacles) if (overlaps(box, b, 0)) failures.add(`${where}: ${id}, ${shape} üstünde`);
                });
              }
            }
    }
    expect([...failures]).toEqual([]);
  });
});

describe('dengeleme metinleri', () => {
  it('tablo yedi satırdır; kilitliyken hepsi gizlidir', () => {
    const table = (params: BalancingParams, locked = false) => readoutRows(solve(params), params, locked).map(({ label, symbol, value }) => [label, symbol, plain(value)]);
    expect(table(END)).toEqual([
      ['Takılan ağırlık', '', 'yok'],
      ['Statik denge', '', 'var'],
      ['Dinamik denge', '', 'yok'],
      ['Bir fazlalığın çekişi', 'F', '493,5 N'],
      ['Kuvvet çifti', 'M', '197,4 N·m'],
      ['İki yatağın çekişi arasındaki açı', '', '180°'],
      ['Her yataktaki çekiş', 'R', '329,0 N'],
    ]);
    const values = (params: BalancingParams) => table(params).map((row) => row[2]);
    expect(values(at(90, 'one'))).toEqual(['71 g', 'var', 'yok', '493,5 N', '139,6 N·m', '180°', '232,6 N']);
    expect(values(at(90, 'two'))).toEqual(['2 × 50 g', 'var', 'var', '493,5 N', '0,0 N·m', '—', '0,0 N']);
    expect(values(at(90, 'none'))).toEqual(['yok', 'yok', 'yok', '493,5 N', '139,6 N·m', '67°', '419,4 N']);
    expect(table(END, true).map((row) => row[2])).toEqual(Array.from({ length: 7 }, () => '—'));
  });

  it('tuvalin adı dururken, dönerken ve dengedeyken doğrudur; kilitliyken çekişi ve yönünü söylemez', () => {
    const scene = 'Aynı rotorun uçtan ve yandan görünüşü: iki yatağın arasında iki disk, her birinde 50 g fazlalık.';
    const say = (params: BalancingParams, locked = false) => plain(stageLabel(solve(params), params, locked));
    expect(say(OPEN, true)).toBe(`${scene} Rotor duruyor, fazlalıkların arasındaki açı 180°, dengeleme ağırlığı yok. Yatakların çekişi tahminden sonra çizilir.`);
    expect(say(OPEN)).toBe(`${scene} Rotor duruyor, fazlalıkların arasındaki açı 180°, dengeleme ağırlığı yok. Statik denge var, dinamik denge yok. Rotor hangi konumda bırakılırsa orada kalır. Değerler tabloda.`);
    expect(say(at(60, 'none', 0))).toBe(`${scene} Rotor duruyor, fazlalıkların arasındaki açı 60°, dengeleme ağırlığı yok. Statik denge yok, dinamik denge yok. Rotorun ağır yanı altta durur. Değerler tabloda.`);
    expect(say(END)).toBe(`${scene} Rotor 3000 d/dk ile dönüyor, fazlalıkların arasındaki açı 180°, dengeleme ağırlığı yok. Statik denge var, dinamik denge yok. Her yatak 329,0 N ile çekiliyor, ikisi zıt yönlere; çekişin yönü rotorla birlikte döner. Değerler tabloda.`);
    expect(say(at(0, 'none'))).toContain('Statik denge yok, dinamik denge yok. Her yatak 493,5 N ile çekiliyor, ikisi aynı yöne; çekişin yönü rotorla birlikte döner.');
    expect(say(at(90, 'none'))).toContain('Her yatak 419,4 N ile çekiliyor, iki çekişin arasında 67° var; çekişin yönü rotorla birlikte döner.');
    expect(say(at(90, 'one'))).toContain("milin ortasında 71 g'lık bir dengeleme ağırlığı var. Statik denge var, dinamik denge yok. Her yatak 232,6 N ile çekiliyor, ikisi zıt yönlere;");
    // Karşılıklı fazlalıklarda tek ağırlık seçilse de takılacak kütle yoktur.
    expect(say(at(180, 'one'))).toContain('fazlalıkların arasındaki açı 180°, ortaya takılacak tek ağırlığın kütlesi 0 g. Statik denge var, dinamik denge yok. Her yatak 329,0 N ile çekiliyor, ikisi zıt yönlere;');
    expect(say(at(105, 'two'))).toContain("her diskte 50 g'lık bir dengeleme ağırlığı var. Statik denge var, dinamik denge var. Yataklarda çekiş yok. Değerler tabloda.");
    for (const angle of ANGLES) for (const method of METHODS) expect(say(at(angle, method), true)).not.toMatch(/zıt|aynı yöne|çekiliyor|dinamik|\d,\d/);
  });

  it('özet üç kontrolü de söyler; kilitliyken modelin sonucunu söylemez', () => {
    const say = (params: BalancingParams, locked = false) => plain(summaryText(solve(params), params, locked));
    expect(say(END)).toBe('Rotor 3000 d/dk ile dönüyor, fazlalıkların arasındaki açı 180°, dengeleme ağırlığı yok: statik denge var, dinamik denge yok, her yataktaki çekiş 329,0 N, zıt yönlere.');
    expect(say(at(90, 'two'))).toBe("Rotor 3000 d/dk ile dönüyor, fazlalıkların arasındaki açı 90°, her diskte 50 g'lık bir dengeleme ağırlığı var: statik denge var, dinamik denge var, yataklarda çekiş yok.");
    expect(new Set([END, at(180, 'none', 2900), at(165, 'none'), at(180, 'one'), at(180, 'two')].map((params) => say(params))).size).toBe(5);
    expect(say(OPEN, true)).toBe('Rotor duruyor, fazlalıkların arasındaki açı 180°, dengeleme ağırlığı yok.');
  });
});
