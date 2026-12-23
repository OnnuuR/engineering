import { describe, expect, it } from 'vitest';
import type { Box, Theme } from '@/components/sims/shared/canvas';
import { stageBoxHeight } from '@/components/sims/stage';
import { computeLayout } from '@/components/sims/toollife/geometry';
import { WAITING, placeLabels } from '@/components/sims/toollife/labels';
import { drawScene } from '@/components/sims/toollife/renderer';
import { stage } from '@/components/sims/toollife/stage';
import { HIDDEN, readoutRows, sceneState, stageLabel, summaryText } from '@/components/sims/toollife/text';
import { toollifeSim, type ToollifeParams } from '@/lib/sim/toollife.sim';
import { recordingCanvas, type DrawnShape } from './support/recording-canvas';
import { dejavuMeasure, narrowMeasure, wideSpacingMeasure } from './support/text-measure';

/** 260, 330, 584 ve 840: 320, 390, 1024 ve 1280 px'lik ekranlarda sahnenin gerçek genişliği; 840 x 422: 1280x800 */
const SIZES: Array<[width: number, height?: number]> = [[260], [330], [519], [520], [584, stage.min], [840, 422], [840]];
const layoutAt = (width: number, height = Math.floor(stageBoxHeight(stage, width))) => computeLayout(width, height);
const at = (speed: number, change: number): ToollifeParams => ({ speed, change });
const [OPEN, END] = [at(250, 4), at(500, 4)];
const grid = Array.from({ length: 41 }, (_, i) => 100 + 10 * i).flatMap((speed) => Array.from({ length: 10 }, (_, i) => at(speed, i + 1)));
const solve = (p: ToollifeParams) => toollifeSim.solve({ ...p });
const sceneOf = (p: ToollifeParams, locked = false) => sceneState(p, solve(p), locked);
const plain = (text: string) => text.replace(/\s/g, ' ');

/** Fiziğin bağımsız karşılığı (C = 500 m/dk, n = 0,25, yol 120 m) */
const lifeOf = (speed: number) => (500 / speed) ** 4;
const cutOf = ({ speed, change }: ToollifeParams) => 60 / (1 + change / lifeOf(speed));
const partsOf = (p: ToollifeParams) => (cutOf(p) * p.speed) / 120;
const peakOf = (change: number) => 500 / (3 * change) ** 0.25;

const THEME = { text: '#ffffff', muted: '#aaaaaa', elevation: '#00ff00', bad: '#ff0000', dynamic: '#ff8800', mark: '#ff00ff' } as Theme;
const PALE = 'rgb(0 255 0 / 0.4)';
const GRID_LINE = 'rgb(170 170 170 / 0.2)';
const FREE_LINE = 'rgb(170 170 170 / 0.85)';

function draw(p: ToollifeParams, width = 330, locked = false, height?: number) {
  const { ctx, recording } = recordingCanvas();
  drawScene(ctx, layoutAt(width, height), sceneOf(p, locked), THEME);
  const { shapes } = recording;
  const rects = (color: string) => shapes.filter((s) => s.kind === 'fillRect' && s.color === color);
  const fills = (color: string, corners: number) => shapes.filter((s) => s.kind === 'fill' && s.color === color && s.points.length === corners);
  // Şerit ile toplam çubuğu yerlerinden değil çizimden ayrılır: üstte duranlar akış, altındakiler toplamdır.
  const top = Math.min(...rects(THEME.bad).map((s) => s.top));
  return {
    shapes, rects, fills,
    texts: recording.texts.map(({ text, color }) => [plain(text), color] as const),
    red: rects(THEME.bad).filter((s) => s.top === top),
    green: rects(PALE),
    wear: fills(THEME.elevation, 3),
    totals: [...rects(THEME.elevation), ...rects(THEME.bad).filter((s) => s.top > top)],
    squares: rects(THEME.dynamic),
    axes: shapes.find((s) => s.kind === 'stroke' && s.color === THEME.muted && s.points.length === 3),
    curve: shapes.find((s) => s.kind === 'stroke' && s.color === THEME.text),
    free: shapes.find((s) => s.kind === 'stroke' && s.color === FREE_LINE),
    dot: fills(THEME.dynamic, 2)[0],
    poles: shapes.filter((s) => s.kind === 'stroke' && s.color === THEME.mark),
    pennants: fills(THEME.mark, 3),
  };
}
const length = (s: Box) => s.right - s.left;
const sum = (shapes: readonly DrawnShape[]) => shapes.reduce((total, s) => total + length(s), 0);
/** Tuvaldeki noktanın çizilen eksenlere göre hızı ve parça sayısı */
const readAt = (axes: DrawnShape, [x, y]: readonly [number, number]) => ({
  speed: ((x - axes.left) / length(axes)) * 500,
  parts: ((axes.bottom - y) / (axes.bottom - axes.top)) * 150,
});
const middle = (s: Box): [number, number] => [(s.left + s.right) / 2, (s.top + s.bottom) / 2];

