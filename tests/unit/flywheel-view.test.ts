import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { READY, SLOW_MOTION, STILL, advance, computeLayout, type Layout, type Moment } from '@/components/sims/flywheel/geometry';
import { labelBox, sceneLabels } from '@/components/sims/flywheel/labels';
import { drawScene } from '@/components/sims/flywheel/renderer';
import { LEGEND, SLOW_NOTE, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/flywheel/text';
import { overlaps, type Box, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import { FLYWHEEL_RANGES, flywheelSim, wheelOf, type FlywheelParams } from '@/lib/sim/flywheel.sim';
import { recordingCanvas, type DrawnShape, type Recording } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const layoutFor = (width: number): Layout => computeLayout(width, Math.floor(stageBoxHeight(STAGES.flywheel!, width)));
/** 320, 390 ve 480 px'lik telefon, dar sahne eşiğinin iki yanı, 1024 ve 1280 px'lik pencere */
const WIDTHS = [262, 332, 420, 519, 520, 600, 842];
const grid = ({ min, max, step }: { min: number; max: number; step: number }) =>
  Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => Math.round((min + i * step) * 1e6) / 1e6);
const [NS, WS] = [grid(FLYWHEEL_RANGES.speed), grid(FLYWHEEL_RANGES.work)];
const THEME: Theme = {
  text: '#e8edf7', muted: '#a3b0cb', border: '#2a3757', surface: '#121a2e', staticColor: '#6aa8ff', staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff', dynamic: '#ff9d4d', elevation: '#5fd38d', loss: '#8e9bb5', mark: '#f472b6', warn: '#fbbf24', bad: '#ff7b7b',
};
const [STORE, STROKE, MOTOR] = [THEME.staticColor, THEME.dynamic, THEME.elevation];
const OPEN: FlywheelParams = { inertia: 20, speed: 240, work: 2 };
const END: FlywheelParams = { ...OPEN, inertia: 80 };
/** Uçlar ve aradan birkaç durum */
const SOME: FlywheelParams[] = [OPEN, END, { inertia: 20, speed: 200, work: 3 }, { inertia: 100, speed: 300, work: 1 }, { inertia: 47, speed: 270, work: 2.5 }];

/** Ürünün işlevlerinden bağımsız hesap [kJ, d/dk]: 1 s'lik dönem, 0,1 s'lik vuruş */
function byHand({ inertia, speed, work }: FlywheelParams, time = 0.1) {
  const kj = (rpm: number) => (inertia * ((rpm * Math.PI) / 30) ** 2) / 2000;
  const energy = kj(speed) - (time <= 0.1 ? 9 * work * time : work * (1 - time));
  return { stored: kj(speed), taken: 0.9 * work, rpm: (Math.sqrt((2000 * energy) / inertia) * 30) / Math.PI };
}

function draw(l: Layout, params: FlywheelParams, { moment = STILL, locked = false, cursor = false }: { moment?: Moment; locked?: boolean; cursor?: boolean } = {}): Recording {
  const texts = sceneTexts(flywheelSim.solve({ ...params }), locked);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, l, { labels: sceneLabels(l, params, texts), params, moment: locked ? READY : moment, cursor, strokeKw: texts.strokeKw, live: texts.live }, THEME);
  return recording;
}

