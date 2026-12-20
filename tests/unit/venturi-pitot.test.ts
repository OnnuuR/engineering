import { afterEach, describe, expect, it, vi } from 'vitest';
import { CASING, overlaps, type Box } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { computeLayout } from '@/components/sims/venturi/geometry';
import {
  ARROW_HALF,
  PITOT_SPEED_SCALE,
  altitudeName,
  arrowLane,
  dpToX,
  markX,
  needleX,
  paTicks,
  pitotFull,
  pitotGeometry,
  pitotLabel,
  pitotNote,
  pitotRows,
  pitotSummary,
  pitotTexts,
  pointerBoxes,
  probeBoxes,
  speedTicks,
  streamLayout,
  type PitotScene,
} from '@/components/sims/venturi/pitot';
import { ParticleField, arrowBox, drawScene, velocityArrows, type Theme } from '@/components/sims/venturi/renderer';
import { chartScale } from '@/components/sims/venturi/scale';
import { STAGES } from '@/components/sims/views';
import { isa } from '@/lib/physics/atmosphere';
import { solveVenturi } from '@/lib/physics/venturi';
import { getSim } from '@/lib/sim/registry';
import { PITOT_CAL_DENSITY as CAL_DENSITY, parsePitotParams, toPitotInput, type AltitudeId } from '@/lib/sim/venturi.sim';
import { RecordedPath, recordingCanvas, type Recording } from './support/recording-canvas';

/**
 * Pitot sondası ve şerit gösterge (`pitot.ts`): sabit ölçek, kare yasasıyla yerleşen hız yazıları,
 * ibre ve pembe işaretin yeri, yazıların çakışmaması, metinler ve kilitli kapıda gizlenen öğeler.
 */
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

const pitot = getSim('venturi', { pitot: true });
const ALTITUDES: AltitudeId[] = ['isa0', 'isa3', 'isa6'];
const SPEEDS = Array.from({ length: 71 }, (_, i) => 10 + i);
const GRID = ALTITUDES.flatMap((altitude) => SPEEDS.map((v1) => ({ altitude, v1 })));

const SOLVED = new Map(
  GRID.map(({ altitude, v1 }) => {
    const input = toPitotInput(parsePitotParams(pitot.normalize({ fluid: altitude, v1 })));
    return [`${altitude}/${v1}`, { input, result: solveVenturi(input) }] as const;
  }),
);
const solve = (altitude: AltitudeId, v1: number) => SOLVED.get(`${altitude}/${v1}`)!;

/**
 * Sayfa genişlik sınıfları (320, 390, 584, 1024, 768 ve 1280 px) için ölçülen tuval genişlikleri ve CSS'in
 * verdiği yükseklik. 1024 px'te sahne geniş düzenin dar sütunundadır: tuval 584 px geniş, 303 px alçaktır.
 */
const CANVAS_WIDTHS = [262, 332, 518, 584, 700, 842];
const layoutOf = (width: number) => computeLayout(width, stageBoxHeight(STAGES.venturi as never, width));

/** 11 px yarı kalın yazıda karakter başına genişlik: Inter ve DejaVu Sans'ın ölçülen üst uçları. */
const INTER = 6.0;
const DEJAVU = 7.2;
const measureWith = (charWidth: number) => (text: string, size: number) => [...text].length * charWidth * (size / 11);

function draw(width: number, altitude: AltitudeId, v1: number, locked: boolean, still = true): Recording {
  const { ctx, recording } = recordingCanvas(DEJAVU);
  const { input, result } = solve(altitude, v1);
  vi.stubGlobal('Path2D', RecordedPath);
  drawScene(ctx, {
    layout: layoutOf(width),
    input,
    result,
    theme: THEME,
    highlight: null,
    particles: new ParticleField(40),
    still,
    timeSeconds: 0,
    scale: chartScale(result.total1, 1),
    zoom: 1,
    pitot: { altitude, locked },
  });
  vi.unstubAllGlobals();
  return recording;
}

afterEach(() => vi.unstubAllGlobals());

