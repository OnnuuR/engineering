import { beforeAll, describe, expect, it } from 'vitest';
import { overlaps, type Measure, type Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { STAGES } from '@/components/sims/views';
import {
  bareGeometry,
  LIFT_FULL,
  LIFT_LEN,
  LOCKED_AGE,
  computeLayout,
  flowFor,
  insideWing,
  px,
  sceneGeometry,
  travelStartAge,
  type Layout,
} from '@/components/sims/airfoil/geometry';
import { collisions, placeLabels } from '@/components/sims/airfoil/labels';
import { FADE, HOLD, heroLoop, loopFrame, tickLoop, type LoopState } from '@/components/sims/airfoil/loop';
import { LEGEND, drawScene } from '@/components/sims/airfoil/renderer';
import { HIDDEN, directed, readoutRows, sceneTexts, stageLabel, summaryText } from '@/components/sims/airfoil/text';
import { PROFILE_IDS, SPEED, type ProfileId } from '@/lib/physics/airfoil';
import { airfoilSim } from '@/lib/sim/airfoil.sim';
import { recordingCanvas } from './support/recording-canvas';
import { changedFields, deepFreeze } from './support/shared-result';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

const ALPHAS = Array.from({ length: 21 }, (_, i) => i - 10);
const STATES = PROFILE_IDS.flatMap((profile) => ALPHAS.map((alpha) => ({ profile, alpha })));
/** 320 ve 390 px'lik telefon, dar tablet ve 1280 px'lik geniş ekrandaki çizim alanı genişlikleri */
const WIDTHS = [262, 332, 518, 842];
const MEASURES: ReadonlyArray<readonly [string, Measure]> = [
  ['DejaVu', dejavuMeasure],
  ['dar', narrowMeasure],
  ['geniş aralık', wideSpacingMeasure],
];
const layoutAt = (width: number): Layout => computeLayout(width, stageBoxHeight(STAGES.airfoil!, width));

const THEME: Theme = {
  text: '#e8edf7',
  muted: '#a3b0cb',
  border: '#2a3757',
  surface: '#121a2e',
  staticColor: '#6aa8ff',
  staticDeep: '#1d4ed8',
  staticPale: '#cfe1ff',
  dynamic: '#ff9d4d',
  elevation: '#5fd38d',
  loss: '#8e9bb5',
  mark: '#f472b6',
  warn: '#fbbf24',
  bad: '#ff7b7b',
};

function computeScene(width: number, profile: ProfileId, alpha: number, locked: boolean, measure: Measure) {
  const l = layoutAt(width);
  const q = airfoilSim.solve({ profile, alpha });
  const lift = q.lift as number;
  const geometry = sceneGeometry(l, { profile, alpha, lift, locked, age: null });
  const labels = placeLabels(l, geometry, { ...sceneTexts(q), locked, lift }, measure);
  return { l, q, geometry, labels };
}

/**
 * Sahne saf bir hesaptır ve pahalı kısmı yazı yerleşimidir (durum başına 1-4 ms): aynı (genişlik, durum,
 * kilit, ölçü) dosyada bir kez hesaplanır, testler paylaşır. Paylaşılan sahne değiştirilmez: çözüm, yazılar, ok ve
 * ayraç dondurulur. Kanadın ve dumanın nokta dizileri dondurulmaz (yerleşimi 2-3 kat yavaşlatır); onların
 * değişmediğini ve yeniden hesabın aynı sonucu verdiğini "yeniden hesaplanan sahne" testleri sınar.
 */
const scenes = new Map<Measure, Map<string, ReturnType<typeof computeScene>>>();
function scene(width: number, profile: ProfileId, alpha: number, locked = false, measure: Measure = dejavuMeasure) {
  let byState = scenes.get(measure);
  if (!byState) scenes.set(measure, (byState = new Map()));
  const key = `${width}|${profile}|${alpha}|${locked}`;
  let hit = byState.get(key);
  if (!hit) {
    hit = computeScene(width, profile, alpha, locked, measure);
    deepFreeze([hit.q, hit.labels, hit.geometry.arrow, hit.geometry.bracket]);
    Object.freeze(hit.geometry);
    byState.set(key, hit);
  }
  return hit;
}

/**
 * Ortak hesapları testlerden önce, 5 s'lik sınırdan uzak kancalara bölerek yapar. Hata burada yutulur: aynı
 * hesabı isteyen test onu yeniden dener ve kendi adıyla düşer.
 */
const prepare = (work: () => void) =>
  beforeAll(() => {
    try {
      work();
    } catch {
      // Bkz. yukarısı: hatayı test bildirir.
    }
  });

/** 63 durumun dumanı ve tablo değerleri (modülün kendi önbelleğine): kanat başına bir kanca. */
function prepareFlows(): void {
  for (const profile of PROFILE_IDS)
    prepare(() => {
      for (const alpha of ALPHAS) {
        flowFor(profile, alpha);
        airfoilSim.solve({ profile, alpha });
      }
    });
}

function draw(width: number, profile: ProfileId, alpha: number, locked = false) {
  const s = scene(width, profile, alpha, locked);
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, s.l, { geometry: s.geometry, labels: s.labels, locked, opacity: 1 }, THEME);
  return { ...s, recording };
}