const middle = (box: Box) => [(box.left + box.right) / 2, (box.top + box.bottom) / 2] as const;
const areaOf = (box: Box) => (box.right - box.left) * (box.bottom - box.top);
/** Çizilenin kendisinden okunan nesneler; eksenler üstlerinde yazan sayılarla okunur. */
function read({ shapes, texts }: Recording) {
  const label = (text: RegExp) => texts.find((item) => text.test(item.text))!;
  const rects = (kind: DrawnShape['kind'], color: string) => shapes.filter((shape) => shape.kind === kind && shape.color === color);
  /** Grafik, "güç" yazısının solundan başlar; depo onun solunda ya da (telefonda) üstündedir. */
  const chart = label(/^güç$/);
  const inChart = (shape: Box) => shape.left >= chart.left - 1 && shape.bottom > chart.bottom;
  const [store] = rects('fillRect', 'rgb(106 168 255 / 0.6)');
  const water = store!;
  const full = water.bottom - middle(label(/^300$/))[1];
  const frames = rects('strokeRect', STROKE);
  const hatched = rects('fillRect', 'rgb(255 157 77 / 0.22)');
  // Göbek dolu dairedir; çember, kutusunun ortası göbekte olan yaydır (kolların kutusu göbekten başlar).
  const hub = middle(shapes.find((shape) => shape.kind === 'fill' && shape.color === STORE)!);
  const centered = (shape: Box) => Math.hypot(middle(shape)[0] - hub[0], middle(shape)[1] - hub[1]) < 1e-9;
  const wheel = shapes.find((shape) => shape.kind === 'stroke' && shape.color === STORE && centered(shape))!;
  return {
    label,
    water,
    /** Hızın çentiklerinden [d/dk]: derinlik hızın karesiyle orantılıdır. */
    rpmOf: (y: number) => 300 * Math.sqrt((water.bottom - y) / full),
    stream: rects('fillRect', 'rgb(106 168 255 / 0.85)')[0],
    tap: rects('fillRect', MOTOR).filter((shape) => !inChart(shape)),
    bucket: frames.find((shape) => !inChart(shape)),
    emptied: hatched.find((shape) => !inChart(shape)),
    tower: frames.find(inChart)!,
    towerHatch: hatched.find(inChart)!,
    motorBand: rects('fillRect', MOTOR).find(inChart),
    cursor: shapes.find((shape) => shape.kind === 'stroke' && shape.color === THEME.text && shape.dash.length === 0 && inChart({ ...shape, bottom: shape.bottom })),
    levels: shapes.filter((shape) => shape.kind === 'stroke' && shape.color === THEME.text && shape.dash.length > 0),
    wheel,
    hub,
    spokes: shapes.filter((shape) => shape.kind === 'stroke' && shape.color === STORE && shape.points.length === 2 && Math.hypot(shape.points[0]![0] - hub[0], shape.points[0]![1] - hub[1]) < 1e-9),
    pulley: shapes.find((shape) => shape.kind === 'fill' && shape.color === MOTOR)!,
    belt: shapes.filter((shape) => shape.kind === 'stroke' && shape.color === THEME.muted && shape.lineWidth === 1.5 && shape.points.length === 2 && shape.points[0]![0] !== shape.points[1]![0] && shape.points[0]![1] !== shape.points[1]![1]),
    ram: rects('fillRect', STROKE),
    sheet: rects('fillRect', THEME.text)[0]!,
    timeOf: (x: number) => (x - chart.left) / (label(/^1\ss$/).right - chart.left),
  };
}