describe('Pitot göstergesi: ölçek, bölmeler, ibre ve işaret', () => {
  it('tam ölçek sabittir: ½ρ₀v_max² = 3920 Pa → 4000 Pa; tanımın hız aralığından hesaplanır', () => {
    expect(CAL_DENSITY).toBe(isa(0).density);
    expect(0.5 * CAL_DENSITY * pitot.range('v1', {}).max ** 2).toBeCloseTo(3920, 0);
    expect(pitotFull()).toBe(4000);
    // Geometri durumdan bağımsızdır: kaydırıcı ya da irtifa oynarken ölçek ve bölmeler kımıldamaz.
    for (const width of CANVAS_WIDTHS) {
      const g = pitotGeometry(layoutOf(width));
      expect(dpToX(g, 0)).toBe(g.x0);
      expect(dpToX(g, 4000)).toBe(g.x1);
      expect(dpToX(g, 9000)).toBe(g.x1);
      expect(dpToX(g, -10)).toBe(g.x0);
      // Doğrusal Pa: her 500 Pa'lık aralık aynı genişlikte
      const pa = paTicks(g);
      expect(pa.map((t) => t.pa)).toEqual([0, 500, 1000, 1500, 2000, 2500, 3000, 3500, 4000]);
      for (let i = 1; i < pa.length; i++) expect(pa[i]!.x - pa[i - 1]!.x).toBeCloseTo((g.x1 - g.x0) / 8, 9);
    }
  });

  it('hız bölmeleri deniz seviyesi havası için kare yasasıyla yerleşir: x ∝ v²', () => {
    for (const width of CANVAS_WIDTHS) {
      const g = pitotGeometry(layoutOf(width));
      const ticks = speedTicks(g);
      expect(ticks.map((t) => t.v)).toEqual([0, 10, 20, 30, 40, 50, 60, 70, 80]);
      const span = g.x1 - g.x0;
      for (const tick of ticks) expect(tick.x - g.x0).toBeCloseTo((span * 0.5 * CAL_DENSITY * tick.v ** 2) / 4000, 9);
      // 40'ın yeri 20'ninkinin dört katı; aralıklar sağa doğru büyür.
      expect(ticks[4]!.x - g.x0).toBeCloseTo(4 * (ticks[2]!.x - g.x0), 9);
      for (let i = 2; i < ticks.length; i++) expect(ticks[i]!.x - ticks[i - 1]!.x).toBeGreaterThan(ticks[i - 1]!.x - ticks[i - 2]!.x);
    }
  });

  it('ibre okunan farkta, pembe işaret gerçek hızın aynı yazılardaki yerinde; ibrenin yazısı gösterge hızıdır', () => {
    for (const width of CANVAS_WIDTHS) {
      const g = pitotGeometry(layoutOf(width));
      for (const { altitude, v1 } of GRID) {
        const { result } = solve(altitude, v1);
        const q = pitot.solve({ fluid: altitude, v1 });
        const xn = needleX(g, result);
        const xm = markX(g, result);
        const label = `${width} px, ${altitude}, ${v1} m/s`;
        expect(xn, label).toBeCloseTo(dpToX(g, result.dyn1), 12);
        // İbrenin yeri, deniz seviyesi yazılarında gösterge hızının yeriyle aynı
        expect(xn, label).toBeCloseTo(dpToX(g, 0.5 * CAL_DENSITY * (q.vIndicated as number) ** 2), 9);
        expect(xm, label).toBeCloseTo(dpToX(g, 0.5 * CAL_DENSITY * v1 * v1), 12);
        // Yüksekte işaret ibrenin sağında, ikisi de bandın içinde
        expect(xm, label).toBeGreaterThanOrEqual(xn - 1e-9);
        expect(xn, label).toBeGreaterThan(g.x0);
        expect(xm, label).toBeLessThan(g.x1);
      }
    }
  });

  it('deniz seviyesinde ibre ile işaret çakışır; 6 km açılış durumunda tuvalin genişliğine göre ayrılır', () => {
    for (const width of CANVAS_WIDTHS) {
      const g = pitotGeometry(layoutOf(width));
      for (const v1 of SPEEDS) {
        const { result } = solve('isa0', v1);
        expect(Math.abs(markX(g, result) - needleX(g, result)), `${width} px, ${v1} m/s`).toBeLessThan(1e-9);
      }
      // 6 km, 50 m/s: (1531,3 − 824,6) Pa → bant genişliğinin %17,7'si
      const { result } = solve('isa6', 50);
      expect(markX(g, result) - needleX(g, result)).toBeCloseTo(((1531.25 - 824.63) / 4000) * (g.x1 - g.x0), 0);
    }
    // 320 px'lik sayfada (262 px tuval) açılış ayrımı 35 CSS px'ten az değil
    const g = pitotGeometry(layoutOf(262));
    const { result } = solve('isa6', 50);
    expect(markX(g, result) - needleX(g, result)).toBeGreaterThan(35);
  });

  it('akım göstergenin hemen altından başlar; sonda göstergeden akımın eksenine iner', () => {
    for (const width of CANVAS_WIDTHS) {
      const layout = layoutOf(width);
      const g = pitotGeometry(layout);
      expect(g.streamTop - g.boxBottom, `${width} px`).toBeLessThanOrEqual(12);
      expect(g.streamTop - g.boxBottom, `${width} px`).toBeGreaterThan(0);
      expect(g.streamBottom).toBeLessThanOrEqual(layout.height);
      const stream = streamLayout(layout);
      expect(stream.centerY).toBe(g.axisY);
      expect(stream.centerY + stream.maxRadius * 1.35).toBeCloseTo(g.streamBottom, 9);
      // Oklar sondanın kolunun ve durma deliğinin yazısının üstünde, akımın içinde (kılıflarıyla)
      const lane = arrowLane(stream, g);
      expect(lane).toBeLessThan(g.axisY - g.thick);
      expect(lane + ARROW_HALF, `${width} px`).toBeLessThan(g.noseLabelY - g.small);
      expect(lane - ARROW_HALF, `${width} px`).toBeGreaterThan(g.streamTop);
      // Sonda: uç akışa bakar (solda), statik delikler uçla dirsek arasında
      expect(g.noseX).toBeLessThan(g.holesX);
      expect(g.holesX).toBeLessThan(g.stemX);
    }
    expect(PITOT_SPEED_SCALE).toBe(1 / 120);
  });
});