const bracketLength = (width: number, profile: ProfileId, alpha: number) => {
  const b = scene(width, profile, alpha).geometry.bracket!;
  return Math.abs(b.xEarly - b.xLate);
};

/** Açık sahnenin verilen ölçülerdeki yerleşimleri: genişlik başına bir kanca. */
function prepareScenes(measures: readonly Measure[]): void {
  for (const width of WIDTHS)
    prepare(() => {
      for (const { profile, alpha } of STATES) for (const measure of measures) scene(width, profile, alpha, false, measure);
    });
}

describe('kanat sahnesinin ölçeği', () => {
  prepareFlows();
  prepareScenes([dejavuMeasure]);

  it('veter telefonda sahne genişliğinin en az %55’i, geniş ekranda en az %35’i; sahne iki ekseni doldurur', () => {
    // 518 px da telefon düzenidir (sahne 520 px'ten dar)
    for (const w of [262, 332, 518]) expect(layoutAt(w).compact).toBe(true);
    for (const w of [262, 332, 518]) expect(layoutAt(w).scale / w).toBeGreaterThanOrEqual(0.55);
    expect(layoutAt(842).compact).toBe(false);
    expect(layoutAt(842).scale / 842).toBeGreaterThanOrEqual(0.35);
    for (const w of WIDTHS) {
      const l = layoutAt(w);
      expect(((l.win.x1 - l.win.x0) * l.scale) / l.width, `${w}`).toBeGreaterThan(0.99);
      expect(((l.win.y1 - l.win.y0) * l.scale) / l.height, `${w}`).toBeGreaterThan(0.99);
    }
  });

  it('ölçek sabit: kanadın firar kenarı ve hücum kenarı her durumda aynı yerde, veter aynı boyda', () => {
    for (const w of WIDTHS) {
      const l = layoutAt(w);
      for (const { profile, alpha } of STATES) {
        const { wing } = scene(w, profile, alpha).geometry;
        const te = px(l, Math.cos((alpha * Math.PI) / 180), -Math.sin((alpha * Math.PI) / 180));
        expect(wing[0]![0]).toBeCloseTo(te[0], 6);
        expect(wing[0]![1]).toBeCloseTo(te[1], 6);
        const chord = Math.max(...wing.map(([x, y]) => Math.hypot(x - te[0], y - te[1])));
        expect(chord / l.scale, `${w} ${profile} ${alpha}`).toBeCloseTo(1, 3);
      }
    }
  });

  it('taşıma oku sabit ölçekli: çizilen ok = L′ / 900 N/m × 0,6 veter; sıfır taşımada ok yok', () => {
    for (const w of WIDTHS) {
      const l = layoutAt(w);
      for (const { profile, alpha } of STATES) {
        const { recording, q } = draw(w, profile, alpha);
        const lift = q.lift as number;
        const shafts = recording.shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.mark);
        const heads = recording.shapes.filter((s) => s.kind === 'fill' && s.color === THEME.mark);
        if (lift === 0) {
          expect([shafts, heads], `${w} ${profile} ${alpha}`).toEqual([[], []]);
          continue;
        }
        // Gövdenin başı çeyrek veterin hizasında, kanadın taşıma yanındaki yüzeyinde; ucun tepesi (dolu üçgenin
        // ilk köşesi) taşımayla orantılı uzaklıkta.
        const [x0, y0] = shafts[0]!.points[0]!;
        const [x1, y1] = heads[0]!.points[0]!;
        const { geometry } = scene(w, profile, alpha);
        expect(x0).toBeCloseTo(geometry.quarter[0], 9);
        expect(x1).toBeCloseTo(x0, 9);
        expect(y0, `${w} ${profile} ${alpha}`).toBeCloseTo(lift > 0 ? geometry.quarterTop : geometry.quarterBottom, 9);
        expect(y0 - y1, `${w} ${profile} ${alpha}`).toBeCloseTo((lift / LIFT_FULL) * LIFT_LEN * l.scale, 6);
      }
    }
    expect(LIFT_FULL).toBeGreaterThan(airfoilSim.solve({ profile: 'cambered', alpha: 10 }).lift as number);
  });

  it('taşıma oku kanadın gövdesinin dışında: gövdesinin noktaları ve ucunun üç köşesi kanadın içinde değil (63 durum, küçük taşıma dahil)', () => {
    const inside: string[] = [];
    for (const w of WIDTHS) {
      for (const { profile, alpha } of STATES) {
        const { recording, geometry, q } = draw(w, profile, alpha);
        // Okun yönü (y, px): taşıma yukarıyken −1. Yüzeye oturan noktalar (gövdenin başı, kısa okta ucun tabanı)
        // ana hattın üstündedir; onlar 2 px dışarı kaydırılarak sınanır (ana hattın çizgisi 1,5 px).
        const away = (q.lift as number) > 0 ? -1 : 1;
        const marks = recording.shapes.filter((s) => s.color === THEME.mark);
        for (const shape of marks) {
          const pts = shape.points;
          const samples =
            shape.kind === 'stroke'
              ? Array.from({ length: 11 }, (_, i) => [pts[0]![0], pts[0]![1] + ((pts[1]![1] - pts[0]![1]) * i) / 10] as const)
              : pts;
          for (const [x, y] of samples)
            if (insideWing(geometry, x, y + 2 * away)) inside.push(`${w} ${profile} ${alpha}: ${shape.kind} (${x.toFixed(1)}, ${y.toFixed(1)})`);
        }
      }
    }
    expect(inside.slice(0, 10)).toEqual([]);
  });

  it('taşıma okunun ucu her durumda tuvalin içinde (en büyük taşımada da, en dar telefonda da)', () => {
    const out: string[] = [];
    for (const w of WIDTHS) {
      for (const { profile, alpha } of STATES) {
        const { l, geometry } = scene(w, profile, alpha);
        if (!geometry.arrow) continue;
        const { y1 } = geometry.arrow;
        if (y1 < 2 || y1 > l.height - 2) out.push(`${w} ${profile} ${alpha}: ${y1.toFixed(1)} / ${l.height.toFixed(0)}`);
      }
    }
    expect(out).toEqual([]);
  });

  it('dumansız ilk kare (duman hesaplanmadan önce): tam karenin kanadı ve akım çizgileri; duman, ok, ayraç yok', () => {
    for (const w of [262, 842]) {
      const l = layoutAt(w);
      for (const [profile, alpha] of [['cambered', 4], ['inverted', -7]] as const) {
        const bare = bareGeometry(l, profile, alpha);
        const { geometry } = scene(w, profile, alpha);
        expect([bare.pulses, bare.arrow, bare.bracket]).toEqual([[], null, null]);
        expect(bare.wing).toEqual(geometry.wing);
        expect(bare.lines).toEqual(geometry.lines);
        expect([bare.quarter, bare.quarterTop, bare.quarterBottom]).toEqual([geometry.quarter, geometry.quarterTop, geometry.quarterBottom]);
      }
    }
  });

  it('ayraç boyu varış farkıyla orantılı: ayraç ≈ V∞·Δt (yüzeye 4 mm yakın zerreler), yönü farkın işaretiyle aynı', () => {
    for (const w of [332, 842]) {
      const l = layoutAt(w);
      for (const { profile, alpha } of STATES) {
        const q = airfoilSim.solve({ profile, alpha });
        const gap = q.gapMs as number;
        const b = scene(w, profile, alpha).geometry.bracket!;
        const expected = ((Math.abs(gap) * SPEED) / 1000) * l.scale;
        const drawn = Math.abs(b.xEarly - b.xLate);
        if (Math.abs(gap) >= 2) {
          expect(drawn / expected, `${w} ${profile} ${alpha}`).toBeGreaterThan(0.85);
          expect(drawn / expected, `${w} ${profile} ${alpha}`).toBeLessThan(1.05);
          expect(b.upperAhead, `${profile} ${alpha}`).toBe(gap > 0);
        } else {
          expect(drawn, `${w} ${profile} ${alpha}`).toBeLessThan(((2.2 * SPEED) / 1000) * l.scale);
        }
      }
    }
  });

  it('ayraç: gösteri sonunda (kamburlu 8°) 390 px’te en az 60, 320 px’te en az 48 CSS pikseli; açılışta (4°) 390 px’te en az 40', () => {
    expect(bracketLength(332, 'cambered', 8)).toBeGreaterThanOrEqual(60);
    expect(bracketLength(262, 'cambered', 8)).toBeGreaterThanOrEqual(48);
    expect(bracketLength(332, 'cambered', 4)).toBeGreaterThanOrEqual(40);
  });

  it('telefonda tek darbe; geniş ekranda yukarı akımda ikinci, bölünmemiş bir darbe (burnun önünde)', () => {
    for (const w of [262, 332, 518]) expect(scene(w, 'cambered', 8).geometry.pulses).toHaveLength(1);
    for (const w of [842]) {
      const l = layoutAt(w);
      const { pulses } = scene(w, 'cambered', 8).geometry;
      expect(pulses).toHaveLength(2);
      for (const v of [...pulses[1]!.upper, ...pulses[1]!.lower]) expect(v.x).toBeLessThan(l.ox);
    }
  });

  it('kahraman karesinde üst ve alt parça bölünmüş: öndeki yüzey zerresi taşıma yukarıyken üstteki', () => {
    for (const { profile, alpha } of STATES) {
      const q = airfoilSim.solve({ profile, alpha });
      const { pulses, bracket } = scene(332, profile, alpha).geometry;
      const upper = pulses[0]!.upper[0]!;
      const lower = pulses[0]!.lower[0]!;
      expect(bracket!.xEarly).toBe(bracket!.upperAhead ? upper.x : lower.x);
      if ((q.lift as number) > 1) expect(upper.x).toBeGreaterThan(lower.x);
      if ((q.lift as number) < -1) expect(upper.x).toBeLessThan(lower.x);
    }
  });

  it('boyayıcı kilitli karede ayraç, ok ve yazı çizmez (geometride olsalar bile)', () => {
    const open = scene(332, 'cambered', 8);
    expect(open.geometry.bracket).not.toBeNull();
    const { ctx, recording } = recordingCanvas();
    drawScene(ctx, open.l, { geometry: open.geometry, labels: open.labels, locked: true, opacity: 1 }, THEME);
    expect(recording.texts).toEqual([]);
    expect(recording.shapes.filter((s) => s.color === THEME.mark)).toEqual([]);
    expect(recording.shapes.filter((s) => s.color === THEME.text && s.points.length < 20)).toEqual([]);
  });

  it('kilitliyken ayraç, ok ve yazı çizilmez; darbe burna dayanmış ve bölünmemiş', () => {
    for (const w of WIDTHS) {
      for (const { profile, alpha } of STATES.filter((_, i) => i % 4 === 0)) {
        const { recording, geometry, labels } = draw(w, profile, alpha, true);
        expect(labels).toEqual([]);
        expect(geometry.bracket).toBeNull();
        expect(geometry.arrow).toBeNull();
        expect(recording.texts).toEqual([]);
        // Ok (pembe) ve ayraç (kısa, yazı renginde çizgi) yok; yazı renginde yalnızca kanadın ana hattı
        expect(recording.shapes.filter((s) => s.color === THEME.mark)).toEqual([]);
        expect(recording.shapes.filter((s) => s.color === THEME.text && s.points.length < 20)).toEqual([]);
        expect(geometry.pulses).toHaveLength(1);
        // Darbe bölünmemiş: yüzeye en yakın iki zerre yan yana (henüz kanadın iki yanına ayrılmadı)
        const { s } = flowFor(profile, alpha);
        const row = s.positions[Math.round(LOCKED_AGE / s.dt)]!;
        expect(Math.abs(row[s.iUpper]![0] - row[s.iUpper - 1]![0])).toBeLessThan(0.05);
        expect(Math.max(row[s.iUpper]![0], row[s.iUpper - 1]![0])).toBeLessThan(0.05);
      }
    }
  });

  it('çizim temiz bir kareyle başlar (tarayıcı kaydı son kareyi `clearRect`ten sayar)', () => {
    const { ctx } = recordingCanvas();
    const calls: string[] = [];
    const spy = new Proxy(ctx, {
      get(target, prop, receiver) {
        const value = Reflect.get(target, prop, receiver);
        if (typeof value !== 'function') return value;
        return (...args: unknown[]) => {
          calls.push(String(prop));
          return (value as (...rest: unknown[]) => unknown).apply(target, args);
        };
      },
    });
    const s = scene(332, 'cambered', 4);
    drawScene(spy, s.l, { geometry: s.geometry, labels: s.labels, locked: false, opacity: 1 }, THEME);
    expect(calls[0]).toBe('clearRect');
  });

  it('darbe yoldayken (ayraç yok) ayraç yazısı da çizilmez; taşıma yazıları kalır', () => {
    for (const width of [332, 842]) {
      const s = scene(width, 'cambered', 8);
      const travel = sceneGeometry(s.l, { profile: 'cambered', alpha: 8, lift: s.q.lift as number, locked: false, age: 0.3 });
      expect(travel.bracket).toBeNull();
      const { ctx, recording } = recordingCanvas();
      drawScene(ctx, s.l, { geometry: travel, labels: s.labels, locked: false, opacity: 1 }, THEME);
      const texts = recording.texts.map((t) => t.text).join(' ');
      expect(texts).not.toMatch(/ms önce/);
      expect(texts).toMatch(/L′ 771/);
    }
  });
});