describe('takım ömrü görünümü: yerleşim', () => {
  it.each(SIZES)('yazılar birbirine, çizime ve kenara binmez; çubuktaki yazı kendi renginin içindedir: %i px, boy %s', (width, height) => {
    const l = layoutAt(width, height);
    const touches = (a: Box, b: Box) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    const found = new Map<string, string>();
    for (const p of grid)
      for (const locked of p.speed === OPEN.speed && p.change === OPEN.change ? [false, true] : [false]) {
        const { shapes, totals } = draw(p, width, locked, height);
        // Engeller çizimin kaydındandır. Soluk ızgara çizgisi sayının arkasından geçer; eğri ve kılavuzlar parça parça alınır.
        const obstacles = shapes.filter((s) => s.color !== GRID_LINE).flatMap((s): Box[] => {
          if (s.kind !== 'stroke') return [s];
          const half = s.lineWidth / 2;
          return s.points.slice(1).flatMap(([x1, y1], i) => {
            const [x0, y0] = s.points[i]!;
            const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 6) || 1;
            return Array.from({ length: n + 1 }, (_, k): Box => {
              const [x, y] = [x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n];
              return { left: x - half, right: x + half, top: y - half, bottom: y + half };
            });
          });
        });
        for (const [m, measure] of [dejavuMeasure, narrowMeasure, wideSpacingMeasure].entries()) {
          const labels = placeLabels(l, sceneOf(p, locked), measure);
          for (const [i, a] of labels.entries()) {
            const where = `${p.speed} m/dk, ${p.change} dk${locked ? ', kilitli' : ''}`;
            if (a.box.left < 0 || a.box.right > l.width || a.box.top < 0 || a.box.bottom > l.height) found.set(`${m} ${a.id} tuvalin dışında`, where);
            for (const b of labels.slice(i + 1)) if (touches(a.box, b.box)) found.set(`${m} ${a.id} × ${b.id}`, where);
            if (a.id === 'cut' || a.id === 'idle') {
              const own = totals[a.id === 'cut' ? 0 : 1]!;
              if (a.box.left < own.left || a.box.right > own.right || a.box.top < own.top || a.box.bottom > own.bottom) found.set(`${m} ${a.id} çubuğunun dışında`, where);
              // Bayrak işaretinin yeri adının ölçüsünden gelir; kayıt tek ölçüyle çizildiğinden 'best' ayrıca sınanır.
            } else if (a.id !== 'best') for (const o of obstacles) if (touches(a.box, o)) found.set(`${m} ${a.id} × çizim`, where);
          }
        }
      }
    expect([...found].slice(0, 12)).toEqual([]);
  }, 30_000);

  it('en iyi hızın önündeki küçük bayrak yazıya değmez ve onun solundadır; eğrideki bayrak yazının altında kalır', () => {
    for (const [width, height] of SIZES)
      for (const change of [1, 4, 10]) {
        const { ctx, recording } = recordingCanvas();
        const best = drawScene(ctx, layoutAt(width, height), sceneOf(at(270, change)), THEME).find(({ id }) => id === 'best')!;
        const flags = recording.shapes.filter((s) => s.kind === 'fill' && s.color === THEME.mark).sort((a, b) => a.top - b.top);
        expect(flags).toHaveLength(2);
        const [icon, peak] = flags as [DrawnShape, DrawnShape];
        expect(icon.right).toBeLessThan(best.box.left);
        expect(best.box.left - icon.right).toBeLessThan(10);
        expect(peak.top).toBeGreaterThan(best.box.bottom);
      }
  });

  it('ölçekler hiçbir durumla değişmez; şerit ile grafik kutuyu doldurur', () => {
    for (const [width, height] of SIZES) {
      const first = draw(OPEN, width, false, height);
      for (const p of [at(100, 1), at(500, 10), at(380, 1), at(210, 10)]) expect(draw(p, width, false, height).axes!.points).toEqual(first.axes!.points);
      const l = layoutAt(width, height);
      expect(sum([...first.red, ...first.green])).toBeGreaterThan(l.width * 0.93);
      expect(first.axes!.bottom - first.axes!.top).toBeGreaterThan(l.height * 0.45);
      expect(length(first.axes!)).toBeGreaterThan(l.width * 0.4);
    }
  });
});