describe('Pitot göstergesi: yazılar', () => {
  const runs = [
    ['Inter', INTER],
    ['DejaVu', DEJAVU],
  ] as const;

  // Hatalar tek tek `expect` yerine toplanır: 6 genişlik × 213 durum × 2 kilit hâlinde yüz binlerce karşılaştırma
  // vardır, her biri için `expect` çağırmak testi zaman sınırına dayıyordu.
  it.each(runs)('%s: hiçbir yazı başka bir yazıya, ibreye, işarete, sondaya ya da hız okuna değmez; hepsi tuvalin içinde', (_name, charWidth) => {
    const measure = measureWith(charWidth);
    const failures: string[] = [];
    for (const width of CANVAS_WIDTHS) {
      const layout = layoutOf(width);
      const g = pitotGeometry(layout);
      const stream = streamLayout(layout, g);
      const lane = arrowLane(stream, g);
      for (const { altitude, v1 } of GRID) {
        const { input, result } = solve(altitude, v1);
        // Hareket azaltılmış karenin okları (kilitli kapıda da çizilir)
        const arrows = velocityArrows(stream, input, result, () => lane).map(arrowBox);
        for (const locked of [false, true]) {
          const texts = pitotTexts(layout, { altitude, locked }, result, measure);
          const label = `${width} px, ${altitude}, ${v1} m/s${locked ? ', kilitli' : ''}`;
          const { needle, mark } = pointerBoxes(g, result);
          const shapes: Box[] = [...(locked ? [] : [needle, mark]), ...probeBoxes(g), ...arrows];
          for (const [i, a] of texts.entries()) {
            if (!(a.box.left >= 0 && a.box.right <= layout.width && a.box.top >= 0 && a.box.bottom <= layout.height)) {
              failures.push(`${label}: "${a.text}" tuvalin dışında`);
            }
            for (const b of texts.slice(i + 1)) if (overlaps(a.box, b.box, 1)) failures.push(`${label}: "${a.text}" ile "${b.text}"`);
            for (const shape of shapes) if (overlaps(a.box, shape, 0.5)) failures.push(`${label}: "${a.text}" bir şekle değiyor`);
          }
        }
      }
    }
    expect(failures).toEqual([]);
  });

  it('yazılar durumdan bağımsız yerdedir; uçların yazıları (80 m/s, 0 ve 4000 Pa) her genişlikte vardır', () => {
    for (const charWidth of [INTER, DEJAVU]) {
      const measure = measureWith(charWidth);
      for (const width of CANVAS_WIDTHS) {
        const layout = layoutOf(width);
        const fixed = (altitude: AltitudeId, v1: number) =>
          pitotTexts(layout, { altitude, locked: false }, solve(altitude, v1).result, measure)
            .filter((t) => t.role !== 'value')
            .map((t) => [t.role, t.role === 'caption' ? '' : t.text, t.x, t.y]);
        const first = fixed('isa6', 50);
        for (const { altitude, v1 } of GRID) expect(fixed(altitude, v1)).toEqual(first);
        const texts = pitotTexts(layout, { altitude: 'isa6', locked: false }, solve('isa6', 50).result, measure);
        const speeds = texts.filter((t) => t.role === 'speed').map((t) => t.text);
        const pas = texts.filter((t) => t.role === 'pa').map((t) => t.text);
        expect(speeds, `${width} px`).toEqual(expect.arrayContaining(['80', '60', '40', '20']));
        expect(pas, `${width} px`).toEqual(expect.arrayContaining(['0', '2000', '4000']));
        // Geniş tuvalde bütün yazılar: 50 m/s yazısı da (açılışta pembe işaret onun altında)
        if (width === 842) {
          expect(speeds.toSorted((a, b) => Number(a) - Number(b))).toEqual(['10', '20', '30', '40', '50', '60', '70', '80']);
          expect(pas).toHaveLength(5);
        }
      }
    }
  });

  it('okumalar sütunlarına sığar (Inter); geniş tuvalde okumanın adı irtifayı söyler', () => {
    const measure = measureWith(INTER);
    for (const width of CANVAS_WIDTHS) {
      const layout = layoutOf(width);
      for (const { altitude, v1 } of GRID) {
        for (const text of pitotTexts(layout, { altitude, locked: false }, solve(altitude, v1).result, measure)) {
          if (text.maxWidth === undefined) continue;
          expect(measure(text.text, text.size), `${width} px: "${text.text}"`).toBeLessThanOrEqual(text.maxWidth);
        }
      }
    }
    const values = (altitude: AltitudeId, v1: number) =>
      pitotTexts(layoutOf(842), { altitude, locked: false }, solve(altitude, v1).result, measure)
        .filter((t) => t.role === 'value' || t.role === 'caption')
        .map((t) => t.text.replace(/\u202f/g, ' '));
    expect(values('isa6', 50)).toEqual([
      'okunan fark Δp = p₀ − p',
      '825 Pa',
      'gösterge hızı (ibre)',
      '36,7 m/s',
      'gerçek hava hızı (6 km)',
      '50,0 m/s',
    ]);
    expect(values('isa0', 50)).toEqual(expect.arrayContaining(['1531 Pa', '50,0 m/s', 'gerçek hava hızı (0 km)']));
    // Dar tuvalde üçüncü okumanın kısa adı irtifayı ayraçta verir ("gerçek 3 km" irtifa gerçekmiş gibi okunur);
    // en dar tuvalde o da sığmazsa "gerçek hız". Sondanın yazıları metindeki terimlerle.
    const captions = (width: number, altitude: AltitudeId, locked = false) =>
      pitotTexts(layoutOf(width), { altitude, locked }, solve(altitude, 50).result, measure).map((t) => t.text);
    expect(captions(332, 'isa3')).toEqual(expect.arrayContaining(['fark Δp', 'gösterge', 'gerçek (3 km)', 'durma: p₀', 'statik: p']));
    expect(captions(518, 'isa0', true)).toEqual(expect.arrayContaining(['gerçek (0 km)']));
    expect(captions(262, 'isa6')).toEqual(expect.arrayContaining(['fark Δp', 'gösterge', 'gerçek hız', 'durma: p₀', 'statik: p']));
    for (const charWidth of [INTER, DEJAVU]) {
      for (const width of CANVAS_WIDTHS) {
        for (const altitude of ALTITUDES) {
          for (const locked of [false, true]) {
            const third = pitotTexts(layoutOf(width), { altitude, locked }, solve(altitude, 50).result, measureWith(charWidth))
              .filter((t) => t.role === 'caption')
              .at(-1)!;
            expect(third.text, `${width} px`).toMatch(/^gerçek (hava hızı \(\d km\)|\(\d km\)|hız)$/u);
            // Inter'de sığar; daha geniş DejaVu'da en dar tuvalde tuval onu ayrılan yere sıkıştırır.
            if (charWidth === INTER) expect(measure(third.text, third.size), `${width} px: "${third.text}"`).toBeLessThanOrEqual(third.maxWidth!);
          }
        }
      }
    }
    expect(values('isa6', 50).join(' ')).not.toMatch(/yan delik|uç:/u);
  });

  it('ölçeğin uzun açıklaması sığmazsa kısası yazılır, hiçbir genişlikte sıkıştırılmaz (Inter)', () => {
    const measure = measureWith(INTER);
    const notes = CANVAS_WIDTHS.map((width) => {
      const layout = layoutOf(width);
      const note = pitotTexts(layout, { altitude: 'isa6', locked: false }, solve('isa6', 50).result, measure).find((t) => t.role === 'note')!;
      expect(measure(note.text, note.size), `${width} px: "${note.text}"`).toBeLessThanOrEqual(note.maxWidth!);
      return note.text;
    });
    // 1024 px'lik sayfanın 584 px'lik tuvalinde uzun açıklama sığmaz; 1280 px'te sığar.
    // (Daha geniş DejaVu'da kısa açıklama 320 px'lik sayfada sıkıştırılabilir; tuval onu ayrılan yere sığdırır.)
    expect(notes[CANVAS_WIDTHS.indexOf(584)]).toBe('üst: m/s, deniz seviyesi için; alt: Pa');
    expect(notes[CANVAS_WIDTHS.indexOf(842)]).toBe('üst yazılar: hız, m/s, deniz seviyesi havası için basılmış; alt yazılar: okunan fark, Pa');
  });

  it('kilitliyken sayısal okumalar yazılmaz, başlıkları ve ölçeğin yazıları kalır', () => {
    for (const width of CANVAS_WIDTHS) {
      const layout = layoutOf(width);
      const open = pitotTexts(layout, { altitude: 'isa6', locked: false }, solve('isa6', 50).result, measureWith(DEJAVU));
      const locked = pitotTexts(layout, { altitude: 'isa6', locked: true }, solve('isa6', 50).result, measureWith(DEJAVU));
      expect(open.filter((t) => t.role === 'value')).toHaveLength(3);
      expect(locked.filter((t) => t.role === 'value')).toEqual([]);
      expect(locked).toEqual(open.filter((t) => t.role !== 'value'));
    }
  });

  it('ekran okuyucu metni, tablo notu, özet ve tablo modelin değerlerini yazar', () => {
    const plain = (text: string) => text.replace(/\u202f/g, ' ');
    const { input, result } = solve('isa6', 50);
    const open: PitotScene = { altitude: 'isa6', locked: false };
    expect(altitudeName('isa0')).toBe('deniz seviyesi');
    expect(altitudeName('isa6')).toBe('6 km');
    const label = plain(pitotLabel(open, input, result));
    // Sondanın delikleri lejanttaki ve metindeki terimlerle: durma deliği (p₀), statik delikler (p)
    expect(label).toContain('ucundaki durma deliği akışa bakar ve durma basıncını (p₀), yanındaki statik delikler statik basıncı (p) alır.');
    expect(label).toContain('Okunan fark 825 Pa, ibre 36,7 m/s gösteriyor.');
    expect(label).toContain('Gerçek hava hızı 50,0 m/s (6 km, ρ = 0,660 kg/m³)');
    expect(label).toContain('Pembe işaret ibrenin sağında: gösterge gerçek hızdan az yazıyor.');
    const sea = solve('isa0', 50);
    expect(plain(pitotLabel({ altitude: 'isa0', locked: false }, sea.input, sea.result))).toContain('Deniz seviyesinde ibre ile pembe işaret aynı yerde.');
    // Kilitliyken metin okumayı ve ibre ile işaretin yerini (kapının cevabı) yazmaz.
    const locked = plain(pitotLabel({ altitude: 'isa6', locked: true }, input, result));
    expect(locked).toMatch(/Okumalar tahminden sonra görünür\.$/u);
    expect(locked).not.toMatch(/\d|ibrenin|az yazıyor|36,7/u);
    expect(label.startsWith(locked.replace('Okumalar tahminden sonra görünür.', ''))).toBe(true);
    expect(plain(pitotNote(open, input))).toBe(
      'Gösterge yalnızca farkı okur ve onu deniz seviyesindeki standart havanın yoğunluğuyla (ρ₀ = 1,225 kg/m³) hıza çevirir: V_g = √(2Δp/ρ₀). Seçilen irtifada (6 km) ρ = 0,660 kg/m³.',
    );
    expect(plain(pitotSummary(open, result))).toBe('Gösterge Δp = 825 Pa okuyor: gösterge hızı 36,7 m/s, gerçek hava hızı 50,0 m/s (6 km).');
    const rows = (scene: PitotScene) => pitotRows(scene, input, result).map((row) => `${row.label}: ${plain(row.value)}`);
    expect(rows(open)).toEqual([
      'İrtifa: 6 km',
      'Yoğunluk: 0,660 kg/m³',
      'Okunan fark: 825 Pa',
      'Gösterge hızı: 36,7 m/s',
      'Gerçek hava hızı: 50,0 m/s',
      'Açıklık: 13,3 m/s',
    ]);
    // Kilitliyken göstergeden türeyen okumalar yazılmaz; kapının verdiği koşullar (irtifa, gerçek hız) kalır.
    expect(rows({ altitude: 'isa6', locked: true })).toEqual([
      'İrtifa: 6 km',
      'Yoğunluk: 0,660 kg/m³',
      'Okunan fark: —',
      'Gösterge hızı: —',
      'Gerçek hava hızı: 50,0 m/s',
      'Açıklık: —',
    ]);
    // Her durumda tablo modelin büyüklükleriyle aynı yuvarlamayı yazar.
    for (const { altitude, v1 } of GRID) {
      const s = solve(altitude, v1);
      const q = pitot.solve({ fluid: altitude, v1 });
      const values = pitotRows({ altitude, locked: false }, s.input, s.result).map((row) => plain(row.value));
      expect(values[3]).toBe(`${(q.vIndicated as number).toFixed(1).replace('.', ',')} m/s`);
    }
  });
});