describe('volan sahnesi: ölçek', () => {
  it('deponun eni I, derinliği hızın karesi, suyun alanı volandaki enerjidir; ölçek hiçbir durumda değişmez', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const scale = (params: FlywheelParams) => {
        const { water, rpmOf, label } = read(draw(l, params));
        expect([rpmOf(middle(label(/^100$/))[1]), rpmOf(middle(label(/^200$/))[1])]).toEqual([expect.closeTo(100, 6), expect.closeTo(200, 6)]);
        const { rpm, stored, taken } = byHand(params);
        expect(rpmOf(water.top), `${width} ${JSON.stringify(params)}`).toBeCloseTo(rpm, 6);
        return [(water.right - water.left) / params.inertia, areaOf(water) / (stored - taken), water.left, water.bottom];
      };
      const [perInertia, perKj, left, bottom] = scale(OPEN);
      for (const params of SOME) expect(scale(params)).toEqual([expect.closeTo(perInertia!, 9), expect.closeTo(perKj!, 6), left, bottom]);
      expect(perInertia! * 20).toBeGreaterThan(20);
    }
  });

  it('kova: aynı iş için alanı hep aynıdır ve suyla aynı ölçektedir; üstü vuruştan önceki, altı sonundaki hızdadır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const params of SOME) {
        const { water, bucket, emptied, rpmOf } = read(draw(l, params));
        const { rpm, stored, taken } = byHand(params);
        const where = `${width} ${JSON.stringify(params)}`;
        expect([rpmOf(bucket!.top), rpmOf(bucket!.bottom)], where).toEqual([expect.closeTo(params.speed, 6), expect.closeTo(rpm, 6)]);
        expect(areaOf(bucket!) / taken, where).toBeCloseTo(areaOf(water) / (stored - taken), 6);
        expect([bucket!.left, bucket!.right]).toEqual([water.left, water.right]);
        // Durağan karede kova bütünüyle boştur: taralı alan çerçevenin tamamıdır, su onun altındadır.
        expect([emptied!.top, emptied!.bottom, water.top]).toEqual([bucket!.top, expect.closeTo(bucket!.bottom, 9), expect.closeTo(bucket!.bottom, 9)]);
      }
      const buckets = [20, 45, 100].flatMap((inertia) => [200, 300].map((speed) => areaOf(read(draw(l, { inertia, speed, work: 2 })).bucket!)));
      for (const area of buckets) expect(area).toBeCloseTo(buckets[0]!, 6);
      expect(areaOf(read(draw(l, { ...OPEN, work: 3 })).bucket!)).toBeCloseTo(1.5 * buckets[0]!, 6);
    }
  });

  it('güç grafiği: kule ile motorun şeridi eşit alandır; şerit on kat alçak, on kat uzundur ve volana bağlı değildir', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const strip = (params: FlywheelParams) => {
        const { tower, towerHatch, motorBand, timeOf, label } = read(draw(l, params));
        const band = motorBand!;
        expect([timeOf(tower.left), timeOf(tower.right), timeOf(band.left), timeOf(band.right)]).toEqual([0, 0.1, 0, 1].map((time) => expect.closeTo(time, 6)));
        expect(middle(label(/^0,1\ss$/))[0]).toBeCloseTo(tower.right, 6);
        expect([tower.bottom, areaOf(tower), tower.bottom - tower.top]).toEqual([band.bottom, expect.closeTo(areaOf(band), 6), expect.closeTo(10 * (band.bottom - band.top), 6)]);
        // Kulenin şeridin üstünde kalan taralı parçası, kuleden sonra volana giren kadardır.
        const after = { ...band, left: tower.right };
        expect([areaOf(towerHatch), towerHatch.bottom]).toEqual([expect.closeTo(areaOf(after), 6), expect.closeTo(band.top, 9)]);
        return areaOf(tower) / params.work;
      };
      const perKj = strip(OPEN);
      for (const params of SOME) expect(strip(params)).toBeCloseTo(perKj, 6);
    }
  });

  it('telefonda ana etki: gösteri depoyu dört kat genişletir, seviyenin inişini dörtte bire indirir', () => {
    for (const [width, first] of [[262, 34], [332, 34], [842, 58]] as const) {
      const l = layoutFor(width);
      const [open, end] = [read(draw(l, OPEN)).bucket!, read(draw(l, END)).bucket!];
      expect(open.bottom - open.top, `${width}`).toBeGreaterThan(first);
      expect((open.bottom - open.top) / (end.bottom - end.top)).toBeCloseTo(4, 6);
      expect((end.right - end.left) / (open.right - open.left)).toBeCloseTo(4, 6);
    }
  });
});

