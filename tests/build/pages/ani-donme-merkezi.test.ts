import { describe, expect, it } from 'vitest';
import { readoutRows } from '@/components/sims/instantcenter/text';
import { evaluateConditions } from '@/lib/sim/conditions';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, gridOf, presetStates, simOf, squash } from '../support/page';

/**
 * Ani Dönme Merkezi sayfasına özgü iddialar: çekirdek cümleleri, kapı, görevler, hazır ayarlar, quiz, formüller,
 * kartlar, çözümlü örnek ve gerçek dünya kartlarının sayıları. Beklenen değerler burada elle yazılmış bağıntılardan
 * gelir: tekerin yarıçapı 0,50 m, poz 1/50 s; göbek sağa v ile gider, teker saat yönünde ω ile döner. Bütün
 * sayfaların ortak kuralları `content.test.ts`tedir.
 */
const concept = conceptOf('me.dynamics.rigid-body-kinematics.instantaneous-center');
const config = concept.data.sim!;
const sim = simOf(concept);
const sentencesOf = (text: string) => squash(text).split(/(?<=[.!?])\s+/u).filter(Boolean);

interface State { omega: number; v: number; phi: number }
type P = readonly [number, number];
const defaults = sim.normalize(config.defaults);
const shown = sim.normalize({ [config.demo!.param]: config.demo!.to }, defaults);
const grid = (id: string): number[] => (config.primary.includes(id) ? gridOf(sim.range(id, defaults)) : [Number(defaults[id])]);
const states: State[] = grid('omega').flatMap((omega) => grid('v').flatMap((v) => grid('phi').map((phi) => ({ omega, v, phi }))));

/** Ürün kodundan bağımsız: noktanın yeri zamanın işlevi; hızı, ivmesi merkezi farkla, yolu toplamla */
const R = 0.5;
const place = (radius: number, phi: number, { omega, v }: State) => (t: number): P => {
  const angle = (phi * Math.PI) / 180 + omega * t;
  return [v * t + radius * Math.sin(angle), radius * Math.cos(angle)];
};
const size = ([x, y]: P) => Math.hypot(x, y);
const minus = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]];
const velocity = (radius: number, phi: number, state: State, h = 1e-5): P => {
  const at = place(radius, phi, state);
  const [x, y] = minus(at(h), at(-h));
  return [x / (2 * h), y / (2 * h)];
};
const speed = (radius: number, phi: number, state: State) => size(velocity(radius, phi, state));
/** 1/50 s'lik pozda alınan yol [m] */
const travelled = (radius: number, phi: number, state: State, steps = 200) => {
  const at = place(radius, phi, state);
  let sum = 0;
  for (let i = 0; i < steps; i++) sum += size(minus(at(-0.01 + (0.02 * (i + 1)) / steps), at(-0.01 + (0.02 * i) / steps)));
  return sum;
};
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) < eps;
const solve = (params: SimParams | State) => sim.solve({ ...params });
const row = (params: SimParams | State, id: string) => {
  const { distance, speed: written } = readoutRows(solve(params), false).find((entry) => entry.id === id)!;
  return { distance: squash(distance), speed: squash(written) };
};
const read = (text: string) => Number(text.split(' ')[0]!.replace(',', '.'));

type Challenge = (typeof config.challenges)[number];
const [closer, slower] = config.challenges as [Challenge, Challenge];
const holds = (params: SimParams | State, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...params, ...solve(params) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}').replaceAll('**', ''));
const locked = [...body, ...concept.cards.sticky.map((entry) => entry.text), ...concept.data.formulas.map((formula) => formula.note ?? '')];