describe('kanat sahnesinin yazıları', () => {
  prepareFlows();
  prepareScenes(MEASURES.map(([, measure]) => measure));

  for (const width of WIDTHS) {
    it(`yazılar kanada, görünür dumana, oka, ayraca, birbirine ve kenara değmez: ${width} px, 63 durum × kilitli/açık × üç ölçü`, () => {
      const found: string[] = [];
      for (const { profile, alpha } of STATES)
        for (const locked of [false, true])
          for (const [font, measure] of MEASURES) {
            const { l, geometry, labels } = scene(width, profile, alpha, locked, measure);
            if (!locked && labels.map((p) => p.id).join() !== 'gap,lift,et') found.push(`${profile} ${alpha} ${font}: eksik yazı`);
            for (const problem of collisions(l, geometry, labels)) found.push(`${profile} ${alpha}°${locked ? ' kilitli' : ''} ${font}: ${problem}`);
          }
      expect(found.slice(0, 20)).toEqual([]);
    });
  }

  it('yazı payları ürünün engel listesinden bağımsız: kenardan ve oktan 2 px, ayraç yazısı öbür yazılardan 3 px; kutu yazının ölçüsü kadar', () => {
    const found: string[] = [];
    for (const width of WIDTHS)
      for (const { profile, alpha } of STATES)
        for (const [font, measure] of MEASURES) {
          const { l, geometry, labels } = scene(width, profile, alpha, false, measure);
          const tag = `${width} ${profile} ${alpha} ${font}`;
          // Çizilen ok: gövde ile ucun ±7 px'lik tabanı
          const a = geometry.arrow;
          const arrow = a && { left: a.x - 7, right: a.x + 7, top: Math.min(a.y0, a.y1), bottom: Math.max(a.y0, a.y1) };
          for (const { id, box, lines, size } of labels) {
            if (Math.min(box.left, box.top, l.width - box.right, l.height - box.bottom) < 2) found.push(`${tag}: ${id} kenara 2 px'ten yakın`);
            if (arrow && overlaps(box, arrow, 2)) found.push(`${tag}: ${id} oka 2 px'ten yakın`);
            if (Math.abs(box.right - box.left - Math.max(...lines.map((t) => measure(t, size, 600)))) > 1e-6) found.push(`${tag}: ${id} kutusu yazının genişliğinde değil`);
          }
          const gap = labels.find((p) => p.id === 'gap')!;
          for (const other of labels) if (other !== gap && overlaps(gap.box, other.box, 3)) found.push(`${tag}: gap ile ${other.id} arası 3 px'ten az`);
        }
    expect(found.slice(0, 20)).toEqual([]);
  });

  it('eşit geçiş yazısı her durumda L′ yazısının kanattan uzak yanında; sıfır taşımada L′ çeyrek veterin hemen üstünde', () => {
    const found: string[] = [];
    for (const width of WIDTHS)
      for (const { profile, alpha } of STATES)
        for (const [font, measure] of MEASURES) {
          const { geometry, labels } = scene(width, profile, alpha, false, measure);
          const lift = labels.find((p) => p.id === 'lift')!;
          const et = labels.find((p) => p.id === 'et')!;
          const up = (airfoilSim.solve({ profile, alpha }).lift as number) >= 0;
          const tag = `${width} ${profile} ${alpha} ${font}`;
          if (up ? et.box.bottom > lift.box.top : et.box.top < lift.box.bottom) found.push(`${tag}: eşit geçiş yazısı kanat yanında`);
          if (!geometry.arrow) {
            const [qx] = geometry.quarter;
            if (lift.box.bottom > geometry.quarterTop || lift.box.bottom < geometry.quarterTop - 40) found.push(`${tag}: L′ çeyrek veterin üstünde değil`);
            if (lift.box.left > qx + 12 || lift.box.right < qx - 12) found.push(`${tag}: L′ çeyrek veterin hizasında değil`);
          }
        }
    expect(found.slice(0, 20)).toEqual([]);
  });

  it('eşit geçiş yazısı L′ yazısına bağlı: yatayda L′ yazısıyla örtüşür, dikeyde en çok 30 px ötede (kenara kopmaz)', () => {
    const found: string[] = [];
    for (const width of WIDTHS)
      for (const { profile, alpha } of STATES)
        for (const [font, measure] of MEASURES) {
          const { labels } = scene(width, profile, alpha, false, measure);
          const lift = labels.find((p) => p.id === 'lift')!.box;
          const et = labels.find((p) => p.id === 'et')!.box;
          const tag = `${width} ${profile} ${alpha} ${font}`;
          if (et.right < lift.left || et.left > lift.right) found.push(`${tag}: yatayda kopuk`);
          if (Math.max(et.top - lift.bottom, lift.top - et.bottom) > 30) found.push(`${tag}: dikeyde uzak`);
        }
    expect(found.slice(0, 20)).toEqual([]);
  });

  it('ayraç yazısı ayracın yakınında: yatayda ayracı kesiyor ya da en çok 30 px ötede, dikeyde en çok 70 px; çoğu durumda taşımanın ters yanında', () => {
    for (const width of WIDTHS) {
      let opposite = 0;
      for (const { profile, alpha } of STATES) {
        const { geometry, labels } = scene(width, profile, alpha);
        const b = geometry.bracket!;
        const gap = labels.find((p) => p.id === 'gap')!;
        const lo = Math.min(b.xLate, b.xEarly);
        const hi = Math.max(b.xLate, b.xEarly);
        const dx = Math.max(0, gap.box.left - hi, lo - gap.box.right);
        const dy = Math.min(Math.abs(gap.box.top - b.y), Math.abs(gap.box.bottom - b.y));
        expect(dx, `${width} ${profile} ${alpha}`).toBeLessThanOrEqual(30);
        expect(dy, `${width} ${profile} ${alpha}`).toBeLessThanOrEqual(70);
        // Taşıma yukarıyken ayracın altında; aşağıyken (sahne aynalanır) üstünde
        const up = (airfoilSim.solve({ profile, alpha }).lift as number) >= 0;
        if (up ? gap.box.top > b.y : gap.box.bottom < b.y) opposite++;
      }
      expect(opposite / STATES.length, `${width}`).toBeGreaterThan(0.75);
    }
  });

  it('tuvale yazılan değerler tablonun metnidir (63 durum)', () => {
    const plain = (t: string) => t.replace(/\u202f/g, ' ');
    for (const { profile, alpha } of STATES) {
      const { recording, q } = draw(332, profile, alpha);
      const rows = readoutRows(q, false);
      const value = (id: string) => plain(rows.find((r) => r.id === id)!.value);
      const texts = recording.texts.map((t) => plain(t.text));
      const tag = `${profile} ${alpha}`;
      // L′: büyüklük tablodakiyle aynı, yön oktan okunur
      const liftText = texts.find((t) => t.startsWith('L′ '))!;
      expect(liftText, tag).toBe(`L′ ${value('lift').replace(/ (yukarı|aşağı)$/, '')}`);
      // Eşit geçiş: yukarıysa yön sözcüğü yazılmaz, aşağıysa yazılır
      const et = texts.filter((t) => !t.startsWith('L′ ') && (t.startsWith('eşit') || /N\/m/.test(t))).join(' ');
      expect(et, tag).toBe(`eşit geçiş kuramı: ${value('equalTransit').replace(/ yukarı$/, '')}`);
      // Ayraç yazısı tablodaki varış metni (bir ya da iki satır)
      const gap = texts.filter((t) => !t.startsWith('L′ ') && !t.startsWith('eşit') && !/N\/m/.test(t)).join(' ');
      expect(gap, tag).toBe(value('gap'));
    }
    const at = (profile: ProfileId, alpha: number) => readoutRows(airfoilSim.solve({ profile, alpha }), false).map((r) => plain(r.value));
    expect(at('cambered', 4)).toEqual(['üstteki 11,5 ms önce', '516 N/m yukarı', '17 N/m yukarı', '0,96', '30 m/s, 1 m']);
    expect(at('cambered', 8).slice(0, 2)).toEqual(['üstteki 17,2 ms önce', '771 N/m yukarı']);
    expect(at('cambered', -4).slice(0, 2)).toEqual(['üstteki 0,4 ms önce', '0 N/m']);
    expect(at('inverted', 0).slice(0, 3)).toEqual(['alttaki 5,8 ms önce', '259 N/m aşağı', '17 N/m aşağı']);
    expect(at('symmetric', 0).slice(0, 3)).toEqual(['ikisi aynı anda', '0 N/m', '0 N/m']);
  });
});

