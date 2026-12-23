import { describe, expect, it } from 'vitest';
import { computeLayout, type Layout } from '@/components/sims/gyroscope/geometry';
import { labelBox, sceneLabels } from '@/components/sims/gyroscope/labels';
import { REST, advance, type Phase } from '@/components/sims/gyroscope/loop';
import { drawScene } from '@/components/sims/gyroscope/renderer';
import { LEGEND, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/gyroscope/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { gyroscopeSim, parseGyroscopeParams, type GyroscopeParams } from '@/lib/sim/gyroscope.sim';
import { recordingCanvas, type DrawnShape, type Recording } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/**
 * Jiroskop sahnesi. Yönler, boylar ve renkler kaydeden tuvale çizilenden okunur; beklenen değerler elle yazılmış
 * sayılardan gelir (I = 0,196 kg·m², ağırlık 24,525 N), görünümün kendi geometri işlevlerinden değil.
 */
const boxOf = (width: number, height = Math.floor(stageBoxHeight(STAGES.gyroscope!, width))): Layout => computeLayout(width, height);
/** 320, 360, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere (sonuncusu alçak ekranda da) */
const LAYOUTS: Layout[] = [...[262, 302, 332, 420, 519, 520, 600, 842].map((width) => boxOf(width)), boxOf(842, 340)];
const PHONE = boxOf(332);
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
/** Açıklama listesindeki adlarıyla: H oku mavi, ağırlık ve itişi turuncu, mafsalın tepkisi yeşil, dönme yönü pembe, çentik beyaz */
const [BLUE, ORANGE, GREEN, PINK, WHITE] = ['#6aa8ff', '#ff9d4d', '#5fd38d', '#f472b6', '#e8edf7'];
type P = readonly [number, number];

const stateOf = (patch: Partial<GyroscopeParams> = {}) => {
  const params = parseGyroscopeParams({ ...patch });
  return { params, q: gyroscopeSim.solve({ ...params }) };
};
const draw = (l: Layout, patch: Partial<GyroscopeParams>, phase: Phase = REST, locked = false): Recording => {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { ...stateOf(patch), phase, locked }, THEME);
  return recording;
};
const inDial = (l: Layout) => (shape: DrawnShape) => shape.points.every(([x, y]) => (l.compact ? y > l.dial.box.y : x > l.dial.box.x));
/** Bir bakışta, o renkle çizilmiş oklar: gövdesinin noktaları ve en sonda ucu */
function arrows(l: Layout, recording: Recording, color: string, view: 'side' | 'dial'): P[][] {
  const found: P[][] = [];
  recording.shapes.forEach((shape, i) => {
    const head = recording.shapes[i + 1];
    if (shape.kind !== 'stroke' || shape.color !== color || head?.kind !== 'fill' || head.color !== color) return;
    if (inDial(l)(shape) === (view === 'dial')) found.push([...shape.points, head.points[0]!]);
  });
  return found;
}
const only = (list: P[][]): P[] => {
  expect(list).toHaveLength(1);
  return list[0]!;
};
const lengthOf = (points: readonly P[]) => points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i]![0], y - points[i]![1]), 0);
/** Kadrandaki noktanın mafsala göre kutupsal yeri: açı üstten bakınca saat yönünün tersine [rad], boy [px] */
const polar = (l: Layout, [x, y]: P) => ({ angle: Math.atan2(l.dial.y - y, x - l.dial.x), radius: Math.hypot(x - l.dial.x, y - l.dial.y) });
const turnBetween = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
/** Kadranda tekerin kendisi: kalın soluk çubuk */
const wheelBar = (l: Layout, { shapes }: Recording): [P, P] => {
  const { points } = shapes.find((shape) => shape.kind === 'stroke' && shape.color.startsWith('rgb(163 176 203') && shape.lineWidth >= 5 && inDial(l)(shape))!;
  return [points[0]!, points[1]!];
};
const middleOf = ([a, b]: readonly [P, P]): P => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

const MEASURES = [['dejavu', dejavuMeasure], ['dar', narrowMeasure], ['geniş aralık', wideSpacingMeasure]] as const;