describe('Ani Dönme Merkezi', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: yuvarlanan tekerde üst yarının telleri pozda daha çok yol alır', () => {
    expect(defaults).toEqual({ omega: 0, v: 5, phi: 90 });
    expect(shown).toEqual({ omega: 10, v: 5, phi: 90 });
    const end = shown as unknown as State;
    // Kaymadan yuvarlanma: değme noktası o an durur.
    expect(speed(R, 180, end)).toBeCloseTo(0, 6);
    const half = (angles: number[]) => angles.reduce((sum, phi) => sum + travelled(R / 2, phi, end), 0) / angles.length;
    const [upper, lower] = [half([-60, -30, 0, 30, 60]), half([120, 150, 180, 210, 240])];
    const verdict = Math.abs(upper - lower) < 0.01 ? 'esit' : upper > lower ? 'ust' : 'alt';
    const { options, prompt } = concept.data.predict;
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([verdict]);
    expect(options.map(({ id, label }) => [id, label])).toEqual([['alt', 'Alt yarıdakiler'], ['esit', 'Hepsi aynı ölçüde'], ['ust', 'Üst yarıdakiler']]);
    const [top, contact] = [travelled(R, 0, end), travelled(R, 180, end)].map((metres) => `${Math.round(1000 * metres)} mm`) as [string, string];
    expect([top, contact]).toEqual(['200 mm', '5 mm']);
    const feedback = Object.fromEntries(options.map((option) => [option.id, squash(option.feedback)]));
    expect(feedback.ust).toContain(`tepedeki telin ucu ${top}, yere değen telin ucu ${contact} yol alır`);
    expect(feedback.alt).toContain(`yere değen telin ucu pozda yalnızca ${contact}, tepedeki telin ucu ${top} yol alır`);
    expect(feedback.esit).toContain(`tepedeki uç ${comma(speed(R, 0, end), 1)} m/s ile gider, yere değen uç o an durur`);
    expect(squash(prompt)).toContain(`${2 * R} m çaplı, telli bir teker düz yolda ${end.v} m/s ile kaymadan yuvarlanıyor.`);
    expect(squash(prompt)).toContain('Yerde sabit duran bir fotoğraf makinesi onu yandan çekiyor; poz süresi 1/50 s.');
  });

  it('kilitli kapının altındaki çekirdek kapının cevabını vermez', () => {
    for (const sentence of locked.flatMap(sentencesOf)) {
      expect(sentence).not.toMatch(/bulanık|bulanır|(?<!\p{L})(?:üst|alt|net)(?!\p{L})|tepe|yarı(?!çap)|fotoğraf|poz(?!i)|iki yarı/iu);
      // Yuvarlanan teker anılıyorsa hiçbir noktasının sürati ve C'nin yeri söylenmez.
      if (/yuvarlan/iu.test(sentence)) expect(sentence).not.toMatch(/durur|sıfır|değ|yavaş|C'/iu);
    }
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['pSpeed']);
    const gated = concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : []));
    expect(gated).toEqual(['wheel-points-share-speed']);
    expect(concept.data.misconceptions.map((entry) => entry.id)).toEqual(['turning-center-is-the-hub', 'zero-velocity-zero-acceleration', 'wheel-points-share-speed']);
    for (const entry of concept.misconceptions.filter(({ id }) => gated.includes(id))) {
      for (const { text } of stringsIn(entry.data)) expect(squash(text)).not.toMatch(/(?<!\p{L})(?:üst|alt)(?!\p{L})|tepe|değen|bulan/iu);
    }
  });

  it('çekirdeğin her cümlesi ulaşılabilen her durumda doğrudur; tabloda olmayan cümle yoktur', () => {
    expect(states).toHaveLength(17 * 11 * 25);
    type Check = (state: State, q: ReturnType<typeof solve>) => boolean;
    const always: Check = () => true;
    const once = (value: boolean): Check => () => value;
    const end = shown as unknown as State;
    /** C'nin göbeğe göre yeri: hızı sıfır olan nokta, göbeğin v/ω altında */
    const centre = ({ omega, v }: State): P => [0, -v / omega];
    const POINTS: ReadonlyArray<P> = [[R, 0], [R, 90], [R, 200], [R / 2, 310]];
    const at = ([radius, phi]: P): P => [radius * Math.sin((phi * Math.PI) / 180), radius * Math.cos((phi * Math.PI) / 180)];
    // Yalnız C'nin hızı sıfırdır, öbürlerininki C'ye çizilen doğruya diktir ve ω·|CP| büyüklüğündedir.
    const aboutC: Check = (state) =>
      state.omega === 0 ||
      (near(speed(state.v / state.omega, 180, state), 0) &&
        POINTS.every(([radius, phi]) => {
          const [ray, moving] = [minus(at([radius, phi]), centre(state)), velocity(radius, phi, state)];
          return near(ray[0] * moving[0] + ray[1] * moving[1], 0, 1e-5) && near(size(moving), state.omega * size(ray), 1e-5) && (size(ray) < 1e-9 || size(moving) > 0);
        }));
    const probe: Check = (state, q) => aboutC(state, q) && near(q.pSpeed as number, speed(R, state.phi, state));
    // Göbekten ve öndeki noktadan hızlara dik iki doğru: biri düşey (x = 0), öbürü onu C'nin yüksekliğinde keser.
    const construction: Check = (state) => {
      const [vx, vy] = velocity(R, 90, state);
      if (state.omega === 0) return near(vy, 0) && near(vx, state.v);
      return near((R * vx) / vy, centre(state)[1], 1e-4);
    };
    const translation: Check = (state) => state.omega !== 0 || POINTS.every(([radius, phi]) => near(speed(radius, phi, state), state.v));
    const moves: Check = (state) => state.v > 0;
    const accelerates: Check = (state) => {
      if (state.omega === 0) return true;
      const path = place(state.v / state.omega, 180, state);
      const h = 1e-4;
      return near(speed(state.v / state.omega, 180, state), 0) && (path(h)[1] - 2 * path(0)[1] + path(-h)[1]) / h ** 2 > 0.5;
    };
    const hubDepth: Check = (state, q) => (state.omega === 0 ? q.depth === Infinity : near(q.depth as number, state.v / state.omega) && near(state.omega * (state.v / state.omega), speed(0, 0, state)));
    const twice: Check = (state) => state.omega === 0 || [0.1, 0.3].every((d) => near(speed(2 * d - state.v / state.omega, 0, state), 2 * speed(d - state.v / state.omega, 0, state), 1e-5));
    const streaks = once(Math.round(1000 * travelled(R, 0, end)) === 200 && Math.round(1000 * travelled(R, 180, end)) === 5);
    const table: ReadonlyArray<[string, Check]> = [
      ['Bir bisiklet tekeri hem ilerler hem döner; her noktası ayrı bir yol çizer.', always],
      ['Bütün bu karmaşanın o an çevresinde döndüğü bir nokta var mıdır, varsa nerededir?', always],
      ['1 m çaplı, telli bir teker düz yolda 5 m/s ile kaymadan yuvarlanıyor.', once(end.v === 5 && end.omega * R === end.v)],
      ['Yerde sabit duran bir fotoğraf makinesi onu yandan çekiyor; poz süresi 1/50 s.', always],
      ['Hangi teller en bulanık çıkar?', always],
      ['Tersi olur: yere değen telin ucu pozda yalnızca 5 mm, tepedeki telin ucu 200 mm yol alır.', streaks],
      ['Göbeğe göre bütün uçlar aynı süratle döner, ama makine yerde durur.', (state) => POINTS.slice(0, 3).every(([radius, phi]) => near(size(minus(velocity(radius, phi, state), [state.v, 0])), state.omega * R))],
      ['Yere göre tepedeki uç 10,0 m/s ile gider, yere değen uç o an durur.', once(row(shown, 'top').speed === '10,0 m/s' && row(shown, 'bottom').speed === '0,0 m/s')],
      ['Pozda tepedeki telin ucu 200 mm, yere değen telin ucu 5 mm yol alır.', streaks],
      ['Teker o an, yere değdiği noktanın çevresinde dönüyormuş gibidir.', once(near(centre(end)[1], -R))],
      ['Düzlemde ilerleyen rijit bir cisim dönüyorsa, o an hızı sıfır olan tek bir nokta vardır: ani dönme merkezi (C).', aboutC],
      ["Öbür noktalar o an C'nin çevresinde dönüyormuş gibi gider: hızları C'ye çizilen doğruya diktir, süratleri C'ye uzaklıkla orantılıdır (çemberdeki P'nin sürati şu an {pSpeed}).", probe],
      ["C'yi bulmak için cismin iki noktasından, hızlarına dik birer doğru çiz; kesiştikleri yer C'dir.", construction],
      ['Doğrular ayrı ve paralelse cisim o an dönmüyordur, yalnızca ötelenir: bütün noktaların hızı aynıdır ve C yoktur.', translation],
      ['C anlıktır.', always],
      ['Cisim ilerledikçe yeri değişir; cismin dışında, boşlukta da olabilir.', (state, q) => moves(state, q) && states.some(({ omega, v }) => omega > 0 && v / omega > R)],
      ['C cismin içindeyse oradaki nokta o an durur, ama ivmesi genellikle sıfır değildir: bir an sonra yine hareket eder.', accelerates],
      ['Bu yüzden C hızları bulmak içindir, ivmeleri değil.', accelerates],
      ["|CP|, P'nin C'ye uzaklığı; ω, cismin açısal hızıdır.", always],
      ["Göbeğin (G) sürati v ise aynı bağıntı C'nin yerini verir: |CG| = v/ω.", hubDepth],
      ['Cisim dönmüyorsa C yoktur.', hubDepth],
      ['Dönen cisimde o an hızı sıfır olan tek nokta ani dönme merkezidir (C).', aboutC],
      ["Öbür hızlar C'ye çizilen doğruya diktir.", aboutC],
      ["C'den iki kat uzaktaki nokta iki kat hızlıdır: sürat = ω·|CP|.", (state, q) => twice(state, q) && aboutC(state, q)],
      ['1 m çaplı teker 5 m/s (18 km/h) ile kaymadan yuvarlanırken 10 rad/s ile döner: sürat = ω × yarıçap.', once(5 * 3.6 === 18 && 10 * R === 5)],
      ['C o ana aittir: genellikle yeri değişir, ivme hesabında da merkez olmaz; cismin dışında olabilir.', accelerates],
      ["Bir noktanın süratini neden göbeğe değil C'ye uzaklığı belirler?", aboutC],
      ['Kendi kelimelerinle yaz.', always],
      ["C'yi göbeğe yaklaştır: aralarında en çok 0,25 m kalsın.", always],
      ['C, göbeğin v/ω altındadır.', hubDepth],
      ['Bu oranı hangi iki kaydırıcı küçültür?', always],
      ['C tekerin içinde, değme noktası geriye kayıyor: patinaj.', (state) => !holds(state, closer) || (state.v / state.omega < R && velocity(R, 180, state)[0] < -1e-6)],
      ['C göbeğe ancak ilerleme durursa varır.', (state, q) => (q.depth as number) > 0],
      ["Kaymadan yuvarlanan tekerde P'yi göbekten yavaş giden bir yere getir.", always],
      ["Sürat C'ye uzaklıkla büyür: çemberin neresi C'ye göbekten daha yakındır?", aboutC],
      ["Çemberin her yeri göbeğe aynı uzaklıktadır, ama süratleri farklıdır: sürati göbeğe değil C'ye uzaklık belirler.", (state) => !holds(state, slower) || (aboutC(state, solve(state)) && speed(R, 0, state) - speed(R, 180, state) > 1)],
      ['C ile göbek arası ≤ 0,25 m', always],
      ['yuvarlanma, P göbekten yavaş', always],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook),
      ...sentencesOf(predict.prompt),
      ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...concept.data.formulas.filter((formula) => !formula.depth).flatMap((formula) => sentencesOf(formula.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)),
      ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((c) => [c.goal, c.hint, c.success].flatMap(sentencesOf)),
      ...config.challenges.map((c) => squash(c.short ?? '')),
    ];
    const checks = new Map(table.map(([sentence, check]) => [squash(sentence), check]));
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    const active = [...checks].filter(([, check]) => check !== always);
    const wrong: string[] = [];
    for (const state of states) {
      const q = solve(state);
      for (const [sentence, check] of active) if (!check(state, q)) wrong.push(`${JSON.stringify(state)}: ${sentence}`);
    }
    expect(wrong.slice(0, 10)).toEqual([]);
  });

  it('görevler: açılıştan ve gösteri sonundan çözümler; koşul tablonun yazdığıyla aynı', () => {
    const along = (id: string, start: SimParams, challenge: Challenge) => grid(id).filter((value) => holds(sim.normalize({ [id]: value }, start), challenge));
    const from = (start: SimParams, patch: SimParams) => sim.normalize(patch, start);
    // Gösteri sonundan (5 m/s, 10 rad/s, P önde): C göbeğin süratiyle, P kendi kaydırıcısıyla.
    expect(along('v', shown, closer)).toEqual([1, 1.5, 2, 2.5]);
    expect(along('phi', shown, slower)).toEqual([135, 150, 165, 180, 195, 210, 225]);
    for (const [id, challenge] of [['omega', closer], ['phi', closer], ['omega', slower], ['v', slower]] as const) expect(along(id, shown, challenge), id).toEqual([]);
    // Açılıştan (teker kilitli) tek kaydırıcı yetmez.
    for (const challenge of [closer, slower]) for (const id of ['omega', 'v', 'phi']) expect(along(id, defaults, challenge), id).toEqual([]);
    expect(along('omega', from(defaults, { v: 2 }), closer)).toEqual(gridOf({ min: 8, max: 16, step: 1 }));
    expect(along('omega', from(defaults, { v: 4 }), closer)).toEqual([16]);
    expect(along('omega', from(defaults, { phi: 180 }), slower)).toEqual([10]);
    expect(states.filter((state) => holds(state, closer))).toHaveLength(49 * 25);
    expect(states.filter((state) => holds(state, slower))).toHaveLength(11 * 7);
    // Ham koşul ile tablonun yazdığı: uzaklık iki basamakla, süratler bir basamakla
    const mismatched = states.filter((state) => {
      const near25 = state.omega > 0 && read(row(state, 'hub').distance) <= 0.25;
      const behind = read(row(state, 'p').speed) < read(row(state, 'hub').speed) && row(state, 'bottom').speed === '0,0 m/s';
      return holds(state, closer) !== near25 || holds(state, slower) !== behind;
    });
    expect(mismatched.slice(0, 5)).toEqual([]);
    expect(config.challenges.map(({ id, unlocks }) => [id, unlocks])).toEqual([['yaklastir', 'tren'], ['yavas', 'fotograf']]);
  });

  it('hazır ayarlar: durum ve açıklamadaki sayılar elle; hiçbiri hiçbir durumdan görev tamamlamaz', () => {
    expect(config.presets.map(({ id, label, values }) => [id, label, values])).toEqual([
      ['yuvarlanma', 'Yuvarlanma', { omega: 10, v: 5, phi: 90 }],
      ['patinaj', 'Patinaj', { omega: 10, v: 3, phi: 90 }],
      ['kilitli', 'Kilitli', { omega: 0, v: 5, phi: 90 }],
    ]);
    const [rolling, spinning, jammed] = config.presets.map((preset) => squash(preset.description!)) as [string, string, string];
    expect(rolling).toBe(`C değme noktasında: üst ${comma(5 + 10 * R, 1)} m/s, göbek 5,0 m/s, alt ${comma(5 - 10 * R, 1)} m/s.`);
    expect(spinning).toBe(`C tekerin içinde, göbeğin ${comma(3 / 10, 2)} m altında; değme noktası ${comma(10 * R - 3, 1)} m/s ile geriye kayıyor.`);
    expect(jammed).toBe('Teker dönmüyor: C yok, bütün noktalar 5,0 m/s ile gidiyor.');
    expect(velocity(R, 180, { omega: 10, v: 3, phi: 90 })[0]).toBeCloseTo(-2, 6);
    for (const preset of config.presets) {
      const reached = [defaults, shown, ...states.filter((_, i) => i % 97 === 0)].flatMap((start) => presetStates(sim, sim.normalize({ ...start }, defaults), preset));
      expect(new Set(reached.map((state) => JSON.stringify(state))).size, preset.id).toBe(1);
      for (const challenge of config.challenges) expect(holds(reached[0]!, challenge), `${preset.id} ${challenge.id}`).toBe(false);
    }
  });

  it('quiz: doğru seçenekler elle hesapla; uzunluğuyla ayrılmaz, yeri değişir, çekirdekte aynen yazmaz', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map(({ label }) => squash(label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), ask: squash(item.prompt), why: squash(item.explanation) };
    });
    const [fridge, disc, rod] = quiz as [(typeof quiz)[number], (typeof quiz)[number], (typeof quiz)[number]];
    expect(fridge.ask).toContain('yerde kaymadan duran alt köşesinin çevresinde devriliyor');
    expect(fridge.ask).toContain('Kapının kolu bu köşeden 1,2 m, karşı üst köşe 1,8 m uzakta. Kol 0,6 m/s ile giderken karşı üst köşe kaç m/s ile gider?');
    const turning = 0.6 / 1.2;
    expect(fridge.labels).toEqual(['0,6 m/s', `${comma(turning * 1.8, 1)} m/s`, `${comma((0.6 * 1.2) / 1.8, 1)} m/s`]);
    expect(fridge.right).toBe(`${comma(turning * 1.8, 1)} m/s`);
    expect(fridge.why).toBe(`Duran köşe C'dir. ω = 0,6/1,2 = ${comma(turning, 1)} rad/s; karşı üst köşe 0,5 × 1,8 = 0,9 m/s ile gider.`);

    expect(disc.ask).toContain('merkezi 6 m/s ile gidiyor, frizbi 20 rad/s ile dönüyor; yarıçapı 0,13 m. Üstten bakınca, yere göre');
    expect(disc.labels).toEqual(['Frizbinin merkezinde', 'Frizbinin kenarında', 'Frizbinin dışında']);
    const reach = 6 / 20;
    expect(disc.right).toBe(reach > 0.13 ? 'Frizbinin dışında' : 'başka');
    expect(disc.why).toBe(`|CG| = v/ω = 6/20 = ${comma(reach, 2)} m; yarıçap yalnızca 0,13 m. C merkezde olsaydı frizbi ilerlemezdi.`);

    expect(rod.ask).toBe("Kayan bir çubuğun ani dönme merkezi (C) bulundu, hızlar onunla doğru hesaplandı. P'nin ivmesi de C'ye doğru ω²·|CP| diye yazılabilir mi?");
    expect(rod.labels).toEqual(["Hayır: C'deki noktanın da ivmesi vardır", 'Evet: C o an çubuğun duran merkezidir', "Hayır: çubuğun C'ye göre ω'sı başkadır"]);
    expect(rod.why).toBe("C'deki nokta o an durur, ama bir an sonra hareket eder; onun ivmesi P'ninkine eklenir. ω bütün cisimde aynıdır.");
    // Aynı iddia sayıyla: yuvarlanan tekerde öndeki noktanın ivmesi C'ye doğru ω²·|CP| değildir (göbeğe doğru ω²r'dir).
    const path = place(R, 90, { omega: 10, v: 5, phi: 90 });
    const h = 1e-4;
    const bend: P = [(path(h)[0] - 2 * path(0)[0] + path(-h)[0]) / h ** 2, (path(h)[1] - 2 * path(0)[1] + path(-h)[1]) / h ** 2];
    expect(bend[0]).toBeCloseTo(-50, 3);
    expect(bend[1]).toBeCloseTo(0, 3);
    expect(size(bend)).not.toBeCloseTo(100 * Math.SQRT2 * R, 0);

    expect(quiz.map((item) => item.correct)).toEqual(['b', 'c', 'a']);
    const core = [...body, ...concept.cards.sticky.map((entry) => entry.text)].map((text) => squash(text).toLocaleLowerCase('tr'));
    for (const item of quiz) {
      const lengths = item.options.filter((option) => option.id !== item.correct).map((option) => [...option.label].length);
      expect([...item.right].length, item.id).toBeLessThanOrEqual(Math.max(...lengths) + 1);
      for (const text of core) expect(text, item.id).not.toContain(item.right.toLocaleLowerCase('tr'));
    }
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['wheel-points-share-speed', 'turning-center-is-the-hub', 'zero-velocity-zero-acceleration']);
  });

  it('bağıntılar harfi harfine: ana formül, türetim ve çözümlü örnek; ivme teriminin eksisi göbeğe bakar', () => {
    const { formulas, derivation, worked } = concept.data;
    expect(formulas.map(({ id, latex }) => [id, latex])).toEqual([['merkez', String.raw`\begin{gathered} v_P = \omega\,|CP| \\ \vec{v}_P \perp \overrightarrow{CP} \end{gathered}`]]);
    expect(derivation.map(({ latex, latexNarrow }) => [latex, latexNarrow])).toEqual([
      [String.raw`\vec{v}_P = \vec{v}_G + \vec{\omega}\times\overrightarrow{GP}`, undefined],
      [
        String.raw`\vec{0} = \vec{v}_G + \vec{\omega}\times\overrightarrow{GC} \;\Rightarrow\; |GC| = \frac{v}{\omega}`,
        String.raw`\begin{gathered} \vec{0} = \vec{v}_G + \vec{\omega}\times\overrightarrow{GC} \\ \Rightarrow\; |GC| = \frac{v}{\omega} \end{gathered}`,
      ],
      [
        String.raw`\vec{v}_P = \vec{\omega}\times\left(\overrightarrow{GP}-\overrightarrow{GC}\right) = \vec{\omega}\times\overrightarrow{CP}`,
        String.raw`\begin{aligned} \vec{v}_P &= \vec{\omega}\times\left(\overrightarrow{GP}-\overrightarrow{GC}\right) \\ &= \vec{\omega}\times\overrightarrow{CP} \end{aligned}`,
      ],
      [String.raw`\vec{a}_C = \vec{a}_G + \vec{\alpha}\times\overrightarrow{GC} - \omega^2\,\overrightarrow{GC}`, undefined],
    ]);
    expect(worked.steps.map(({ latex }) => latex)).toEqual([undefined, undefined, String.raw`\omega = \frac{v_A}{|CA|}`, String.raw`v_B = \omega\,|CB|`]);
    // Türetimin son sayısı: değme noktasının ivmesi yukarı (göbeğe) v²/r'dir.
    const path = place(R, 180, { omega: 10, v: 5, phi: 180 });
    const h = 1e-4;
    expect((path(h)[1] - 2 * path(0)[1] + path(-h)[1]) / h ** 2).toBeCloseTo(5 ** 2 / R, 3);
    expect(squash(derivation[3]!.text)).toBe("Kaymadan ve sabit süratle yuvarlanan tekerde göbeğin ivmesi de açısal ivme α da sıfırdır. Kalan terim göbeğe bakar; yarıçap r ise büyüklüğü ω²r = v²/r'dir: v = 5 m/s, r = 0,50 m için 50 m/s².");
  });

  it('tekrar kartlarının cevapları: C’nin yeri üç durumda, değme noktasının ivmesi', () => {
    expect(concept.cards.flashcards.map(({ id, back }) => [id, squash(back)])).toEqual([
      ['f1', "Düzlemde dönen rijit cisimde o an hızı sıfır olan nokta; cismin dışında da olabilir. Başka bir P noktasının sürati ω·|CP|'dir, hızı CP'ye diktir."],
      ['f2', "Her noktadan hızına dik bir doğru çizilir; kesiştikleri yer C'dir. Doğrular ayrı ve paralelse cisim o an yalnızca ötelenir, C yoktur."],
      ['f3', 'Göbekten v/ω uzakta, yere doğru. Kaymadan yuvarlanmada (v = ω·r) değme noktasındadır; patinajda tekerin içinde, frende kaymada yolun altındadır.'],
      ['f4', 'Sıfır değildir: v²/r büyüklüğündedir ve göbeğe bakar. Bu yüzden C ivme hesabında duran bir merkez gibi kullanılmaz.'],
    ]);
    // f3 modelden: değme noktası duruyorsa C yarıçap kadar altta, geriye kayıyorsa içeride, ileri kayıyorsa dışarıda
    const wrong = states.filter((state) => {
      if (state.omega === 0) return false;
      const [slip, depth] = [velocity(R, 180, state)[0], solve(state).depth as number];
      return Math.sign(Math.round(slip * 1e6)) !== Math.sign(Math.round((depth - R) * 1e6));
    });
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('çözümlü örnek, "Sıra sende" ve gerçek dünya kartlarının sayıları elle hesapla tutar', () => {
    const { worked, applications } = concept.data;
    expect(squash(worked.intro)).toBe("5 m'lik bir merdiven duvara dayalı. Zeminle 60° yaptığı anda alt ucu A duvardan 0,50 m/s ile uzaklaşıyor. Üst ucu B hangi süratle iner?");
    const [length, tilt, pull] = [5, Math.PI / 3, 0.5];
    // C, A'nın düşeyi ile B'nin yatayının kesişimidir.
    const [ca, cb] = [length * Math.sin(tilt), length * Math.cos(tilt)];
    const omega = pull / ca;
    // İkinci yol: x² + y² = L² türevi
    expect(omega * cb).toBeCloseTo((cb * pull) / ca, 12);
    expect(worked.steps.map((step) => squash(step.text))).toEqual([
      "A yatay gider: hızına dik doğru, A'dan çıkan düşey doğrudur. B duvar boyunca iner: hızına dik doğru, B'den çıkan yatay doğrudur. İkisi merdivenin dışında, boşlukta kesişir.",
      `|CA| = 5 m × sin 60° = ${comma(ca, 2)} m ve |CB| = 5 m × cos 60° = ${comma(cb, 2)} m`,
      `0,50 m/s ÷ ${comma(ca, 2)} m = ${comma(omega, 4)} rad/s`,
      `${comma(omega, 4)} rad/s × ${comma(cb, 2)} m = ${comma(omega * cb, 3)} m/s, aşağı doğru`,
    ]);
    expect(comma(Number(comma(omega, 4).replace(',', '.')) * 2.5, 3)).toBe('0,289');

    const { faded } = worked;
    expect(faded.given).toEqual({ omega: 10, v: 4, phi: 90 });
    expect(squash(faded.prompt)).toBe("0,50 m yarıçaplı bir teker patinaj yapıyor: göbeği 4 m/s ile sağa gidiyor, teker saat yönünde 10 rad/s ile dönüyor. C'nin göbeğe uzaklığını ve tekerin en üst noktasının süratini bul.");
    expect(10 * R).toBeGreaterThan(4);
    const given = solve(faded.given);
    expect(faded.fields.map(({ quantity, unit }) => [quantity, unit])).toEqual([['depth', 'm'], ['top', 'm/s']]);
    expect([given.depth, given.top]).toEqual([expect.closeTo(0.4, 12), expect.closeTo(9, 12)]);
    expect(10 * (0.4 + R)).toBe(9);

    const card = (id: string) => squash(applications.find((entry) => entry.id === id)!.description);
    expect(card('tren')).toContain('(buden) rayın üst yüzünden 30 mm aşağı sarkar. 20 m/s ile giden trenin 0,46 m yarıçaplı tekerinde');
    // Budenin en alt noktası C'nin 30 mm altındadır: sürati ω × 0,03 m, yönü geriye.
    expect(card('tren')).toContain(`altında kaldığı için geriye ${comma((20 / 0.46) * 0.03, 1)} m/s ile gider`);
    expect(card('abs')).toContain('yalnızca ötelenir; C yoktur');
    // Makine tekerle birlikte giderse yalnızca dönme kalır: bütün uçlar göbeğe göre aynı süratlidir.
    expect(card('fotograf')).toContain('göbek durur görünür ve bütün teller aynı ölçüde bulanırdı');
    expect(applications.map(({ id, verdict, preset }) => [id, verdict, preset])).toEqual([['fotograf', 'genuine', 'yuvarlanma'], ['tren', 'genuine', undefined], ['abs', 'partial', 'kilitli']]);
  });

  it('modelin sabit tuttuğu yarıçap ve poz süresi varsayımlarda yazılıdır; frende kaymada C yolun altındadır', () => {
    const text = concept.data.assumptions.map(squash).join(' ');
    expect(text).toContain("yarıçapı 0,50 m'dir");
    expect(text).toContain("1/50 s'lik poz boyunca sabittir");
    expect(states.filter(({ omega, v }) => omega > 0 && omega * R < v).every((state) => (solve(state).depth as number) > R)).toBe(true);
  });
});