describe('kanat sahnesi belirlenimlidir', () => {
  prepareFlows();
  prepareScenes(MEASURES.map(([, measure]) => measure));

  // Öbür testler sahneyi ortak önbellekten okur: çağrı geçmişine bağlı bir hatayı yalnızca buradaki yeniden hesap görür.
  for (const width of WIDTHS)
    for (const [font, measure] of MEASURES) {
      it(`yeniden hesaplanan sahne ilk hesapla aynı: ${width} px, ${font} ölçü, 63 durum × kilitli/açık`, () => {
        const failures: string[] = [];
        for (const { profile, alpha } of STATES)
          for (const locked of [false, true]) {
            const first = scene(width, profile, alpha, locked, measure);
            const changed = changedFields(first, computeScene(width, profile, alpha, locked, measure));
            if (changed.length > 0) failures.push(`${profile} ${alpha}°${locked ? ' kilitli' : ''}: ${changed.join(', ')} değişti`);
          }
        expect(failures.slice(0, 20)).toEqual([]);
      });
    }

  it('aynı sahne art arda 12 kez hesaplanınca da değişmez', () => {
    const failures: string[] = [];
    for (const width of WIDTHS)
      for (const [profile, alpha] of [['cambered', 4], ['symmetric', 0], ['inverted', -7]] as const) {
        const first = scene(width, profile, alpha);
        for (let call = 1; call <= 12; call++) {
          const changed = changedFields(first, computeScene(width, profile, alpha, false, dejavuMeasure));
          if (changed.length > 0) failures.push(`${width} ${profile} ${alpha}°, ${call}. yineleme: ${changed.join(', ')} değişti`);
        }
      }
    expect(failures.slice(0, 20)).toEqual([]);
  });
});