describe('Pitot sahnesinin çizimi', () => {
  const pinkShapes = (recording: Recording) => recording.shapes.filter((s) => s.color === THEME.mark);
  const pinkTexts = (recording: Recording) => recording.texts.filter((t) => t.color === THEME.mark);

  /** Kırpılmamış köşelerin kutusu (akım bandına kırpılan şekillerin kutusu kaydedicide boştur). */
  const extent = (points: Array<[number, number]>) => ({
    left: Math.min(...points.map(([x]) => x)),
    right: Math.max(...points.map(([x]) => x)),
    top: Math.min(...points.map(([, y]) => y)),
    bottom: Math.max(...points.map(([, y]) => y)),
  });

  /** Göstergenin şeridindeki (bant, ibre, işaret) kalın ya da renkli şekiller: ince bölme çizgileri dışında. */
  const pointerShapes = (recording: Recording, width: number) => {
    const g = pitotGeometry(layoutOf(width));
    return recording.shapes.filter(
      (s) =>
        extent(s.points).top >= g.boxTop &&
        extent(s.points).bottom <= g.boxBottom &&
        (s.color === THEME.dynamic || s.color === THEME.mark || (s.color === THEME.text && (s.kind === 'fill' || s.lineWidth >= 3)) || s.lineWidth >= 6),
    );
  };

  it('kapı kilitliyken pembe işaret, sayısal okumalar, turuncu dolgu ve ibre çizilmez; açılınca çizilir', () => {
    for (const width of CANVAS_WIDTHS) {
      for (const still of [true, false]) {
        const open = draw(width, 'isa6', 50, false, still);
        const locked = draw(width, 'isa6', 50, true, still);
        // Bandın bittiği yer ve ibre kapının cevabıdır: kilitliyken şeritte yalnızca boş bant ve bölmeler
        expect(pointerShapes(locked, width), `${width} px kilitli`).toEqual([]);
        expect(pointerShapes(open, width).filter((s) => s.kind === 'fillRect' && s.color === THEME.dynamic)).toHaveLength(1);
        expect(pointerShapes(open, width).filter((s) => s.lineWidth >= 6)).toHaveLength(1);
        expect(pinkShapes(open).length, `${width} px`).toBeGreaterThan(0);
        expect(pinkTexts(open).map((t) => t.text.replace(/\u202f/g, ' '))).toEqual(['50,0 m/s']);
        expect(pinkShapes(locked), `${width} px kilitli`).toEqual([]);
        expect(pinkTexts(locked), `${width} px kilitli`).toEqual([]);
        // Hiçbir sayısal okuma yok: ne 825 Pa, ne 36,7, ne 50,0
        const lockedText = locked.texts.map((t) => t.text.replace(/\u202f/g, ' ')).join(' | ');
        for (const value of ['825 Pa', '36,7 m/s', '50,0 m/s']) {
          expect(lockedText).not.toContain(value);
          expect(open.texts.map((t) => t.text.replace(/\u202f/g, ' ')).join(' | ')).toContain(value);
        }
      }
    }
  });

  it('boru, sütunlar ve kesit numaraları çizilmez; sonda, bant, ibre ve okumalar çizilir', () => {
    const recording = draw(842, 'isa6', 74, false);
    const texts = recording.texts.map((t) => t.text.replace(/\u202f/g, ' '));
    expect(texts).toEqual(expect.arrayContaining(['1806 Pa', '54,3 m/s', '74,0 m/s', 'durma deliği: p₀', 'statik delikler: p', '4000']));
    for (const missing of ['giriş', 'boğaz', 'çıkış', '1', '2', '3']) expect(texts).not.toContain(missing);
    // Turuncu dolgu sıfırdan ibreye kadar: Δp ile orantılı
    const g = pitotGeometry(layoutOf(842));
    const fill = recording.shapes.find((s) => s.kind === 'fillRect' && s.color === THEME.dynamic);
    expect(fill?.left).toBeCloseTo(g.x0, 9);
    expect(fill?.right).toBeCloseTo(dpToX(g, (pitot.solve({ fluid: 'isa6', v1: 74 }).dyn1 as number)), 9);
    // Pembe işaret 74 m/s yazısının yerinde (deniz seviyesi bölmelerine göre)
    const mark = pinkShapes(recording).find((s) => s.kind === 'stroke');
    expect(mark?.left).toBeCloseTo(dpToX(g, 0.5 * CAL_DENSITY * 74 * 74), 9);
  });

  it('hareket azaltılmış karede hız okları çakışma denetimindeki geometrideyle aynı yerde çizilir', () => {
    for (const width of CANVAS_WIDTHS) {
      const layout = layoutOf(width);
      const g = pitotGeometry(layout);
      const stream = streamLayout(layout, g);
      const lane = arrowLane(stream, g);
      const { input, result } = solve('isa6', 80);
      const arrows = velocityArrows(stream, input, result, () => lane);
      const shafts = draw(width, 'isa6', 80, false, true)
        .shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.dynamic)
        .map((s) => extent(s.points))
        .filter((box) => box.top === lane && box.bottom === lane);
      expect(shafts, `${width} px`).toHaveLength(1);
      expect(shafts[0]!.left).toBeCloseTo(Math.min(...arrows.map((a) => a.tail)), 9);
      expect(shafts[0]!.right).toBeCloseTo(Math.max(...arrows.map((a) => a.tip - a.head * 0.6)), 9);
    }
  });

  it('okların çizilen kılıfı arrowBox kutusunun ve şeridin dikey payının (ARROW_HALF) içindedir', () => {
    for (const width of CANVAS_WIDTHS) {
      const layout = layoutOf(width);
      const g = pitotGeometry(layout);
      const stream = streamLayout(layout, g);
      const lane = arrowLane(stream, g);
      for (const { altitude, v1 } of [
        { altitude: 'isa0', v1: 10 },
        { altitude: 'isa0', v1: 80 },
        { altitude: 'isa6', v1: 45 },
        { altitude: 'isa6', v1: 80 },
      ] as const) {
        const at = `${width} px, ${altitude}, ${v1} m/s`;
        const { input, result } = solve(altitude, v1);
        const boxes = velocityArrows(stream, input, result, () => lane).map(arrowBox);
        // Okların gövdesi ve ucu (kılıfı ve rengi): bütün köşeleri şeridin yakınında olan koyu ya da turuncu şekiller.
        // Çizginin mürekkebi köşelerden kalınlığının yarısı kadar taşar (yuvarlak uç ve birleşim).
        const ink = draw(width, altitude, v1, false, true)
          .shapes.filter((s) => (s.color === CASING || s.color === THEME.dynamic) && s.points.every(([, y]) => Math.abs(y - lane) <= 10))
          .map((s) => {
            const box = extent(s.points);
            const pad = s.kind === 'stroke' ? s.lineWidth / 2 : 0;
            return { left: box.left - pad, right: box.right + pad, top: box.top - pad, bottom: box.bottom + pad };
          });
        // Kılıflı gövde, kılıflı uç, turuncu gövde ve turuncu uç
        expect(ink, at).toHaveLength(4);
        const drawn = { top: Math.min(...ink.map((b) => b.top)), bottom: Math.max(...ink.map((b) => b.bottom)) };
        const left = Math.min(...ink.map((b) => b.left));
        const right = Math.max(...ink.map((b) => b.right));
        expect(drawn.top, at).toBeGreaterThanOrEqual(Math.min(...boxes.map((b) => b.top)) - 1e-9);
        expect(drawn.bottom, at).toBeLessThanOrEqual(Math.max(...boxes.map((b) => b.bottom)) + 1e-9);
        expect(left, at).toBeGreaterThanOrEqual(Math.min(...boxes.map((b) => b.left)) - 1e-9);
        expect(right, at).toBeLessThanOrEqual(Math.max(...boxes.map((b) => b.right)) + 1e-9);
        // Şeridi yerleştiren pay hem kutuyu hem çizimi kapsar
        for (const box of boxes) {
          expect(lane - box.top, at).toBeLessThanOrEqual(ARROW_HALF + 1e-9);
          expect(box.bottom - lane, at).toBeLessThanOrEqual(ARROW_HALF + 1e-9);
        }
        expect(Math.max(lane - drawn.top, drawn.bottom - lane), at).toBeLessThanOrEqual(ARROW_HALF + 1e-9);
      }
    }
  });
});