describe('jiroskop sahnesi', () => {
  it('teker iki kat hızlanınca çizilen H oku iki kat uzar, ucunun itildiği yay aynı boyda kalır, dilim yarıya iner', () => {
    for (const l of LAYOUTS) {
      const read = (patch: Partial<GyroscopeParams>) => {
        const recording = draw(l, patch);
        const push = only(arrows(l, recording, ORANGE, 'dial'));
        return {
          hand: lengthOf(only(arrows(l, recording, BLUE, 'dial'))),
          push: lengthOf(push),
          sweep: Math.abs(turnBetween(polar(l, push[0]!).angle, polar(l, push.at(-1)!).angle)),
        };
      };
      const [slow, fast] = [read({ omega: 30 }), read({ omega: 60 })];
      const where = `${l.width}x${l.height}`;
      // Ölçek sabit: 60 rad/s'lik ok en uzun ibredir; 1 px kaç kg·m²/s ise yay da o ölçektedir (M × 1 s).
      expect(slow.hand, where).toBeCloseTo(0.196 * 30 * l.arrow, 6);
      expect(fast.hand / slow.hand, where).toBeCloseTo(2, 9);
      expect(slow.push / (24.525 * 0.15 * l.arrow), where).toBeCloseTo(1, 2);
      expect(fast.push / slow.push, where).toBeCloseTo(1, 1);
      expect([slow.sweep, fast.sweep].map((angle) => Math.round((angle * 1800) / Math.PI) / 10), where).toEqual([35.8, 17.9]);
      // Moment iki katına çıkınca yay da iki katına çıkar.
      expect(read({ d: 0.2 }).push / read({ d: 0.1 }).push, where).toBeCloseTo(2, 1);
    }
    // Ana etki telefonda: gösteride ok 390 px'te en az 60, 320 px'te en az 48 px uzar.
    const grows = (l: Layout) => lengthOf(only(arrows(l, draw(l, { omega: 60 }), BLUE, 'dial'))) - lengthOf(only(arrows(l, draw(l, {}), BLUE, 'dial')));
    expect(grows(PHONE)).toBeGreaterThanOrEqual(60);
    expect(grows(boxOf(262))).toBeGreaterThanOrEqual(48);
  });

  it('kadranda yönler: teker sağdayken ağırlık ok ucunu hep yukarı iter; tekere doğru bakan ok saat yönünün tersine, tersine bakan ok saat yönünde döner; sözler çizilen oku anlatır', () => {
    for (const l of LAYOUTS) {
      for (const [spin, side, sense] of [['out', 1, 1], ['in', -1, -1]] as const) {
        const recording = draw(l, { spin });
        const hand = only(arrows(l, recording, BLUE, 'dial'));
        const push = only(arrows(l, recording, ORANGE, 'dial'));
        const where = `${l.width} ${spin}`;
        // Ok mafsaldan başlar; teker (gri çubuk) hep sağdadır, ok ona doğru ya da ters yana bakar.
        expect(Math.hypot(hand[0]![0] - l.dial.x, hand[0]![1] - l.dial.y), where).toBeLessThan(1e-6);
        expect(Math.sign(hand.at(-1)![0] - l.dial.x), where).toBe(side);
        // İtiş okun ucundan başlar ve yukarı gider: r × F = (+x) × (−z) = +y.
        expect(Math.hypot(push[0]![0] - hand.at(-1)![0], push[0]![1] - hand.at(-1)![1]), where).toBeLessThan(1e-6);
        expect(push.at(-1)![1], where).toBeLessThan(push[0]![1] - 10);
        expect(Math.sign(turnBetween(polar(l, push[0]!).angle, polar(l, push.at(-1)!).angle)), where).toBe(sense);
        // İtiş baştan sona ok ucunun çemberi üstündedir.
        for (const point of push) expect(Math.abs(polar(l, point).radius - lengthOf(hand)), where).toBeLessThan(1);
        // Kontrolün adı, özet ve tuvalin sözü: çizilen ok tekerin olduğu yana mı, öbür yana mı uzanıyor?
        const toWheel = Math.sign(hand.at(-1)![0] - l.dial.x) === Math.sign(middleOf(wheelBar(l, recording))[0] - l.dial.x);
        const { q } = stateOf({ spin });
        const control = gyroscopeSim.params.find(({ id }) => id === 'spin')!;
        const name = control.kind === 'choice' ? control.options.find(({ value }) => value === spin)!.label : '';
        for (const said of [name, summaryText(q, false), summaryText(q, true), stageLabel(q, false)]) {
          expect([said.includes('tekere doğru'), said.includes('tekerin tersine')], `${where}: ${said}`).toEqual([toWheel, !toWheel]);
        }
      }
    }
  });

  it('yandan yönler: ağırlık tekerden aşağı, mafsalın tepkisi eşit boyda yukarı; H oku mil boyunca; dönme yayı sağ el kuralına uyar', () => {
    for (const l of LAYOUTS) {
      for (const [spin, side] of [['out', 1], ['in', -1]] as const) {
        const recording = draw(l, { spin });
        const [weight, support, momentum, turning] = [ORANGE, GREEN, BLUE, PINK].map((color) => only(arrows(l, recording, color!, 'side'))) as [P[], P[], P[], P[]];
        const where = `${l.width} ${spin}`;
        expect(weight.at(-1)![1] - weight[0]![1], where).toBeGreaterThan(20);
        expect(support.at(-1)![1] - support[0]![1], where).toBeCloseTo(weight[0]![1] - weight.at(-1)![1], 6);
        // Teker öbür yandayken yazı okundan uzaktadır: yönü söyleyen söz, aynı renkteki çizilen okun yönüdür.
        for (const [color, drawn] of [[ORANGE, weight], [GREEN, support]] as const) {
          const said = recording.texts.filter((text) => text.color === color).map(({ text }) => text);
          expect(said.filter((text) => text === 'yukarı' || text === 'aşağı'), where).toEqual([drawn.at(-1)![1] < drawn[0]![1] ? 'yukarı' : 'aşağı']);
        }
        // Tepki mafsaldan, ağırlık tekerin ortasından başlar; ikisi de düşeydir, mil yataydır.
        expect([support[0]![0], support.at(-1)![0], support[0]![1], weight[0]![1]], where).toEqual([l.side.x, l.side.x, l.side.y, l.side.y]);
        expect(weight[0]![0], where).toBe(weight.at(-1)![0]);
        expect(weight[0]![0], where).toBeGreaterThan(l.side.x);
        expect(Math.sign(momentum.at(-1)![0] - l.side.x), where).toBe(side);
        expect(momentum.at(-1)![1], where).toBeCloseTo(l.side.y, 9);
        // Göz tekerin boştaki uca bakan yüzünü görür: ok tekere doğruysa (göze yaklaşıyorsa) teker saat yönünün tersine döner.
        const hub = weight[0]!;
        const angles = turning.map(([x, y]) => Math.atan2(hub[1] - y, x - hub[0]));
        expect(Math.sign(turnBetween(angles[0]!, angles.at(-1)!)), where).toBe(side);
      }
    }
  });

  it('teker kendi çizgilerinden: iki bakışta da mafsaldan d kadar uzakta ve mile diktir, yarıçapı 0,28 m; mil yatay, direk mafsalın altındadır', () => {
    const view = (22 * Math.PI) / 180;
    for (const l of LAYOUTS) {
      for (const d of [0.05, 0.15, 0.2]) {
        for (const turn of [0, 1.2, 2.9, 4.4]) {
          const recording = draw(l, { d }, { turn, spin: 0 });
          const { shapes } = recording;
          const where = `${l.width}x${l.height} d${d} ${turn}`;
          // Yandan: çemberin parçaları (kalın gri çizgi). Ortası mafsal yüksekliğinde, boyu iki yarıçaptır.
          const rim = shapes.filter((shape) => shape.kind === 'stroke' && shape.color === THEME.muted && !inDial(l)(shape)).flatMap((shape) => shape.points);
          const [left, right] = [Math.min(...rim.map(([x]) => x)), Math.max(...rim.map(([x]) => x))];
          const [top, bottom] = [Math.min(...rim.map(([, y]) => y)), Math.max(...rim.map(([, y]) => y))];
          expect((left + right) / 2 - l.side.x, where).toBeCloseTo(d * l.length * Math.cos(turn - view), 6);
          expect([(top + bottom) / 2 - l.side.y, bottom - top], where).toEqual([expect.closeTo(0, 6), expect.closeTo(2 * 0.28 * l.length, 6)]);
          expect((right - left) / (bottom - top), where).toBeCloseTo(Math.abs(Math.sin(turn - view)), 1);
          expect(bottom, `${where} tekerin altı boş`).toBeLessThan(l.side.floor);
          // Üstten: kalın soluk çubuk
          const [a, b] = wheelBar(l, recording);
          const middle = polar(l, middleOf([a, b]));
          expect(middle.radius, where).toBeCloseTo(d * l.length, 6);
          expect(turnBetween(turn, middle.angle), where).toBeCloseTo(0, 6);
          expect(Math.hypot(b[0] - a[0], b[1] - a[1]), where).toBeCloseTo(2 * 0.28 * l.length, 6);
          expect((b[0] - a[0]) * Math.cos(turn) - (b[1] - a[1]) * Math.sin(turn), where).toBeCloseTo(0, 6);
          // Mil mafsaldan başlar, yandan bakışta yatay kalır ve tekeri geçer.
          const axle = shapes.filter((shape) => shape.kind === 'stroke' && shape.color === THEME.loss);
          expect(axle, where).toHaveLength(2);
          expect(axle.map((shape) => shape.points[0]), where).toEqual([[l.side.x, l.side.y], [l.dial.x, l.dial.y]]);
          expect(axle[0]!.points[1]![1], where).toBeCloseTo(l.side.y, 9);
          expect(lengthOf(axle[1]!.points), where).toBeGreaterThan(d * l.length);
          const post = shapes.find((shape) => shape.kind === 'fillRect' && shape.color === THEME.border)!;
          expect([(post.left + post.right) / 2, post.top], where).toEqual([l.side.x, l.side.y]);
        }
      }
    }
  });

  it('hareket: mil gerçek hızıyla dolanır, iki bakış aynı anı gösterir, teller dönme yayının yönünde ve 10 kat yavaş döner', () => {
    const l = PHONE;
    for (const [spin, sense] of [['out', 1], ['in', -1]] as const) {
      const params = parseGyroscopeParams({ spin });
      let phase = REST;
      for (let i = 0; i < 100; i++) phase = advance(phase, params, 0.02);
      // 2 s: Ω = 0,62564 rad/s ile 1,2513 rad; teller 2 × 30/10 = 6 rad.
      expect(phase.turn).toBeCloseTo(sense * 1.25128, 4);
      expect(phase.spin).toBeCloseTo(sense * 6, 9);
      const hand = only(arrows(l, draw(l, { spin }, phase), BLUE, 'dial'));
      const start = spin === 'out' ? 0 : Math.PI;
      expect(turnBetween(start, polar(l, hand.at(-1)!).angle)).toBeCloseTo(sense * 1.25128, 4);
      // Dilim, yayı, çentikler ve yazılar yerinde durur; dolanan yalnızca mil, H oku ve ucundaki moment okudur (sonraki test).
      const [still, moving] = [draw(l, { spin }), draw(l, { spin }, phase)];
      expect(moving.texts).toEqual(still.texts);
      expect(arrows(l, moving, ORANGE, 'dial')).toHaveLength(2);
      expect(arrows(l, moving, ORANGE, 'dial')[0]).toEqual(only(arrows(l, still, ORANGE, 'dial')));
    }
    // Teker kadranda yukarıdayken (uzakta) direğin arkasında, aşağıdayken (yakında) önündedir; yandan yeri kadrandaki yerinden çıkar.
    const fillsAndRims = (turn: number) => {
      const { shapes } = draw(l, { d: 0.05 }, { turn, spin: 0 });
      const post = shapes.findIndex((shape) => shape.kind === 'fillRect' && shape.color === THEME.border);
      const rims = shapes.flatMap((shape, i) => (shape.kind === 'stroke' && shape.color === THEME.muted && !inDial(l)(shape) ? [i] : []));
      return rims.map((i) => (i < post ? 'arkada' : 'önde'));
    };
    const view = (22 * Math.PI) / 180;
    expect(new Set(fillsAndRims(view + Math.PI / 2))).toEqual(new Set(['arkada']));
    expect(new Set(fillsAndRims(view - Math.PI / 2))).toEqual(new Set(['önde']));
    for (const turn of [0, 1, 2.2, 3.5, 5]) {
      const weight = only(arrows(l, draw(l, {}, { turn, spin: 0 }), ORANGE, 'side'));
      expect(weight[0]![0] - l.side.x).toBeCloseTo(0.15 * l.length * Math.cos(turn - view), 6);
    }
    // Teller, yayın gösterdiği yöne döner: küçük bir adımda sağ üstteki tel yayla aynı yönde ilerler.
    const spoke = (spin: number) => {
      const hub = only(arrows(l, draw(l, {}), ORANGE, 'side'))[0]!;
      const tips = draw(l, {}, { turn: 0, spin }).shapes.filter((shape) => shape.kind === 'stroke' && shape.lineWidth < 2 && shape.points.length === 2 && !inDial(l)(shape) && shape.points[0]![1] === l.side.y);
      return tips.map(({ points }) => Math.atan2(hub[1] - points[1]![1], (points[1]![0] - hub[0]) / Math.sin(view))).filter((angle) => angle > 0.5 && angle < 1);
    };
    expect(turnBetween(spoke(0)[0]!, spoke(0.05)[0]!)).toBeCloseTo(0.05, 6);
  });

  it('mil dolanırken moment oku H okunun ucundadır: yönü çizilen tekerin yerinden r × W, H okuna dik ve ucun gittiği yöndedir; durağan karede yalnızca dilimin yayı vardır', () => {
    const directionOf = (from: P, to: P) => Math.atan2(from[1] - to[1], to[0] - from[0]);
    for (const l of LAYOUTS) {
      expect(arrows(l, draw(l, {}), ORANGE, 'dial')).toHaveLength(1);
      for (const [spin, sense] of [['out', 1], ['in', -1]] as const) {
        for (const [turn, d] of [[0.4, 0.15], [1.9, 0.05], [Math.PI, 0.15], [4.1, 0.2], [5.8, 0.1]] as const) {
          const where = `${l.width}x${l.height} ${spin} ${turn}`;
          const handAt = (at: number) => only(arrows(l, draw(l, { spin, d }, { turn: at, spin: 0 }), BLUE, 'dial'));
          const recording = draw(l, { spin, d }, { turn, spin: 0 });
          const [pivot, tip] = [handAt(turn)[0]!, handAt(turn).at(-1)!];
          const moment = only(arrows(l, recording, ORANGE, 'dial').filter((points) => Math.hypot(points[0]![0] - tip[0], points[0]![1] - tip[1]) < 1e-6));
          const push = directionOf(moment[0]!, moment.at(-1)!);
          // Elle: r mafsaldan tekere, W = −z; r × W = W·(−r_y, r_x): tekerin yönünden 90° saat yönünün tersine.
          const wheel = middleOf(wheelBar(l, recording));
          const r = [wheel[0] - l.dial.x, l.dial.y - wheel[1]] as const;
          expect(turnBetween(Math.atan2(r[0], -r[1]), push), where).toBeCloseTo(0, 6);
          expect(turnBetween(directionOf(pivot, tip), push), `${where}: H okuna dik`).toBeCloseTo((sense * Math.PI) / 2, 6);
          // Bir an sonra okun ucu gerçekten o yana gitmiştir.
          const { turn: later } = advance({ turn, spin: 0 }, parseGyroscopeParams({ spin, d }), 0.02);
          expect(Math.abs(turnBetween(directionOf(tip, handAt(later).at(-1)!), push)), `${where}: ucun gittiği yön`).toBeLessThan(0.02);
          expect(lengthOf(moment), where).toBeGreaterThanOrEqual(18 - 1e-9);
        }
      }
    }
  });

  it('dolanan moment oku hiçbir açıda bir yazıya binmez: mafsala en uzak noktası, yazıların mafsala en yakın noktasından yakındır', () => {
    const failures: string[] = [];
    for (const l of LAYOUTS) {
      for (const omega of [20, 30, 60]) {
        for (let step = 5; step <= 20; step++) {
          for (const spin of ['out', 'in'] as const) {
            const { params, q } = stateOf({ omega, d: step / 100, spin });
            // Kadrandaki turuncu şekiller: dilimin yayı ve ucu, sonra dolanan okun gövdesi ve ucu.
            const moment = draw(l, params, { turn: 2, spin: 0 }).shapes.filter((shape) => shape.color === ORANGE && inDial(l)(shape)).slice(2);
            const farthest = Math.max(...moment.flatMap((shape) => shape.points.map((point) => polar(l, point).radius + (shape.kind === 'stroke' ? shape.lineWidth / 2 : 0))));
            for (const [name, measure] of MEASURES) {
              for (const item of sceneLabels(l, params, sceneTexts(q), false)) {
                const box = labelBox(item, measure);
                const nearest = Math.hypot(Math.max(box.left - l.dial.x, l.dial.x - box.right, 0), Math.max(box.top - l.dial.y, l.dial.y - box.bottom, 0));
                if (moment.length !== 2 || nearest < farthest) failures.push(`${name} ${l.width}x${l.height} ω${omega} d${step} ${spin}: ${item.id}`);
              }
            }
          }
        }
      }
    }
    expect(failures.slice(0, 12)).toEqual([]);
  });

  it('çentikler ok ucunun çemberinde birer saniye arayladır: başlangıç ve dilimin sonuyla birlikte bir turun saniyesi kadar işaret olur', () => {
    for (const l of LAYOUTS) {
      for (const [patch, marks] of [[{}, 10], [{ omega: 60 }, 20], [{ omega: 60, d: 0.05 }, 60], [{ omega: 20, d: 0.2 }, 5], [{ spin: 'in' }, 10]] as const) {
        const ticks = draw(l, patch).shapes.filter((shape) => shape.color === WHITE && shape.kind === 'stroke' && inDial(l)(shape));
        const where = `${l.width} ${JSON.stringify(patch)}`;
        expect(ticks.length + 2, where).toBe(marks);
        const { params, q } = stateOf(patch);
        const step = ((params.spin === 'out' ? 1 : -1) * (q.sweep as number) * Math.PI) / 180;
        ticks.forEach((tick, i) => {
          const [inner, outer] = tick.points.map((point) => polar(l, point)) as [ReturnType<typeof polar>, ReturnType<typeof polar>];
          for (const end of [inner, outer]) expect(turnBetween((params.spin === 'out' ? 0 : Math.PI) + step * (i + 2), end.angle), where).toBeCloseTo(0, 6);
          expect((inner.radius + outer.radius) / 2, where).toBeCloseTo(0.196 * params.omega * l.arrow, 6);
        });
      }
    }
  });

  it('yazıların rengi anlattığı okun rengidir: H ve dilimin açısı mavi, M ve ağırlık turuncu, mafsal yeşil', () => {
    for (const l of LAYOUTS) {
      const colors = draw(l, {}).texts.map(({ text, color }) => [text.replace('\u202f', ' '), color]);
      expect(colors).toEqual([
        ['yandan', THEME.muted],
        ['üstten', THEME.muted],
        ['mafsal', GREEN],
        ['24,5 N', GREEN],
        ['yukarı', GREEN],
        ['ağırlık', ORANGE],
        ['24,5 N', ORANGE],
        ['aşağı', ORANGE],
        ['1 saniyede', BLUE],
        ['35,8°', BLUE],
        ['bir tur', WHITE],
        ['10,0 s', WHITE],
        ['H', BLUE],
        ['M', ORANGE],
      ]);
    }
  });

  it('kilitliyken yalnızca direk, mil ve dönen teker çizilir: H oku, dilim, kuvvet, çentik ve sayı yoktur', () => {
    for (const l of LAYOUTS) {
      const { shapes, texts } = draw(l, {}, REST, true);
      expect(texts.map(({ text }) => text)).toEqual(['yandan', 'üstten']);
      const hidden = shapes.filter((shape) => [BLUE, ORANGE, GREEN].includes(shape.color) || shape.color.startsWith('rgb(106 168 255') || (shape.color === WHITE && shape.kind === 'stroke'));
      expect(hidden).toEqual([]);
      expect(arrows(l, { shapes, texts }, PINK!, 'side')).toHaveLength(1);
    }
  });

  /** Çizginin üstündeki noktalar [px], en çok 4 px arayla */
  const along = ({ points }: DrawnShape): P[] =>
    points.flatMap((to, i) => {
      const from = points[i - 1] ?? to;
      const n = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / 4));
      return Array.from({ length: n }, (_, k): P => [from[0] + ((to[0] - from[0]) * (k + 1)) / n, from[1] + ((to[1] - from[1]) * (k + 1)) / n]);
    });
  /** Birbirine, bir çizgiye ya da ok ucunun çemberine binen ve tuvalden taşan yazılar; `turns` milin denenen açıları */
  const labelProblems = (l: Layout, patch: GyroscopeParams, turns: readonly number[]): string[] => {
    const found: string[] = [];
    const { params, q } = stateOf(patch);
    const labels = sceneLabels(l, params, sceneTexts(q), false);
    const where = `${l.width}x${l.height} ω${patch.omega} d${patch.d} ${patch.spin}`;
    // Durağan karede bütün çizgiler; hareketliyken renkli oklar ve yandan bakışta tekerin kendisi.
    const inks = turns.flatMap((turn) =>
      draw(l, patch, { turn, spin: 0.2 })
        .shapes.filter((shape) => shape.kind === 'stroke' && shape.color !== THEME.border)
        .filter((shape) => turn === 0 || !inDial(l)(shape) || [BLUE, ORANGE, WHITE].includes(shape.color))
        // Ok ucunun çemberi (`arc`) kayıtta yalnızca köşeleriyle durur; aşağıda ayrıca sınanır.
        .filter((shape) => !(shape.lineWidth === 1 && shape.points.length === 2))
        .flatMap((shape) => along(shape).map((point) => ({ point, pad: shape.lineWidth / 2 }))),
    );
    const radius = 0.196 * patch.omega * l.arrow;
    for (const [name, measure] of MEASURES) {
      const boxes = labels.map((label) => [label.id, labelBox(label, measure)] as const);
      boxes.forEach(([id, box], i) => {
        if (box.left < 0 || box.right > l.width || box.top < 0 || box.bottom > l.height) found.push(`${name} ${where}: ${id} taşıyor`);
        for (const [other, b] of boxes.slice(i + 1)) if (overlaps(box, b, 0)) found.push(`${name} ${where}: ${id} ile ${other}`);
        const hit = inks.some(({ point: [x, y], pad }) => x > box.left - pad && x < box.right + pad && y > box.top - pad && y < box.bottom + pad);
        if (hit) found.push(`${name} ${where}: ${id} çizginin üstünde`);
        // Çemberin kutuya en yakın noktası
        const nearest = [Math.max(box.left, Math.min(l.dial.x, box.right)), Math.max(box.top, Math.min(l.dial.y, box.bottom))] as const;
        const farthest = Math.max(...[box.left, box.right].flatMap((x) => [box.top, box.bottom].map((y) => Math.hypot(x - l.dial.x, y - l.dial.y))));
        if (Math.hypot(nearest[0] - l.dial.x, nearest[1] - l.dial.y) < radius + 1 && farthest > radius - 1) found.push(`${name} ${where}: ${id} çemberin üstünde`);
      });
    }
    return found;
  };

  it('yazılar birbirine ve çizgilere binmez, tuvalden taşmaz: bütün düzenlerde, mil dolanırken de; değerler tablodakidir', () => {
    const failures: string[] = [];
    for (const l of LAYOUTS) {
      for (const omega of [20, 25, 30, 45, 60]) {
        for (const d of [0.05, 0.1, 0.15, 0.2]) {
          for (const spin of ['out', 'in'] as const) {
            failures.push(...labelProblems(l, { omega, d, spin }, [0, 0.7, 1.5, 2.4, 3.2, 4, 4.8, 5.6]));
            const drawn = draw(l, { omega, d, spin }).texts.map(({ text }) => text);
            const rows = readoutRows(stateOf({ omega, d, spin }).q, false).map((row) => row.value);
            if (!drawn.includes(rows[2]!) || !drawn.includes(rows[3]!)) failures.push(`${l.width} ω${omega} d${d}: dilimin açısı ya da tur tablodakiyle aynı değil`);
          }
        }
      }
    }
    expect(failures.slice(0, 12)).toEqual([]);
  });

  it('durağan karede ızgaranın 1312 durumunun hiçbirinde yazı çakışmaz (en dar ve olağan telefon, geniş ekran)', () => {
    const failures: string[] = [];
    let states = 0;
    for (const l of [boxOf(262), PHONE, boxOf(842)]) {
      for (let omega = 20; omega <= 60; omega++) {
        for (let step = 5; step <= 20; step++) {
          for (const spin of ['out', 'in'] as const) {
            failures.push(...labelProblems(l, { omega, d: step / 100, spin }, [0]));
            states++;
          }
        }
      }
    }
    expect(states).toBe(3 * 1312);
    expect(failures.slice(0, 12)).toEqual([]);
  });

  it('çizim her durumda ve dolanmanın her anında tuvalin içinde, kendi yarısında kalır', () => {
    const out = new Set<string>();
    for (const l of LAYOUTS) {
      const edge = l.compact ? l.dial.box.y : l.dial.box.x;
      for (const patch of [{ omega: 60, d: 0.2 }, { omega: 60, d: 0.05 }, { omega: 20, d: 0.2 }, { omega: 60, d: 0.2, spin: 'in' }] as const) {
        for (let turn = 0; turn < 6.3; turn += 0.3) {
          for (const shape of draw(l, patch, { turn, spin: 0 }).shapes) {
            const pad: Box = { left: shape.left, right: shape.right, top: shape.top, bottom: shape.bottom };
            if (pad.left < 0 || pad.right > l.width || pad.top < 0 || pad.bottom > l.height) out.add(`${l.width}x${l.height} ${JSON.stringify(patch)} ${turn.toFixed(1)}: ${shape.color} taşıyor`);
            const [low, high] = l.compact ? [pad.top, pad.bottom] : [pad.left, pad.right];
            if (low < edge - 0.5 && high > edge + 0.5 && !(shape.color === THEME.border)) out.add(`${l.width}x${l.height} ${JSON.stringify(patch)}: ${shape.color} öbür bakışa giriyor`);
          }
        }
      }
    }
    expect([...out].slice(0, 8)).toEqual([]);
  });
});