describe('kanat görünümünün metinleri', () => {
  it('tablo: kilitliyken varış ve eşit geçiş "—"; taşıma, c_l ve tünel her zaman', () => {
    const q = airfoilSim.solve({ profile: 'cambered', alpha: 8 });
    expect(readoutRows(q, true).map((r) => [r.id, r.value.replace(/\u202f/g, ' ')])).toEqual([
      ['gap', HIDDEN],
      ['lift', '771 N/m yukarı'],
      ['equalTransit', HIDDEN],
      ['cl', '1,43'],
      ['tunnel', '30 m/s, 1 m'],
    ]);
    expect(directed(-258.81).replace(/\u202f/g, ' ')).toBe('259 N/m aşağı');
    expect(directed(0.3).replace(/\u202f/g, ' ')).toBe('0 N/m');
  });

  it('lejant metinleri', () => {
    expect(LEGEND.map((item) => [item.swatch, item.text])).toEqual([
      ['upper', 'Kanadın üstünden geçen duman'],
      ['lower', 'Kanadın altından geçen duman'],
      ['lift', 'Taşıma (model): ok boyu taşımayla orantılı'],
    ]);
  });

  it('ekran okuyucu: tuvalin adı kilitliyken sayı ve varış sırası söylemez', () => {
    for (const s of STATES) {
      const label = stageLabel(airfoilSim.solve(s), true);
      expect(label).toMatch(/Okumalar tahminden sonra görünür\.$/);
      expect(label).not.toMatch(/\d|üstteki|alttaki|önce/);
      expect(summaryText(airfoilSim.solve(s), true)).not.toMatch(/üstteki|alttaki|önce|aynı anda/);
    }
    const open = stageLabel(airfoilSim.solve({ profile: 'inverted', alpha: -3 }), false).replace(/\u202f/g, ' ');
    expect(open).toContain('sırtüstü bir kanat kesiti, burun 3° aşağı');
    expect(open).toContain('firar kenarına alttaki 10,0 ms önce varır.');
    expect(open).toContain(' Ok taşımayı gösterir, aşağı.');
    // Renk adı söylenmez (ekran okuyucu kullanıcısı rengi görmez).
    for (const s of STATES) expect(stageLabel(airfoilSim.solve(s), false)).not.toMatch(/pembe|turuncu|mavi|beyaz/iu);
  });

  it('özet her kontrolü söyler: açı ve kanat değişince özet değişir, sayılar tablonunkiyle aynı', () => {
    const say = (profile: ProfileId, alpha: number, locked = false) => summaryText(airfoilSim.solve({ profile, alpha }), locked).replace(/\u202f/g, ' ');
    expect(say('cambered', 4)).toBe('Kamburlu kanat, burun 4° yukarı: taşıma 516 N/m yukarı; firar kenarına üstteki 11,5 ms önce varır.');
    expect(say('cambered', 4, true)).toBe('Kamburlu kanat, burun 4° yukarı: taşıma 516 N/m yukarı.');
    expect(say('symmetric', 4)).toBe('Simetrik kanat, burun 4° yukarı: taşıma 258 N/m yukarı; firar kenarına üstteki 5,4 ms önce varır.');
    expect(say('inverted', -8)).toBe('Sırtüstü kanat, burun 8° aşağı: taşıma 771 N/m aşağı; firar kenarına alttaki 17,2 ms önce varır.');
    // Her kontrol tek başına oynatılınca özet değişir.
    const all = new Set(STATES.map(({ profile, alpha }) => say(profile, alpha)));
    expect(all.size).toBe(63);
    for (const alpha of ALPHAS) expect(new Set(PROFILE_IDS.map((p) => say(p, alpha))).size).toBe(3);
    for (const p of PROFILE_IDS) expect(new Set(ALPHAS.map((a) => say(p, a))).size).toBe(21);
    expect(say('symmetric', 0)).toBe('Simetrik kanat, veter akışa paralel: taşıma 0 N/m; firar kenarına ikisi aynı anda varır.');
  });
});