describe('takım ömrü görünümü: bir saatin şeridi', () => {
  /** Çizilen bölümler soldan sağa: renk ve dakika olarak uçları */
  const blocksOf = (p: ToollifeParams, width?: number) => {
    const { red, green } = draw(p, width);
    const all = [...red.map((s) => ({ kind: 'kırmızı', s })), ...green.map((s) => ({ kind: 'yeşil', s }))].sort((a, b) => a.s.left - b.s.left);
    const [left, right] = [all[0]!.s.left, all.at(-1)!.s.right];
    const minute = (x: number) => ((x - left) / (right - left)) * 60;
    return all.map(({ kind, s }) => ({ kind, from: minute(s.left), to: minute(s.right) }));
  };

  it('250 m/dk: üç kez 16 dakika yeşil, 4 dakika kırmızı; 500 m/dk: on iki kez 1 ve 4 dakika', () => {
    const round = (p: ToollifeParams) => blocksOf(p).map(({ kind, from, to }) => [kind, Math.round(from * 1e6) / 1e6, Math.round(to * 1e6) / 1e6]);
    expect(round(OPEN)).toEqual([0, 20, 40].flatMap((start) => [['yeşil', start, start + 16], ['kırmızı', start + 16, start + 20]]));
    expect(round(END)).toEqual(Array.from({ length: 12 }, (_, i) => 5 * i).flatMap((start) => [['yeşil', start, start + 1], ['kırmızı', start + 1, start + 5]]));
  });

  it('her durumda yeşil ile kırmızı sırayla ve boşluksuz dizilir; toplamları alttaki çubuktur: solda yeşil, sağda kırmızı', () => {
    const wrong: string[] = [];
    for (const p of grid) {
      const where = `${p.speed} m/dk, ${p.change} dk`;
      const { red, green, totals } = draw(p);
      const blocks = blocksOf(p);
      blocks.slice(1).forEach((b, i) => {
        if (Math.abs(b.from - blocks[i]!.to) > 1e-3 || b.kind === blocks[i]!.kind) wrong.push(`${where}: sıra`);
      });
      const minutes = (shapes: readonly DrawnShape[]) => (sum(shapes) / sum([...red, ...green])) * 60;
      if (Math.abs(minutes(green) - cutOf(p)) > 1e-3) wrong.push(`${where}: yeşil ${minutes(green)}`);
      const [cut, idle] = totals as [DrawnShape, DrawnShape];
      if (cut.color !== THEME.elevation || idle.color !== THEME.bad || Math.abs(cut.right - idle.left) > 1e-9) wrong.push(`${where}: toplamın sırası`);
      if (Math.abs(length(cut) - sum(green)) > 0.02 || Math.abs(length(idle) - sum(red)) > 0.02) wrong.push(`${where}: toplam`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('aşınma üçgeni her yeşil bölümde soldan sağa yükselir; uç, üçgen şeridin tepesine varınca değişir', () => {
    const wrong: string[] = [];
    for (const p of grid) {
      const { wear, green, red } = draw(p);
      const where = `${p.speed} m/dk, ${p.change} dk`;
      if (wear.length !== green.length) wrong.push(`${where}: ${wear.length} üçgen`);
      green.forEach((block, i) => {
        const [start, tip, foot] = wear[i]!.points as [[number, number], [number, number], [number, number]];
        // Tabandan başlar, bölümün sonunda en yüksektir; dik kenarı sağdadır.
        const near = ([x, y]: readonly [number, number], left: number, top: number) => Math.abs(x - left) < 1e-6 && Math.abs(y - top) < 1e-6;
        if (!near(start, block.left, block.bottom) || !near(foot, block.right, block.bottom) || Math.abs(tip[0] - block.right) > 1e-6) wrong.push(`${where}: yön ${i}`);
        const minutes = (length(block) / sum([...red, ...green])) * 60;
        const worn = (block.bottom - tip[1]) / (block.bottom - block.top);
        if (Math.abs(worn - minutes / lifeOf(p.speed)) > 1e-3) wrong.push(`${where}: aşınma ${i} ${worn}`);
        // Ardından kırmızı geliyorsa sınıra varılmıştır.
        if (red.some((s) => Math.abs(s.left - block.right) < 1e-6) && Math.abs(worn - 1) > 1e-3) wrong.push(`${where}: sınırdan önce değişti`);
      });
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('gösteri: telefonda kırmızının toplamı 60 pikselden 250 piksele çıkar, yığın yarıya iner', () => {
    for (const [width, red, stack] of [[330, 185, 60], [260, 140, 48]] as const) {
      const [before, after] = [draw(OPEN, width), draw(END, width)];
      expect(sum(after.red) - sum(before.red)).toBeGreaterThan(red);
      expect(sum(after.red) / sum(before.red)).toBeCloseTo(4, 6);
      const height = (shapes: readonly DrawnShape[]) => Math.max(...shapes.map((s) => s.bottom)) - Math.min(...shapes.map((s) => s.top));
      expect(height(before.squares) - height(after.squares)).toBeGreaterThan(stack);
      expect([before.squares.length, after.squares.length]).toEqual([100, 50]);
    }
  });
});

describe('takım ömrü görünümü: parçalar ve eğri', () => {
  it('kareler alttan onar onar dizilir, toplamı saatte çıkan parçadır; en üst satır noktayla aynı yüksekliktedir', () => {
    const wrong: string[] = [];
    for (const width of [260, 330, 840])
      for (const p of grid) {
        const { squares, dot, axes } = draw(p, width);
        const where = `${width}: ${p.speed} m/dk, ${p.change} dk`;
        const side = squares[0]!.bottom - squares[0]!.top;
        if (Math.abs(sum(squares) / side - partsOf(p)) > 1e-4) wrong.push(`${where}: ${sum(squares) / side} kare`);
        const rows = Map.groupBy(squares, (s) => Math.round(s.top * 100) / 100);
        const tops = [...rows.keys()].sort((a, b) => b - a);
        if (tops.slice(0, -1).some((top) => rows.get(top)!.length !== 10)) wrong.push(`${where}: satır`);
        // Satır k, 10k ile 10(k + 1) parça arasındadır: yığın eksenin kendi ölçeğindedir.
        tops.forEach((top, k) => {
          const { parts } = readAt(axes!, [0, top + side / 2]);
          if (Math.abs(parts - (10 * k + 5)) > 1e-1) wrong.push(`${where}: satır ${k} ${parts}`);
        });
        const height = readAt(axes!, middle(dot!)).parts;
        if (height < 10 * (tops.length - 1) - 1e-3 || height > 10 * tops.length + 1e-3) wrong.push(`${where}: nokta yığının dışında`);
        if (Math.max(...squares.map((s) => s.right)) > axes!.left - 24) wrong.push(`${where}: yığın eksene değiyor`);
      }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('eğri, nokta ve bayrak: nokta kendi hızının parça sayısında, bayrak eğrinin tepesinde durur ve yukarı kalkar', () => {
    const wrong: string[] = [];
    for (const p of grid) {
      const { curve, dot, axes, poles, pennants } = draw(p);
      const where = `${p.speed} m/dk, ${p.change} dk`;
      const now = readAt(axes!, middle(dot!));
      if (Math.abs(now.speed - p.speed) > 1e-6 || Math.abs(now.parts - partsOf(p)) > 1e-6) wrong.push(`${where}: nokta ${JSON.stringify(now)}`);
      const points = curve!.points.map((point) => readAt(axes!, point));
      if (points.some(({ speed, parts }) => Math.abs(parts - partsOf(at(speed, p.change))) > 1e-6)) wrong.push(`${where}: eğri`);
      if (Math.abs(points[0]!.speed - 100) > 1e-6 || Math.abs(points.at(-1)!.speed - 500) > 1e-6) wrong.push(`${where}: eğrinin uçları`);
      const pole = poles.find((s) => s.bottom > axes!.top)!;
      const foot = readAt(axes!, [pole.left, pole.bottom]);
      if (Math.abs(foot.speed - peakOf(p.change)) > 1e-6 || foot.parts < Math.max(...points.map(({ parts }) => parts)) - 1e-6) wrong.push(`${where}: bayrağın dibi ${JSON.stringify(foot)}`);
      const pennant = pennants.find((s) => Math.abs(s.left - pole.left) < 1e-6)!;
      if (pennant.top !== pole.top || pennant.bottom > pole.bottom - 5 || pennant.right <= pole.right) wrong.push(`${where}: flama`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('kesik çizgi aşınmayan uçtur: parça hızla orantılı (hız / 2) ve eğri hep altındadır', () => {
    for (const change of [1, 4, 10]) {
      const { free, axes, curve } = draw(at(250, change));
      expect(free!.dash.length).toBeGreaterThan(0);
      expect(free!.points.map((point) => readAt(axes!, point))).toEqual([{ speed: expect.closeTo(0, 6), parts: expect.closeTo(0, 6) }, { speed: expect.closeTo(300, 6), parts: expect.closeTo(150, 6) }]);
      for (const point of curve!.points) {
        const { speed, parts } = readAt(axes!, point);
        expect(parts).toBeLessThan(speed / 2);
      }
    }
  });

  it('uç değiştirme süresi uzayınca bayrak sola ve aşağı kayar', () => {
    const feet = [1, 4, 8, 10].map((change) => {
      const { poles, axes } = draw(at(250, change));
      const pole = poles.find((s) => s.bottom > axes!.top)!;
      return readAt(axes!, [pole.left, pole.bottom]);
    });
    feet.slice(1).forEach((foot, i) => {
      expect(foot.speed).toBeLessThan(feet[i]!.speed);
      expect(foot.parts).toBeLessThan(feet[i]!.parts);
    });
  });
});

describe('takım ömrü görünümü: metin ve kilit', () => {
  it('tuvaldeki yazı, anlattığı şeyin rengindedir', () => {
    const { texts } = draw(OPEN);
    expect(texts).toEqual(
      expect.arrayContaining([['T = 16,0 dk', THEME.elevation], ['t_d = 4 dk', THEME.bad], ['100,0', THEME.dynamic], ['269 m/dk', THEME.mark], ['Çıkan parça', THEME.muted], ['v (m/dk)', THEME.muted]]),
    );
    expect(texts.map(([text]) => text)).toEqual(expect.arrayContaining(['48,0 dk', '12,0 dk', '0', '15', '30', '45', '60 dk']));
  });

  it('tablo, tuval, özet ve ekran okuyucu adı her durumda aynı değerleri yazar', () => {
    const rowsOf = (p: ToollifeParams) => readoutRows(solve(p), false).map(({ value }) => plain(value));
    expect(readoutRows(solve(OPEN), false).map(({ label, symbol }) => plain(`${label} ${symbol}`).trim())).toEqual([
      'Takım ömrü T', 'Saatte kesmeye giden süre', 'Saatte uç değiştirmeye giden süre', 'Saatte çıkan parça P', 'En çok parçayı veren hız', 'En çok parçayı veren ömür 3·t_d',
    ]);
    expect(rowsOf(OPEN)).toEqual(['16,0 dk', '48,0 dk', '12,0 dk', '100,0', '269 m/dk', '12 dk']);
    expect(rowsOf(END)).toEqual(['1,0 dk', '12,0 dk', '48,0 dk', '50,0', '269 m/dk', '12 dk']);
    expect(rowsOf(at(100, 4))).toEqual(['625,0 dk', '59,6 dk', '0,4 dk', '49,7', '269 m/dk', '12 dk']);
    const wrong: string[] = [];
    for (const p of grid) {
      const [life, cut, idle, parts, best] = rowsOf(p) as [string, string, string, string, string];
      const [speed, change] = [`${p.speed} m/dk`, `${p.change} dk`];
      const texts = draw(p, 840).texts.map(([text]) => text);
      for (const text of [`T = ${life}`, `t_d = ${change}`, parts, best]) if (!texts.includes(text)) wrong.push(`${speed}, ${change}: tuvalde ${text} yok`);
      const [summary, label] = [summaryText(p, solve(p), false), stageLabel(p, solve(p), false)].map(plain) as [string, string];
      for (const value of [speed, change, life, parts, best]) if (!summary.includes(value) || !label.includes(value)) wrong.push(`${speed}, ${change}: ${value}`);
      if (!label.includes(`kesme ${cut}, uç değiştirme ${idle}`)) wrong.push(`${speed}, ${change}: saatin bölünmesi`);
      // Tepe, kaydırıcının tepeye en yakın basamağıdır.
      const gap = p.speed - peakOf(p.change);
      const place = Math.abs(gap) <= 5 ? 'nokta tepede.' : gap < 0 ? 'nokta tepenin solunda.' : 'nokta tepenin sağında.';
      if (!label.endsWith(place)) wrong.push(`${speed}, ${change}: ${label.slice(-30)}`);
    }
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('ekran okuyucu metinleri: açılış, gösteri sonu, aralığın iki ucu ve tepe', () => {
    const label = (p: ToollifeParams, locked = false) => plain(stageLabel(p, solve(p), locked));
    expect(label(OPEN)).toBe(
      'Ortalama bir saatin şeridi, kesme hızı 250 m/dk: takım ömrü 16,0 dk, uç değiştirme süresi 4 dk. Saatin toplamında kesme 48,0 dk, uç değiştirme 12,0 dk. ' +
        'Çıkan parça 100,0. Hız-parça eğrisinin tepesinde 269 m/dk yazan bir bayrak var; nokta tepenin solunda.',
    );
    expect(label(at(100, 10))).toContain('takım ömrü 625,0 dk, uç değiştirme süresi 10 dk. Saatin toplamında kesme 59,1 dk, uç değiştirme 0,9 dk.');
    expect(label(at(500, 10))).toContain('takım ömrü 1,0 dk, uç değiştirme süresi 10 dk. Saatin toplamında kesme 5,5 dk, uç değiştirme 54,5 dk. Çıkan parça 22,7.');
    expect(label(at(380, 1))).toMatch(/nokta tepede\.$/);
    expect(plain(summaryText(END, solve(END), false))).toBe('Kesme hızı 500 m/dk, uç değiştirme süresi 4 dk: takım ömrü 1,0 dk, saatte çıkan parça 50,0. En çok parçayı veren hız 269 m/dk.');
  });

  it('kilitliyken yalnızca açılışın şeridi çizilir: kare, eğri, nokta, bayrak ve onların değerleri yok', () => {
    const { texts, squares, curve, dot, poles, pennants, free, axes, red } = draw(OPEN, 330, true);
    expect([squares.length, poles.length, pennants.length]).toEqual([0, 0, 0]);
    expect([curve, dot, free, axes]).toEqual([undefined, undefined, undefined, undefined]);
    expect(red).toHaveLength(3);
    expect(texts.map(([text]) => text)).toEqual(['T = 16,0 dk', 't_d = 4 dk', '48,0 dk', '12,0 dk', '0', '15', '30', '45', '60 dk', ...WAITING]);
    expect(readoutRows(solve(OPEN), true).every(({ value }) => value === HIDDEN)).toBe(true);
    const label = plain(stageLabel(OPEN, solve(OPEN), true));
    expect(label).toMatch(/uç değiştirme 12,0 dk\. Çıkan parça ve eğri tahminden sonra çizilir\.$/);
    expect(label).not.toMatch(/100,0|269|tepe/);
    expect(summaryText(OPEN, solve(OPEN), true)).not.toMatch(/\d/);
  });
});