describe('jiroskop metinleri', () => {
  const squash = (text: string) => text.replaceAll('\u202f', ' ');
  const values = (patch: Partial<GyroscopeParams>, locked = false) => readoutRows(stateOf(patch).q, locked).map(({ value }) => squash(value));

  it('tablo: adlar ve değerler elle; kilitliyken hepsi gizlidir', () => {
    expect(readoutRows(stateOf().q, false).map(({ label, symbol }) => `${label} ${symbol}`.trim())).toEqual([
      'Ağırlığın momenti M',
      'Dolanma hızı Ω',
      'Bir saniyede dolandığı açı',
      'Bir turun süresi',
      'Dolanma yönü, üstten',
    ]);
    expect(values({})).toEqual(['3,68 N·m', '0,63 rad/s', '35,8°', '10,0 s', 'saat yönünün tersine']);
    expect(values({ omega: 60 })).toEqual(['3,68 N·m', '0,31 rad/s', '17,9°', '20,1 s', 'saat yönünün tersine']);
    expect(values({ omega: 20, d: 0.2, spin: 'in' })).toEqual(['4,91 N·m', '1,25 rad/s', '71,7°', '5,0 s', 'saat yönünde']);
    expect(new Set(values({}, true))).toEqual(new Set(['—']));
  });

  it('özet her kontrolle değişir; kilitliyken dolanmanın değeri söylenmez; açıklama tekerin sabitlerini yazar', () => {
    const say = (patch: Partial<GyroscopeParams>, locked = false) => squash(summaryText(stateOf(patch).q, locked));
    expect(say({})).toBe(
      'Teker 30 rad/s ile dönüyor, mafsala uzaklığı 0,15 m, H oku tekere doğru bakıyor. Ağırlığın momenti 3,68 N·m. ' +
        'Mil üstten bakınca saat yönünün tersine dolanıyor: bir saniyede 35,8°, bir tur 10,0 s.',
    );
    for (const patch of [{ omega: 31 }, { d: 0.16 }, { spin: 'in' }] as const) expect(say(patch)).not.toBe(say({}));
    expect(say({ spin: 'in' })).toContain('H oku tekerin tersine bakıyor');
    expect(say({ spin: 'in' })).toContain('saat yönünde dolanıyor');
    expect(say({}, true)).toBe('Teker 30 rad/s ile dönüyor, mafsala uzaklığı 0,15 m, H oku tekere doğru bakıyor.');
    const label = (patch: Partial<GyroscopeParams>, locked = false) => squash(stageLabel(stateOf(patch).q, locked));
    expect(label({}, true)).toMatch(/Bir ok tekerin dönme yönünü gösteriyor; öbür oklar ve değerler tahminden sonra görünür\.$/);
    expect(label({}, true)).not.toMatch(/\d|saat yönü/);
    expect(label({})).toContain('oku tekere doğru bakıyor. Ağırlığın momenti ucunu yana itiyor; ok bir saniyede 35,8° dönüyor, mil saat yönünün tersine dolanıyor.');
    expect(label({ omega: 20, d: 0.2, spin: 'in' })).toContain('oku tekerin tersine bakıyor. Ağırlığın momenti ucunu yana itiyor; ok bir saniyede 71,7° dönüyor, mil saat yönünde dolanıyor.');
    expect(squash(LEGEND.map(({ text }) => text).join(' '))).toContain('Teker: 2,5 kg, yarıçapı 0,28 m');
    expect(LEGEND.map(({ swatch }) => swatch)).toEqual(['spin', 'momentum', 'push', 'support', 'tick']);
    // Dilim durur, moment dolanır: açıklama hangi saniyenin çizildiğini söyler (dilim durağan karede, teker sağdayken okun ucunda başlar).
    expect(LEGEND.find(({ swatch }) => swatch === 'push')!.text.replace(/\s/g, ' ')).toBe(
      "Ağırlık; üstten bakışta momenti M: yönü mille birlikte döner. Boyalı dilim, mil sağdayken başlayan 1 saniyedir; yayı, M'nin ok ucunu ittiği yoldur",
    );
  });
});