describe('duman döngüsü', () => {
  const run = (s: LoopState, seconds: number, hero = 2.5, start = 1) => {
    let state = s;
    const frames: LoopState[] = [];
    for (let t = 0; t < seconds; t += 1 / 60) frames.push((state = tickLoop(state, 1 / 60, hero, start)));
    return frames;
  };

  it('açılışta ve parametre değişince kahraman karesi en az 2,5 s kalır, sonra solar ve darbe yeniden yürür', () => {
    const frames = run(heroLoop(), 10);
    const firstNonHero = frames.findIndex((f) => loopFrame(f).age !== null);
    expect(firstNonHero / 60).toBeGreaterThanOrEqual(HOLD + FADE - 0.02);
    expect(frames.slice(0, Math.floor(HOLD * 60) - 1).every((f) => f.phase === 'hold' && loopFrame(f).opacity === 1)).toBe(true);
    // Yürüyüş, kahraman karesine varınca beklemeye döner
    expect(frames.some((f) => f.phase === 'travel')).toBe(true);
    const back = frames.findIndex((f, i) => i > firstNonHero && f.phase === 'hold');
    expect(back).toBeGreaterThan(firstNonHero);
  });

  it('kahraman karesinde beklerken parametre değişirse sayaç sıfırlanır: değişiklikten 1 s ve 2,4 s sonra hâlâ kahraman karesi', () => {
    // 2 s bekledikten sonra (solmaya 0,5 s kala) açı değişir: görünüm durumu `heroLoop()` ile değiştirir.
    const before = run(heroLoop(), 2).at(-1)!;
    expect(before.phase).toBe('hold');
    const after = run(heroLoop(), 2.4);
    for (const f of after) expect(loopFrame(f)).toEqual({ age: null, opacity: 1 });
  });

  it('yürüyüş darbenin pencereye girdiği yaştan başlar (telefonda burnun hemen önü)', () => {
    expect(travelStartAge(layoutAt(332))).toBeCloseTo(1.08, 9);
    expect(travelStartAge(layoutAt(842))).toBeCloseTo(0.4, 9);
    const fade: LoopState = { phase: 'fade', t: FADE - 0.001 };
    expect(tickLoop(fade, 1 / 60, 2.5, 1.08)).toEqual({ phase: 'travel', t: 1.08 });
  });
});