describe('volan sahnesi: hareketin yönü', () => {
  it('vuruşta seviye iner, sonra yavaşça dolar; kovanın çerçevesi yerinde kalır, taralı parçası yalnızca boşalan kısımdır', () => {
    for (const width of [332, 842]) {
      const l = layoutFor(width);
      for (const params of [OPEN, END]) {
        const frame = read(draw(l, params)).bucket!;
        for (const time of [0, 0.02, 0.05, 0.1, 0.3, 0.6, 0.99]) {
          const { water, bucket, emptied, cursor, rpmOf, timeOf } = read(draw(l, params, { moment: { time, angle: 0 }, cursor: true }));
          expect(rpmOf(water.top), `${width} ${time}`).toBeCloseTo(byHand(params, time).rpm, 6);
          expect([bucket!.top, bucket!.bottom]).toEqual([frame.top, frame.bottom]);
          if (time === 0) expect(emptied).toBeUndefined();
          else expect([emptied!.top, emptied!.bottom]).toEqual([frame.top, expect.closeTo(water.top, 9)]);
          // Zaman çizgisi grafikte soldan sağa gider.
          expect([timeOf(cursor!.left), timeOf(cursor!.right)]).toEqual([expect.closeTo(time, 6), expect.closeTo(time, 6)]);
        }
      }
      expect(read(draw(l, OPEN)).cursor).toBeUndefined();
    }
  });

  it('volan saat yönünün tersine, modeldeki hızın dörtte biriyle döner; bir dönem ekranda dört saniyedir', () => {
    expect(SLOW_MOTION).toBe(4);
    expect(SLOW_NOTE).toBe('Hareket 4 kat yavaşlatılmıştır');
    const l = layoutFor(332);
    /** Kolların açısı [rad], tuvalde yukarı artı */
    const angles = (moment: Moment) => {
      const { spokes } = read(draw(l, OPEN, { moment }));
      expect(spokes).toHaveLength(5);
      return spokes.map(({ points: [from, to] }) => Math.atan2(from![1] - to![1], to![0] - from![0]));
    };
    const step = 1 / 60;
    let moment: Moment = { time: 0, angle: 0 };
    let [turned, last] = [0, angles(moment)];
    const passed: number[] = [];
    for (let i = 0; i < 240; i++) {
      moment = advance(wheelOf(OPEN), moment, step);
      const now = angles(moment);
      const moved = Math.atan2(Math.sin(now[0]! - last[0]!), Math.cos(now[0]! - last[0]!));
      expect(moved, `${i}`).toBeGreaterThan(0);
      passed.push(moved / step);
      turned += moved;
      last = now;
    }
    // Dört saniyede dönem başa döner: 240-202,9 d/dk ile bir saniyede dönülen açı.
    expect(Math.min(moment.time, 1 - moment.time)).toBeLessThan(1e-9);
    const samples = Array.from({ length: 2000 }, (_, i) => (byHand(OPEN, (i + 0.5) / 2000).rpm * Math.PI) / 30);
    expect(turned).toBeCloseTo(samples.reduce((sum, omega) => sum + omega, 0) / samples.length, 1);
    // En yavaş anı vuruşun sonundadır (ekranda 0,4 s).
    expect(Math.abs(passed.indexOf(Math.min(...passed)) - 24)).toBeLessThanOrEqual(1);
  });

  it('koç vuruşta aşağı iner ve sacı deler, sonra yukarı kalkar; sac yerinden oynamaz', () => {
    for (const width of [332, 842]) {
      const l = layoutFor(width);
      const at = (time: number) => {
        const { ram, sheet } = read(draw(l, OPEN, { moment: { time, angle: 0 } }));
        return { tip: Math.max(...ram.map((part) => part.bottom)), sheet };
      };
      const { sheet } = at(0);
      expect(at(0).tip).toBeCloseTo(sheet.top, 9);
      expect(at(0.05).tip).toBeGreaterThan(at(0).tip);
      expect(at(0.1).tip).toBeGreaterThanOrEqual(sheet.bottom - 1e-9);
      expect(at(0.2).tip).toBeLessThan(at(0.1).tip);
      for (const time of [0.35, 0.5, 0.7]) expect(sheet.top - at(time).tip).toBeGreaterThan(0.1 * (sheet.right - sheet.left));
      expect(at(0.85).tip).toBeLessThan(sheet.top);
      expect(at(0.999).tip).toBeCloseTo(sheet.top, 1);
      for (const time of [0.05, 0.1, 0.5]) expect(at(time).sheet).toEqual(sheet);
    }
  });

  it('volanın dış yarıçapı sabit, çemberinin kalınlığı I ile orantılıdır; kayış motora ve volana teğettir', () => {
    for (const width of [262, 332, 842]) {
      const l = layoutFor(width);
      const sizes = SOME.map((params) => {
        const { wheel } = read(draw(l, params));
        return [(wheel.right - wheel.left + wheel.lineWidth) / 2, wheel.lineWidth / params.inertia];
      });
      for (const size of sizes) expect(size).toEqual([expect.closeTo(sizes[0]![0]!, 9), expect.closeTo(sizes[0]![1]!, 9)]);
      const { wheel, hub, pulley, belt } = read(draw(l, OPEN));
      const [motorX, motorY] = middle(pulley);
      expect(belt).toHaveLength(2);
      for (const { points: [from, to] } of belt) {
        const along = [to![0] - from![0], to![1] - from![1]] as const;
        for (const [point, x, y, radius] of [[from!, motorX, motorY, (pulley.right - pulley.left) / 2], [to!, hub[0], hub[1], (wheel.right - wheel.left + wheel.lineWidth) / 2]] as const) {
          const spoke = [point[0] - x, point[1] - y] as const;
          expect(Math.hypot(...spoke)).toBeCloseTo(radius, 9);
          expect(spoke[0] * along[0] + spoke[1] * along[1]).toBeCloseTo(0, 6);
        }
      }
    }
  });

  it('musluğun suyu tek kalınlıktadır: kalınlığı motorun gücüyle orantılı, boyu musluktan yüzeye kadardır', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const thickness = SOME.map((params) => {
        const { stream, tap, water } = read(draw(l, params));
        expect(stream!.bottom).toBeCloseTo(water.top, 9);
        expect(stream!.top).toBeCloseTo(Math.max(...tap.map((part) => part.bottom)), 9);
        expect([stream!.left > water.left, stream!.right < water.right]).toEqual([true, true]);
        return (stream!.right - stream!.left) / params.work;
      });
      for (const value of thickness) expect(value).toBeCloseTo(thickness[0]!, 9);
    }
  });
});

describe('volan sahnesi: yazılar ve renkler', () => {
  it('iki hız kendi seviyesinin çizgisindedir; tuvaldeki sayılar tablodakidir', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      for (const params of SOME) {
        const recording = draw(l, params);
        const q = flywheelSim.solve({ ...params });
        const [, taken, slowest, delta, peak, motor] = readoutRows(q, false).map((row) => row.value);
        const texts = recording.texts.map(({ text }) => text);
        expect(texts).toEqual(expect.arrayContaining([slowest, `kova ${taken}`, `δ = ${delta}`, `vuruş ${peak}`, `motor ${motor}`, `I = ${params.inertia}\u202fkg·m²`, `${params.speed}\u202fd/dk`]));
        const { water, bucket, levels, tower, motorBand } = read(recording);
        const of = (text: string) => recording.texts.find((item) => item.text === text)!;
        const [before, after] = levels.toSorted((a, b) => a.top - b.top) as [DrawnShape, DrawnShape];
        expect([before.top, after.top, before.left, after.left]).toEqual([bucket!.top, bucket!.bottom, water.right, water.right].map((value) => expect.closeTo(value, 9)));
        const [high, low, bin] = [of(`${params.speed}\u202fd/dk`), of(slowest!), of(`kova ${taken}`)];
        expect([before.top - high.bottom, low.top - after.top]).toEqual([expect.closeTo(3, 6), expect.closeTo(3, 6)]);
        expect(bin.top).toBeGreaterThan(low.bottom);
        expect([before.right, after.right]).toEqual([expect.closeTo(high.right, 6), expect.closeTo(low.right, 6)]);
        // Güçler: vuruşunki kulenin tepesinin yanında, motorunki şeridin hemen üstündedir.
        const [stroke, engine] = [of(`vuruş ${peak}`), of(`motor ${motor}`)];
        expect([stroke.left > tower.right, stroke.top >= tower.top, stroke.top - tower.top < 5]).toEqual([true, true, true]);
        expect([engine.bottom < motorBand!.top, motorBand!.top - engine.bottom < 5]).toEqual([true, true]);
      }
    }
  });

  it('lejantın renkleri çizimin renkleridir: volan ve su mavi, vuruş turuncu, motor yeşil', () => {
    const source = readFileSync(path.resolve('src/components/sims/flywheel/FlywheelView.svelte'), 'utf8');
    const swatch = (name: string) => new RegExp(`\\.swatch--${name} \\{\\s*([^}]+?)\\s*\\}`).exec(source)![1]!;
    expect(LEGEND.map((item) => [item.swatch, swatch(item.swatch)])).toEqual([
      ['store', 'background: var(--c-static);'],
      ['stroke', 'background: var(--c-dynamic);'],
      ['motor', 'background: var(--c-elevation);'],
    ]);
    const recording = draw(layoutFor(332), OPEN);
    const { wheel, spokes, pulley, tap, ram, tower, bucket, motorBand } = read(recording);
    expect(new Set([wheel, ...spokes].map(({ color }) => color))).toEqual(new Set([STORE]));
    expect(new Set([pulley, motorBand!, ...tap].map(({ color }) => color))).toEqual(new Set([MOTOR]));
    expect(new Set([tower, bucket!, ...ram].map(({ color }) => color))).toEqual(new Set([STROKE]));
    expect([tap.length, ram.length]).toEqual([2, 3]);
    const ink = (text: RegExp) => recording.texts.filter((item) => text.test(item.text)).map(({ color }) => color);
    expect([ink(/^motor/), ink(/^(?:vuruş|kova) /), ink(/^(?:240|202,9)\sd\/dk$|^δ|^I =/)]).toEqual([[MOTOR, MOTOR], [STROKE, STROKE], Array.from({ length: 4 }, () => THEME.text)]);
  });

  it('kilitliyken motorun verdiği, kova ve vuruşun sonundaki hız çizilmez; soruda yazan kule ve seçilen volan durur', () => {
    for (const width of [332, 842]) {
      const l = layoutFor(width);
      const recording = draw(l, OPEN, { locked: true });
      const scene = read(recording);
      expect([scene.motorBand, scene.bucket, scene.emptied, scene.stream, scene.cursor, scene.tap]).toEqual([undefined, undefined, undefined, undefined, undefined, []]);
      expect(scene.levels).toHaveLength(1);
      expect(scene.rpmOf(scene.water.top)).toBeCloseTo(240, 6);
      // Kule tek parçadır: motorun payının nerede bittiği taramadan okunmaz.
      expect([scene.towerHatch.top, scene.towerHatch.bottom]).toEqual([scene.tower.top, expect.closeTo(scene.tower.bottom, 9)]);
      expect(recording.texts.map(({ text }) => text.replace(/\s/g, ' '))).toEqual(['d/dk', '100', '200', '300', '240 d/dk', 'I = 20 kg·m²', 'güç', 'vuruş 20 kW', '0,1 s', '1 s', 'motor: ?']);
      // "motor: ?" yazısı kulenin yarı boyundadır: doğru cevabın (kulenin onda biri) da çeldiricilerin de yerini göstermez.
      const [, y] = middle(scene.label(/^motor: \?$/));
      expect((scene.tower.bottom - y) / (scene.tower.bottom - scene.tower.top)).toBeCloseTo(0.5, 6);
    }
  });

  it('yazılar bütün ızgarada birbirine, depoya, kuleye, şeride ve prese binmez; tuvalden taşmaz', () => {
    const failures = new Set<string>();
    const inertias = [...Array.from({ length: 20 }, (_, i) => 20 + 4 * i), 99, 100];
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      // Kapı kilitliyken kontroller kapalıdır: sahne yalnızca açılış durumundadır.
      for (const locked of [false, true]) {
        for (const inertia of locked ? [OPEN.inertia] : inertias) {
          for (const speed of locked ? [OPEN.speed] : NS) {
            for (const work of locked ? [OPEN.work] : WS) {
              const params = { inertia, speed, work };
              const labels = sceneLabels(l, params, sceneTexts(flywheelSim.solve(params), locked));
              // Engeller yalnızca uçlarda çizilenden okunur; arada yazılar aynı kurala göre yer değiştirir.
              const extreme = [20, 100].includes(inertia) && [200, 240, 300].includes(speed);
              const obstacles: Array<[string, Box]> = [];
              if (extreme) {
                const scene = read(draw(l, params, { locked }));
                const press = [scene.wheel, scene.pulley, scene.sheet, ...scene.ram];
                obstacles.push(['depo', { ...scene.water, top: scene.rpmOf(0) > 0 ? middle(scene.label(/^300$/))[1] - 4 : 0 }], ['kule', scene.tower]);
                obstacles.push(['pres', { left: Math.min(...press.map((part) => part.left)), right: Math.max(...press.map((part) => part.right)), top: scene.wheel.top, bottom: l.press.y + 152 * l.press.scale }]);
                for (const level of scene.levels) obstacles.push(['seviye çizgisi', level]);
                for (const part of [...scene.tap, ...(scene.motorBand ? [scene.motorBand] : [])]) obstacles.push(['motor', part]);
              }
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
        }
      }
    }
    expect([...failures]).toEqual([]);
  });

  it('depo, grafik ve pres birbirine değmez; en geniş depo hız yazılarının sütununa girmez', () => {
    for (const width of WIDTHS) {
      const l = layoutFor(width);
      const { water, wheel, sheet, pulley, tower, motorBand, bucket } = read(draw(l, { inertia: 100, speed: 300, work: 3 }));
      const high = read(draw(l, { inertia: 100, speed: 300, work: 3 })).label(/^300\sd\/dk$/);
      expect(high.left - water.right).toBeGreaterThan(5);
      expect(bucket!.top).toBeGreaterThan(20);
      expect([motorBand!.right <= width - 8, tower.top > 0, pulley.left >= 0]).toEqual([true, true, true]);
      const pressRight = Math.max(wheel.right, sheet.right);
      expect(tower.left - pressRight, `${width}`).toBeGreaterThan(l.compact ? 8 : 100);
      if (l.compact) expect(wheel.top - wheel.lineWidth / 2 - water.bottom).toBeGreaterThan(24);
      else expect(water.left - pressRight).toBeGreaterThan(30);
    }
  });
});

describe('volan metinleri', () => {
  const solve = (params: FlywheelParams) => flywheelSim.solve({ ...params });
  const plain = (text: string) => text.replace(/\s/g, ' ');

  it('tablo altı büyüklüğü birimiyle yazar; kilitliyken hepsi gizlidir', () => {
    expect(readoutRows(solve(OPEN), false).map(({ label, symbol, value }) => [label, symbol, plain(value)])).toEqual([
      ['Vuruştan önce volandaki enerji', 'E', '6,32 kJ'],
      ['Vuruşun volandan aldığı enerji', 'ΔE', '1,80 kJ'],
      ['Vuruşun sonundaki hız', 'ω_min', '202,9 d/dk'],
      ['Hız dalgalanması', 'δ', '%16,7'],
      ['Vuruşun gücü', '', '20 kW'],
      ['Motorun gücü', 'P', '2,0 kW'],
    ]);
    expect(readoutRows(solve(END), true).map(({ value }) => value)).toEqual(['—', '—', '—', '—', '—', '—']);
  });

  it('özet üç kontrolü de söyler; kilitliyken modelin sonucunu söylemez', () => {
    expect(plain(summaryText(solve(END), false))).toBe(
      'Volanın atalet momenti 80 kg·m², vuruştan önceki hız 240 d/dk, bir vuruşun işi 2,0 kJ: vuruşun sonundaki hız 231,3 d/dk, hız dalgalanması %3,7, motorun gücü 2,0 kW.',
    );
    expect(new Set([OPEN, { ...OPEN, inertia: 21 }, { ...OPEN, speed: 250 }, { ...OPEN, work: 2.5 }].map((params) => summaryText(solve(params), false))).size).toBe(4);
    expect(plain(summaryText(solve(OPEN), true))).toBe('Volanın atalet momenti 20 kg·m², vuruştan önceki hız 240 d/dk, bir vuruşun işi 2,0 kJ.');
  });

  it('tuvalin adı bütün ızgarada modelin sayılarını söyler; kilitliyken motorun gücünü ve vuruşun depodan aldığını söylemez', () => {
    expect(plain(stageLabel(solve(OPEN), false))).toBe(
      'Üstünde volan dönen pres, volanın enerjisini gösteren su deposu ve bir saniyelik güç grafiği. Volanın atalet momenti 20 kg·m², vuruştan önceki hız 240 d/dk, bir vuruşun işi 2,0 kJ. ' +
        "Vuruş depodan 1,80 kJ alır, hız 202,9 d/dk olur, hız dalgalanması %16,7. Grafikte vuruş 0,1 saniye süren 20 kW'lık bir kule, motor bütün saniye süren 2,0 kW'lık ince bir şerittir; ikisinin alanı eşittir. Değerler tabloda.",
    );
    const comma = (value: number, digits: number) => value.toFixed(digits).replace('.', ',');
    const failures: string[] = [];
    for (const inertia of [20, 21, 55, 99, 100])
      for (const speed of NS)
        for (const work of WS) {
          const params = { inertia, speed, work };
          const { taken, rpm } = byHand(params);
          const label = plain(stageLabel(solve(params), false));
          for (const part of [`Vuruş depodan ${comma(taken + 1e-9, 2)} kJ alır, hız ${comma(rpm, 1)} d/dk olur`, `süren ${10 * work} kW'lık bir kule`, `süren ${comma(work, 1)} kW'lık ince`]) if (!label.includes(part)) failures.push(`${JSON.stringify(params)}: ${part}`);
          const locked = plain(stageLabel(solve(params), true));
          if (new RegExp(`${comma(work, 1)} kW|${comma(taken + 1e-9, 2)} kJ|şerit|${comma(rpm, 1)}`).test(locked) || !locked.includes(`vuruşun gücü ${10 * work} kW`)) failures.push(`kilitli ${JSON.stringify(params)}`);
        }
    expect(failures).toEqual([]);
  });
});
