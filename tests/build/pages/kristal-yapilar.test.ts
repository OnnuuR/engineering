import { describe, expect, it } from 'vitest';
import { readoutRows, sequenceText } from '@/components/sims/crystal/text';
import { ballsIn, closePlanes, layerGap, letterAt, neighbours, openShare, openingsIn, packing, type Structure, type Vector } from '@/lib/physics/crystal';
import { evaluateConditions } from '@/lib/sim/conditions';
import { crystalSim, parseCrystalParams, type CrystalParams } from '@/lib/sim/crystal.sim';
import { formatById } from '@/lib/sim/display';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { stringsIn } from '../support/content';
import { comma, conceptOf, quantityOf, squash } from '../support/page';

/**
 * Kristal Yapılar sayfasına özgü iddialar: kapı, çekirdek cümleleri, görevler, hazır ayarlar, quiz ve çözümlü örnek,
 * ulaşılabilen bütün durumların modeline karşı. Ortak kurallar `content.test.ts`tedir.
 */
const concept = conceptOf('me.materials.crystal-structure.bcc-fcc-hcp');
const config = concept.data.sim!;
const sim = getSim(config.component);
const sentencesOf = (text: string) => squash(text.replaceAll('**', '')).split(/(?<=[.!?])\s+(?=[\p{Lu}%0-9])/u).filter(Boolean);
const ROOT3 = Math.sqrt(3);
const BALL = (4 / 3) * Math.PI;

const controls = new Set([...config.primary, ...config.secondary]);
const defaults = parseCrystalParams(sim.normalize(config.defaults));
const shown = parseCrystalParams(sim.normalize({ [config.demo!.param]: config.demo!.to }, { ...defaults }));
/** Kontrollerin ulaştığı bütün durumlar; sayfada kontrol olmayan parametre açılış değerinde kalır. */
const valuesOf = (id: keyof CrystalParams): Array<number | string | boolean> => {
  if (!controls.has(id)) return [defaults[id]];
  if (id === 'layers') return [1, 2, 3, 4, 5, 6];
  return id === 'structure' ? ['hmk', 'ymk', 'sph'] : [false, true];
};
const states = valuesOf('structure').flatMap((structure) => valuesOf('layers').flatMap((layers) => valuesOf('cell').map((cell) => ({ structure, layers, cell }) as CrystalParams)));
const row = (p: CrystalParams, id: string) => squash(readoutRows(p, sim.solve({ ...p }), false).find((entry) => entry.id === id)!.value);
/** Elle hesaplanan doluluk oranları: HMK 2 atom, a = 4R/√3; YMK 4 atom, a = 2√2R */
const BCC = (2 * BALL) / (4 / ROOT3) ** 3;
const FCC = (4 * BALL) / (2 * Math.SQRT2) ** 3;

const radians = (degrees: number) => (degrees * Math.PI) / 180;
/**
 * Dikten `tilt` derece `azimuth` yönüne eğilen ışık yığından geçiyor mu: her kat, yüksekliği çarpı tan(eğim) kadar kayar;
 * ışına 1R'den yakın bilye onu keser.
 */
function lit(structure: Structure, layers: number, tilt: number, azimuth: number): boolean {
  const [u, v] = [Math.sin(radians(tilt)) * Math.cos(radians(azimuth)), Math.sin(radians(tilt)) * Math.sin(radians(azimuth))];
  const discs = Array.from({ length: layers }, (_, k) => {
    const [x0, y0] = [u, v].map((lean) => (k * layerGap(structure) * lean) / Math.cos(radians(tilt))) as [number, number];
    return ballsIn(structure, letterAt(structure, k), { left: x0 - 0.5, right: x0 + 4, top: y0 - 0.5, bottom: y0 + 2.9 }).map(([x, y]) => [x - x0, y - y0] as const);
  }).flat();
  for (let x = 0; x < 3.5; x += 0.03)
    for (let y = 0; y < 2.4; y += 0.03) if (!discs.some(([p, q]) => (x - p) ** 2 + (y - q) ** 2 - ((x - p) * u + (y - q) * v) ** 2 < 1)) return true;
  return false;
}

type Challenge = (typeof config.challenges)[number];
const [dark, loose] = config.challenges as [Challenge, Challenge];
const holds = (p: CrystalParams, challenge: Challenge) => evaluateConditions(challenge.conditions, { ...p, ...sim.solve({ ...p }) });

const body = concept.body
  .trim()
  .split(/\n\s*\n/u)
  .map((paragraph) => paragraph.replace(/<Canli id="(\w+)" \/>/gu, '{$1}'));

describe('Kristal Yapılar', () => {
  it('çekirdek süresi en çok 420 s', () => {
    expect(concept.time.core.seconds).toBeLessThanOrEqual(420);
  });

  it('kapının tek doğru seçeneği modelden: ışık geçen yığın SPH, geçmeyen YMK, boşlukları eşit', () => {
    const { prompt, options } = concept.data.predict;
    expect(squash(prompt)).toBe(
      'Aynı bilyelerden iki büyük yığın var. İkisinde de her kat en sıkı biçimde dizili ve alttakinin çukurlarına oturuyor. ' +
        'Katlara dik ışık tutunca birinden ışık noktaları geçiyor, öbüründen geçmiyor. Hangisinde daha çok boşluk var?',
    );
    // Sorudaki koşulu sağlayan yapılar: katı sıkı kat olanlar; büyük yığında ışık geçiren ve geçirmeyen.
    const close = (['hmk', 'ymk', 'sph'] as const).filter((structure) => neighbours(structure).filter(([, , z]) => Math.abs(z) < 1e-9).length === 6);
    const open = close.filter((structure) => openShare(structure, 40) > 0);
    const shut = close.filter((structure) => openShare(structure, 40) === 0);
    expect([open, shut]).toEqual([['sph'], ['ymk']]);
    const [through, blocked] = [1 - packing('sph'), 1 - packing('ymk')];
    const right = Math.abs(through - blocked) < 1e-9 ? 'esit' : through > blocked ? 'gecen' : 'gecmeyen';
    expect(options.map(({ id, label }) => [id, label])).toEqual([['gecen', 'Işık noktaları geçen yığında'], ['gecmeyen', 'Işık geçmeyen yığında'], ['esit', 'İkisinde eşit miktarda']]);
    expect(options.filter((option) => option.correct).map(({ id }) => id)).toEqual([right]);
    // Gösteri sonu ışık geçiren yığındır; açıklamalar iki yığının da elle hesaplanan oranını yazar.
    expect(shown).toEqual({ structure: 'sph', layers: 6, cell: false });
    for (const { id, feedback } of options) expect(squash(feedback), id).toContain(`iki yığının da doluluk oranı ${comma(FCC, 2)}`.replace(/^i/, id === 'gecmeyen' ? 'İ' : 'i'));
    expect([row(shown, 'packing'), row({ ...shown, structure: 'ymk' }, 'packing')]).toEqual(['0,74', '0,74']);
  });

  it('kilitli kapının altındaki metin cevabı vermez', () => {
    const locked = [...body, ...concept.data.formulas.map((entry) => entry.note ?? ''), ...concept.cards.sticky.map((entry) => entry.text), ...config.presets.map((preset) => preset.description ?? '')].map(squash);
    for (const text of locked) expect(text).not.toMatch(/eşit|boşluk|aynı doluluk|aynı oran|ikisi de|ikisinin de|ışık geç/iu);
    // 0,74 yalnızca "en sıkı dizilim" için söylenir: YMK ya da SPH adıyla aynı cümlede geçmez.
    for (const sentence of locked.flatMap(sentencesOf)) if (/0,74|%74/.test(sentence)) expect(sentence).not.toMatch(/YMK|SPH|ABAB|ABC/);
    expect([...concept.body.matchAll(/<Canli id="(\w+)"/gu)].map((match) => match[1])).toEqual(['layers']);
    const gate = new Set(concept.data.predict.options.flatMap((option) => (option.misconception ? [option.misconception.id] : [])));
    expect([...gate]).toEqual(['see-through-stack-is-emptier']);
    expect(concept.data.misconceptions.map(({ id }) => id)).toEqual(['bcc-centre-atom-densest', 'same-close-layers-same-behavior', 'see-through-stack-is-emptier']);
    for (const entry of concept.misconceptions) for (const { text } of stringsIn(entry.data)) expect(text).not.toMatch(/eşit|aynı doluluk|ikisinde de|boşluk(?:ları)? aynı/iu);
  });

  it('çekirdeğin her cümlesi, kapının açıklamaları ve görev cümleleri ulaşılabilen her durumda doğrudur', () => {
    type Check = (p: CrystalParams) => boolean;
    const sabit: Check = () => true;
    const close = (a: number, b: number) => Math.abs(a - b) < 1e-9;
    const order = (p: CrystalParams) => sequenceText(p);
    const count = (structure: Structure) => [-1, 0, 1].map((side) => neighbours(structure).filter(([, , z]) => Math.sign(Math.round(z * 1e6)) === side).length).join();
    const same: Check = () => close(packing('ymk'), FCC) && close(packing('sph'), FCC) && comma(FCC, 2) === '0,74';
    const loosePacked: Check = () => close(packing('hmk'), BCC) && comma(BCC, 2) === '0,68';
    const third: Check = () => order({ structure: 'sph', layers: 4, cell: false }) === 'ABAB' && order({ structure: 'ymk', layers: 6, cell: false }) === 'ABCABC';
    const four: Check = () => closePlanes('ymk').length === 4 && closePlanes('sph').length === 1;
    const apart: Check = () => openShare('sph', 6) > 0 && openShare('ymk', 6) === 0 && openShare('ymk', 2) === openShare('sph', 2);
    const noRow: Check = () => closePlanes('hmk').length === 0 && !neighbours('hmk').some(([, , z]) => Math.abs(z) < 1e-9);
    const table: ReadonlyArray<[string, Check]> = [
      ['Alüminyum folyo buruşur ama çatlamaz; magnezyum levha oda sıcaklığında keskin bükülürse çatlar.', sabit],
      ['Atomları aynı sıkı katlara dizilidir.', () => row({ ...shown, structure: 'ymk' }, 'structure').includes('alüminyum') && row(shown, 'structure').includes('magnezyum') && count('ymk') === count('sph')],
      ['Huylarını ayıran nedir?', sabit],
      ['Aynı bilyelerden iki büyük yığın var.', sabit],
      ['İkisinde de her kat en sıkı biçimde dizili ve alttakinin çukurlarına oturuyor.', sabit],
      ['Katlara dik ışık tutunca birinden ışık noktaları geçiyor, öbüründen geçmiyor.', apart],
      ['Hangisinde daha çok boşluk var?', sabit],
      ['Işık, her katta üst üste gelen açıklıktan geçer.', apart],
      ['Öbür yığında açıklıklar yana kayar, yok olmaz: iki yığının da doluluk oranı 0,74.', same],
      ['Işığı kesen, üçüncü katın yeridir; boşluğun miktarı değişmez.', (p) => same(p) && openShare('ymk', 2) > 0 && openShare('ymk', 3) === 0],
      ['İki yığının da doluluk oranı 0,74.', same],
      ['Katlar da aralıkları da aynı: iki yığının da doluluk oranı 0,74.', (p) => same(p) && layerGap('ymk') === layerGap('sph')],
      ['Işık yalnızca üçüncü katın nereye oturduğunu ele verir.', apart],
      ['Metal atomlarını eş, sert bilyeler say.', sabit],
      ['En sıkı dizilen katta her bilyeye altı komşu değer: sıkı kat.', () => count('ymk') === '3,6,3'],
      ['Üstteki kat alttakinin çukurlarına oturur; üstten üç, alttan üç komşu daha gelir.', () => count('ymk') === '3,6,3' && count('sph') === '3,6,3'],
      ["12 komşuyla bilyeler hacmin %74'ünü kaplar: doluluk oranı 0,74.", (p) => same(p) && neighbours('ymk').length === 12 && Math.round(100 * FCC) === 74],
      ['Eş bilyelerle daha sıkısı yoktur.', () => FCC > BCC],
      ['Üçüncü kat iki yere oturabilir.', () => openingsIn('sph', 1, { left: 0, right: ROOT3 - 0.01, top: 0, bottom: 1.99 }).length === 2],
      ['Birincinin tam üstüne oturursa katlar ABAB dizilir: sıkı paket hegzagonal (SPH).', third],
      ['İki katın da açık bıraktığı çukurlara oturursa ABCABC dizilir: yüzey merkezli kübik (YMK).', third],
      ['İki kata bakıp ikisini ayıramazsın; masada şu an {layers} kat var.', (p) => p.layers > 2 || p.structure === 'hmk' || order(p) === order({ ...p, structure: p.structure === 'ymk' ? 'sph' : 'ymk' })],
      ['Hacim merkezli kübik (HMK) yapıda sıkı kat yoktur: aynı kattaki bilyeler birbirine değmez.', (p) => noRow(p) && (p.structure !== 'hmk' || row(p, 'planes') === 'yok')],
      ["Her bilyeye üstte dört, altta dört komşu değer; doluluk oranı 0,68'dir.", (p) => loosePacked(p) && count('hmk') === '4,0,4'],
      ['Oda sıcaklığındaki demir böyledir.', () => row({ ...shown, structure: 'hmk' }, 'structure') === 'HMK (ör. demir)'],
      ['YMK ve SPH metaller çoğunlukla sıkı katlarını kaydırarak şekil değiştirir.', () => closePlanes('ymk').length > 0 && closePlanes('sph').length > 0],
      ["Sıkı katlar YMK'de dört yönde durur, SPH'de tek yönde.", (p) => four(p) && (p.structure === 'hmk' || row(p, 'planes') === (p.structure === 'ymk' ? '4' : '1'))],
      ['Bu yüzden alüminyum ve bakır kolay bükülür, magnezyum oda sıcaklığında çabuk çatlar.', sabit],
      ['Adlar birim hücreden gelir: tekrarlanınca bütün kristali kuran küçük kutu.', sabit],
      ['HMK küpünün ortasında, YMK küpünün yüzlerinde de atom vardır.', sabit],
      ['Çizim bir bilye modelidir; ışık yalnızca katlara dik tutulur.', (p) => lit(p.structure, p.layers, 0, 0) === (row(p, 'open') !== '%0,0')],
      ['n hücreye düşen atom, R atom yarıçapı, V hücrenin hacmi.', sabit],
      ['Atomlar eş ve sert bilyedir.', sabit],
      ['HMK: 8 komşu, doluluk oranı 0,68.', (p) => loosePacked(p) && neighbours('hmk').length === 8],
      ['En sıkı dizilim: 12 komşu, 0,74.', (p) => same(p) && neighbours('sph').length === 12],
      ['Farkı üçüncü kat yaratır: birincinin tam üstündeyse SPH (ABAB), iki katın da açık bıraktığı çukurlardaysa YMK (ABCABC).', third],
      ["Sıkı katlar YMK'de dört yönde, SPH'de tek yönde durur: soğukken alüminyum bükülür, magnezyum çatlar.", four],
      ["Üçüncü katın yeri YMK ile SPH'yi nasıl ayırır?", sabit],
      ['Harflerle yaz.', sabit],
      ['En çok 3 kat kullanarak ışığı bütünüyle kes.', (p) => holds(p, dark) === (p.layers <= 3 && row(p, 'open') === '%0,0')],
      ['en çok 3 kat, ışık yok', sabit],
      ['Tek kat iki çeşit çukur bırakır, ikinci kat birini kapatır.', () => close(openShare('ymk', 1), 1 - Math.PI / (2 * ROOT3)) && openShare('ymk', 2) < openShare('ymk', 1) / 3 && openShare('ymk', 2) > 0],
      ['Üçüncü katın öbürüne oturması gerekir.', () => openShare('ymk', 3) === 0 && openShare('sph', 3) > 0],
      ['Üçüncü kat, ilk iki katın da açık bıraktığı çukurlara oturdu: ABC, yani YMK.', (p) => !holds(p, dark) || (order(p) === 'ABC' && p.structure === 'ymk')],
      ["3, 4 ya da 5 katla, doluluk oranı 0,70'in altındayken ışık geçir.", (p) => holds(p, loose) === (p.layers >= 3 && p.layers <= 5 && row(p, 'packing') < '0,70' && row(p, 'open') !== '%0,0')],
      ['3-5 kat, doluluk < 0,70', sabit],
      ['Doluluk oranı kat sayısına değil, yapıya bağlıdır; tablodan izle.', (p) => valuesOf('layers').every((layers) => row({ ...p, layers: layers as number }, 'packing') === row(p, 'packing'))],
      ["HMK: aynı kattaki bilyeler değmiyor, doluluk oranı 0,68'de kalıyor.", (p) => !holds(p, loose) || (p.structure === 'hmk' && row(p, 'packing') === '0,68')],
    ];
    const { predict } = concept.data;
    const core = [
      ...sentencesOf(concept.data.hook), ...sentencesOf(predict.prompt), ...predict.options.flatMap((option) => sentencesOf(option.feedback)),
      ...body.flatMap(sentencesOf),
      ...concept.data.formulas.filter((entry) => !entry.depth).flatMap((entry) => sentencesOf(entry.note ?? '')),
      ...concept.cards.sticky.flatMap((entry) => sentencesOf(entry.text)), ...sentencesOf(concept.cards.selfExplainPrompt),
      ...config.challenges.flatMap((challenge) => [challenge.goal, challenge.short ?? '', challenge.hint, challenge.success].flatMap(sentencesOf)),
    ];
    const checks = new Map(table);
    expect(core.filter((sentence) => !checks.has(sentence))).toEqual([]);
    expect([...checks.keys()].filter((sentence) => !core.includes(sentence))).toEqual([]);
    expect(states).toHaveLength(3 * 6 * 2);
    const wrong = states.flatMap((state) => table.filter(([, check]) => !check(state)).map(([sentence]) => `${sentence} ${JSON.stringify(state)}`));
    expect(wrong.slice(0, 5)).toEqual([]);
  });

  it('görevler: tamamlayan durumlar sayılı; açılış, gösteri sonu, tek dokunuş ve hazır ayar tamamlamaz', () => {
    const done = (challenge: Challenge) => states.filter((p) => !p.cell && holds(p, challenge)).map((p) => `${p.structure} ${p.layers}`);
    // Yapı ve kat sayısı ayrık seçimlerdir: ilk görevin tek, ikincinin üç çözümü vardır; hedefler ekranda görünür.
    expect(done(dark)).toEqual(['ymk 3']);
    expect(done(loose)).toEqual(['hmk 3', 'hmk 4', 'hmk 5']);
    for (const challenge of config.challenges) expect(states.filter((p) => p.cell && holds(p, challenge))).toHaveLength(done(challenge).length);
    for (const start of [defaults, shown])
      for (const challenge of config.challenges) {
        expect(holds(start, challenge)).toBe(false);
        for (const id of controls) for (const value of valuesOf(id as keyof CrystalParams)) expect(holds(parseCrystalParams(sim.normalize({ [id]: value }, { ...start })), challenge), `${challenge.id} ${id} ${value}`).toBe(false);
      }
    for (const preset of config.presets) for (const state of states) for (const challenge of config.challenges) expect(holds(parseCrystalParams(sim.normalize(preset.values, { ...state })), challenge), `${preset.id} ${challenge.id}`).toBe(false);
    expect(config.challenges.map(({ unlocks }) => unlocks)).toEqual(['magnezyum-parca', 'kor-celik']);
  });

  it('hazır ayarlar: üç metal, yapısı ve iki katıyla; açıklamalar modelden, birim hücre anahtarına dokunmaz', () => {
    const NAMES = { hmk: 'HMK', ymk: 'YMK', sph: 'SPH' } as const;
    expect(config.presets.map(({ values }) => values)).toEqual((['hmk', 'ymk', 'sph'] as const).map((structure) => ({ structure, layers: 2 })));
    for (const preset of config.presets) {
      const p = parseCrystalParams(sim.normalize(preset.values, { ...shown, cell: true }));
      expect(p.cell).toBe(true);
      const metal = /\(ör\. (\p{L}+)\)/u.exec(row(p, 'structure'))![1]!;
      expect(squash(preset.label).toLocaleLowerCase('tr')).toBe(`${metal}: ${NAMES[p.structure]}, 2 kat`.toLocaleLowerCase('tr'));
    }
    const [iron, aluminium, magnesium] = config.presets.map((preset) => squash(preset.description!));
    expect(iron).toBe(`Oda sıcaklığındaki demir: doluluk oranı ${comma(BCC, 2)}.`);
    expect(aluminium).toBe('İki kat, magnezyumunkiyle aynı görünür; farkı üçüncü kat gösterir.');
    expect(magnesium).toBe('İki kat, alüminyumunkiyle aynı görünür; farkı üçüncü kat gösterir.');
    expect([openShare('ymk', 2) === openShare('sph', 2), openShare('ymk', 3) === openShare('sph', 3)]).toEqual([true, false]);
  });

  it('quiz maddeleri modelden: doğru seçenekler, harfleri ve açıklamaları', () => {
    const quiz = concept.cards.quiz.map((item) => {
      if (item.type !== 'choice') throw new Error(`${item.id} seçmeli olmalı`);
      return { ...item, labels: item.options.map((option) => squash(option.label)), right: squash(item.options.find((option) => option.id === item.correct)!.label), why: squash(item.explanation) };
    });
    const [q1, q2, q3] = quiz as [(typeof quiz)[0], (typeof quiz)[0], (typeof quiz)[0]];
    expect(quiz.map((item) => item.correct)).toEqual(['c', 'a', 'b']);
    // 1: 912 °C'de ölçülen yarıçaplarla bir atoma düşen hacim: HMK a³/2, YMK a³/4.
    const [cold, hot] = [((4 * 0.12584) / ROOT3) ** 3 / 2, (2 * Math.SQRT2 * 0.12894) ** 3 / 4];
    const length = Math.cbrt(hot / cold) - 1;
    expect(q1.labels).toEqual(['Uzar', 'Aynı kalır', 'Kısalır']);
    expect(q1.right).toBe(length < 0 ? 'Kısalır' : 'Uzar');
    expect(squash(q1.prompt)).toBe("Demir ısıtılırken 912 °C'de HMK'den YMK'ye geçer. Bir demir telin boyu tam bu geçişte nasıl değişir?");
    expect(q1.why).toBe(`YMK daha dolu dizilir: aynı atomlar daha az yer kaplar. Atom yarıçapı da biraz büyüdüğü için kısalma küçüktür: 1 m telde yaklaşık ${Math.round(-1000 * length)} mm.`);
    expect([packing('ymk') > packing('hmk'), 0.12894 > 0.12584, (100 * (hot / cold - 1)).toFixed(1)]).toEqual([true, true, '-1.2']);
    // 2: çekmede kayabilen sıkı katlar: normali çekmeye ne koşut ne dik olanlar. Katlara eğik çekilse SPH de uzardı, doğru seçenek kalmazdı.
    const slides = (structure: Structure, [a, b, c]: Vector) => closePlanes(structure).filter(([x, y, z]) => Math.abs(a * x + b * y + c * z) > 0.01 && Math.abs(a * x + b * y + c * z) < 0.99).length;
    const [square, slanted]: [Vector, Vector] = [[0, 0, 1], [0.6, 0, 0.8]];
    expect([slides('ymk', square), slides('sph', square), slides('sph', slanted)]).toEqual([3, 0, 1]);
    const pull = slides('sph', square) === 0 ? 'dik' : 'eğik';
    expect(squash(q2.prompt)).toBe(
      `İki çubuk da tek parça kristal; birinin katları ABAB, öbürününki ABCABC dizili. İkisi de katlarına ${pull} çekiliyor; ${pull} çekilen kat kaymaz. ` +
        'Hangisi yine de sıkı kat kaydırarak uzayabilir?',
    );
    expect(q2.labels).toEqual(['ABCABC dizili olan', 'ABAB dizili olan', 'İkisi de uzayamaz']);
    expect(q2.right).toBe(slides('ymk', square) > 0 && slides('sph', square) === 0 ? 'ABCABC dizili olan' : 'İkisi de uzayamaz');
    expect(q2.why).toBe("YMK'de sıkı katlar üç yönde daha durur ve çekmeye eğiktir; onlar kayar. SPH'de sıkı katların başka yönü yoktur.");
    // 3: hiçbir eş bilye yığını en sıkı dizilimden az boşluklu olamaz. Işığı bilyeler kesmelidir: dip saydamdır, bilyeler değildir.
    const least = Math.round(100 * (1 - FCC));
    expect(squash(q3.prompt)).toBe('Dibi saydam bir kovaya eş çelik bilyeleri gelişigüzel doldurdun. Alttan tuttuğun ışık üstten hiç görünmüyor. Kovanın ne kadarı boştur?');
    expect(q3.why).toBe(`En sıkı dizilimde bile hacmin %${least}'sı boştur; gelişigüzel dökülende boşluk daha çoktur. Işığın kesilmesi, düz bir yol kalmadığını söyler.`);
    expect(q3.labels.filter((label) => Number(/%(\d+)/.exec(label)![1]) > least)).toEqual([q3.right]);
    expect(q3.right).toBe('Yaklaşık %40');
    for (const item of quiz) {
      const longest = Math.max(...item.labels.filter((label) => label !== item.right).map((label) => label.length));
      expect(item.right.length, item.id).toBeLessThanOrEqual(longest + 2);
      for (const text of [...body, ...concept.cards.sticky.map((entry) => entry.text)]) expect(squash(text)).not.toContain(item.right);
    }
    expect(quiz.map((item) => item.misconception?.id)).toEqual(['bcc-centre-atom-densest', 'same-close-layers-same-behavior', 'see-through-stack-is-emptier']);
  });

  it('formüller: doluluk oranı, kafes kenarı ve yoğunluk; türetimin sayıları modelle ve elle hesapla tutar', () => {
    const { formulas, derivation } = concept.data;
    expect(formulas.map(({ id, latex, depth }) => [id, latex, depth])).toEqual([
      ['doluluk', '\\text{doluluk oranı} = \\frac{n \\cdot \\frac{4}{3}\\pi R^3}{V}', false],
      ['kenar', '\\begin{aligned} \\text{HMK:}\\quad a &= \\frac{4R}{\\sqrt{3}} \\\\ \\text{YMK:}\\quad a &= 2\\sqrt{2}\\,R \\end{aligned}', true],
      ['yogunluk', '\\rho = \\frac{n\\,M}{V\\,N_A}', true],
    ]);
    // Formülün kendisi: n · (4/3)πR³ / V, iki küpte de katlardan bulunan oranı verir.
    expect([BCC, FCC].map((ratio) => ratio.toFixed(12))).toEqual([packing('hmk').toFixed(12), packing('ymk').toFixed(12)]);
    const texts = derivation.map((step) => squash(step.text));
    expect(derivation.map(({ latex }) => latex)).toEqual([
      '4R = a\\sqrt{3}', 'n = 8 \\cdot \\tfrac{1}{8} + 1 = 2', '4R = a\\sqrt{2}, \\quad n = 8 \\cdot \\tfrac{1}{8} + 6 \\cdot \\tfrac{1}{2} = 4',
      'V_1 = 2\\sqrt{3}\\,R^2 \\cdot 2R\\sqrt{\\tfrac{2}{3}} = 4\\sqrt{2}\\,R^3',
    ]);
    expect(texts[0]).toContain(`Buradan a = ${comma(4 / ROOT3, 2)}R çıkar; 2R'den büyük olduğu için komşu köşeler değmez.`);
    expect(texts[1]).toContain(`Doluluk oranı 2 × (4/3)πR³ / a³ = ${comma(BCC, 2)}.`);
    expect(texts[2]).toContain(`a = ${comma(2 * Math.SQRT2, 2)}R olunca doluluk oranı 4 × (4/3)πR³ / a³ = ${comma(FCC, 2)}.`);
    expect(texts[3]).toContain(`katların aralığı (${comma(layerGap('ymk'), 2)}R). (4/3)πR³ / V1 yine ${comma(BALL / (4 * Math.SQRT2), 2)} verir.`);
    expect(2 * ROOT3 * 2 * Math.sqrt(2 / 3)).toBeCloseTo(4 * Math.SQRT2, 12);
  });

  it('tekrar kartlarının cevapları tam metinleriyle modelden', () => {
    const cards = concept.cards.flashcards.map(({ front, back }) => [squash(front), squash(back)]);
    expect([8, 12]).toEqual([neighbours('hmk').length, neighbours('ymk').length]);
    expect(cards).toEqual([
      ["HMK'de ve en sıkı dizilimde bir atomun komşu (koordinasyon) sayısı kaçtır?", "HMK'de 8: üstte 4, altta 4. En sıkı dizilimde 12: aynı katta 6, üstte 3, altta 3."],
      ["YMK ile SPH'nin kat dizisi (istif sırası) nerede ayrılır?", "Üçüncü katta. SPH'de birinci katın tam üstüne oturur: ABAB. YMK'de iki katın da açık bıraktığı çukurlara oturur: ABCABC."],
      ["HMK'nin ve en sıkı dizilimin doluluk oranı (atomik dolgu faktörü) kaçtır?", `HMK'de ${comma(BCC, 2)}; en sıkı dizilimde ${comma(FCC, 2)}.`],
      ['Alüminyum kolay bükülürken magnezyum oda sıcaklığında neden çabuk çatlar?', 'İkisi de sıkı katlarını kaydırarak şekil değiştirir. Bu katlar YMK alüminyumda dört yönde, SPH magnezyumda tek yönde durur.'],
    ]);
    expect(concept.cards.sticky.map(({ text }) => squash(text))[0]).toBe('HMK: 8 komşu, doluluk oranı 0,68. En sıkı dizilim: 12 komşu, 0,74.');
  });

  it('çözümlü örnek elle hesapla ve modelle tutar: alüminyum 2,71 g/cm³', () => {
    const { intro, steps } = concept.data.worked;
    expect(squash(intro)).toBe("Alüminyum YMK'dir. Atom yarıçapı R = 0,143 nm, mol kütlesi M = 26,98 g/mol. Yoğunluğunu bul.");
    const edge = Number((2.828 * 0.143).toFixed(4));
    const volume = Number((edge ** 3 * 1e23 * 1e-21).toFixed(3));
    const mass = Number(((4 * 26.98 * 1e22) / 6.022e23).toFixed(3));
    const texts = steps.map((step) => squash(step.text));
    expect(texts[0]).toBe(`2,828 × 0,143 nm = ${comma(edge, 4)} nm. Atomlar yüz köşegeninde değer.`);
    expect(texts[1]).toBe(`(${comma(edge, 4)} nm)³ = ${comma(volume / 100, 5)} nm³ = ${comma(volume, 3)} × 10⁻²³ cm³`);
    expect(texts[2]).toBe(`YMK'nin küpüne 4 atom düşer: 4 × 26,98 g / (6,022 × 10²³) = ${comma(mass, 3)} × 10⁻²² g`);
    expect(texts[3]).toBe(`${comma(mass, 3)} × 10⁻²² g / (${comma(volume, 3)} × 10⁻²³ cm³) = ${comma((10 * mass) / volume, 2)} g/cm³. Ölçülen değer 2,70 g/cm³'tür.`);
    expect(steps.map(({ latex }) => latex)).toEqual(['a = 2\\sqrt{2}\\,R', undefined, undefined, '\\rho = \\frac{n\\,M}{V\\,N_A}']);
    expect(squash(formatById(crystalSim, crystalSim.solve({ structure: 'ymk' }), 'density'))).toBe('2,71 g/cm³');
  });

  it('"Sıra sende" cevapları elle hesapla tutar: demirin kafes kenarı 0,286 nm, yoğunluğu 7,90 g/cm³', () => {
    const { prompt, given, fields } = concept.data.worked.faded;
    expect(given).toEqual({ structure: 'hmk' });
    expect(squash(prompt)).toBe("Demir oda sıcaklığında HMK'dir. Atom yarıçapı 0,124 nm, mol kütlesi 55,85 g/mol. Kafes kenarını ve yoğunluğunu bul.");
    const edge = (4 * 0.124) / 1.732;
    const density = (2 * 55.85) / 6.022e23 / (edge ** 3 * 1e-21);
    expect([comma(edge, 3), comma(density, 2)]).toEqual(['0,286', '7,90']);
    const solved = sim.solve(given as SimParams);
    expect(fields.map((field) => [field.id, squash(field.label), field.unit, squash(formatById(sim, solved, quantityOf(field)))])).toEqual([
      ['kenar', 'Kafes kenarı a', 'nm', `${comma(edge, 3)} nm`],
      ['yogunluk', 'Yoğunluk ρ', 'g/cm³', `${comma(density, 2)} g/cm³`],
    ]);
    expect(fields.map((field) => squash(field.hint))).toEqual(["HMK'de atomlar hacim köşegeninde değer: 4R'yi 1,732'ye böl.", "HMK'nin küpüne 2 atom düşer. 1 nm³ = 10⁻²¹ cm³."]);
  });

  it('yanılgı, gerçek dünya ve sınır kartlarının sayıları ve yön sözcükleri', () => {
    const card = (id: string) => concept.misconceptions.find((entry) => entry.id === id)!.data;
    const centre = card('bcc-centre-atom-densest');
    expect(squash(centre.whyWrong)).toContain(`Küpün kenarı ${comma(4 / ROOT3, 2)}R'dir, oysa değen iki atomun merkezleri 2R uzaklıktadır: komşu köşeler değmez.`);
    expect(squash(centre.whyWrong)).toContain('yalnızca sekiz köşe değer; en sıkı dizilimde 12 komşu değer');
    expect(squash(centre.correct)).toContain(`doluluk oranı ${comma(BCC, 2)}'dir, en sıkı dizilimde ${comma(FCC, 2)}`);
    // Her sıkı katta altı komşu, üç doğrultu demektir.
    const systems = (structure: Structure) => closePlanes(structure).length * 3;
    expect(squash(card('same-close-layers-same-behavior').correct)).toContain(`YMK'de dört yön, ${systems('ymk')} kayma sistemi vardır; SPH'de tek yön, ${systems('sph')} kayma sistemi`);
    expect(squash(card('same-close-layers-same-behavior').whyWrong)).toContain('ABCABC dizisinde onlara eğik üç kat ailesi daha sıkı kattır');
    const { applications, breaks, assumptions } = concept.data;
    // En büyük çukur: YMK'de sekizyüzlü (a/2 − R), HMK'de dörtyüzlü (a√5/4 − R).
    const holes = [Math.SQRT2 - 1, ((4 / ROOT3) * Math.sqrt(5)) / 4 - 1] as const;
    const [fuller, looser] = packing('ymk') > packing('hmk') ? ['YMK olan östenit', 'HMK olan ferritten'] : ['HMK olan ferrit', 'YMK olan östenitten'];
    expect(holes[0]).toBeGreaterThan(holes[1]);
    expect(squash(applications.find(({ id }) => id === 'kor-celik')!.description)).toBe(
      `${fuller}, ${looser} daha doludur; yine de çok daha fazla karbon çözer. Boşluğu daha azdır ama çukurları daha büyüktür: ` +
        `en büyüğüne yarıçapı ${comma(holes[0], 2)}R olan bir bilye sığar, HMK'ninkine ${comma(holes[1], 2)}R.`,
    );
    expect(applications.map(({ id, verdict }) => [id, verdict])).toEqual([['magnezyum-parca', 'genuine'], ['kor-celik', 'genuine'], ['titanyum', 'partial'], ['kar-tanesi', 'misattributed']]);
    expect(assumptions.map(squash)[1]).toBe(`SPH'de altıgen prizmanın yüksekliği kenarının ${comma(layerGap('sph'), 3)} katıdır: her bilyeye 12 komşu tam değer`);
    expect(squash(breaks[0]!.why)).toBe("Altıgen prizmanın yüksekliği magnezyumda kenarının 1,62 katıdır; modele yakındır. Çinkoda 1,86 katıdır: katların arası açılır, aynı kattaki 6 komşu öbür 6'dan daha yakın kalır.");
    // Modelin oranı 1,633: magnezyum yüzde birin içindedir (hazır ayar geçerlilik koşulunu sağlar), çinko yüzde ondan çok sapar.
    const off = (ratio: number) => Math.abs(ratio / layerGap('sph') - 1);
    expect([off(1.62) < 0.01, off(1.86) > 0.1]).toEqual([true, true]);
    // Çinkoda öbür kattaki komşular (kenar a = 1): √(1/3 + (1,86/2)²) > 1.
    expect(Math.hypot(1 / ROOT3, 1.86 / 2)).toBeGreaterThan(1.05);
  });

  it('"Nerede bozulur?": eğik bakışta SPH de kararır, YMK\'den yalnızca bilye sıraları boyunca ışık geçer', () => {
    const around = Array.from({ length: 24 }, (_, i) => 15 * i);
    /** Altı katlı SPH'yi hangi yana eğilirse eğilsin karartan en küçük tam derece */
    const limit = [1, 2, 3, 4, 5, 6, 7, 8].find((tilt) => !around.some((azimuth) => lit('sph', 6, tilt, azimuth)));
    const leans = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50];
    const through = leans.flatMap((tilt) => around.filter((azimuth) => lit('ymk', 6, tilt, azimuth)));
    expect(through.length).toBeLessThan(0.05 * leans.length * around.length);
    // Bilye sırası: bir bilyeden üsttekine giden doğru. YMK'de düz sürer, SPH'de kırılır.
    const along = (structure: Structure) =>
      neighbours(structure).filter(([, , z]) => z > 0.1).map(([x, y, z]) => lit(structure, 6, (Math.atan2(Math.hypot(x, y), z) * 180) / Math.PI, (Math.atan2(y, x) * 180) / Math.PI));
    expect([along('ymk'), along('sph')]).toEqual([[true, true, true], [false, false, false]]);
    // "Çok ince": üç sıranın arasına yarıçapı 0,06R olan bir ışın sığar (masadaki noktaya 0,15R).
    expect((ROOT3 * ROOT3 * 2) / (4 * ((ROOT3 * layerGap('ymk')) / 2)) - 1).toBeCloseTo(0.06, 2);
    const { condition, why } = concept.data.breaks[2]!;
    expect([condition, squash(why)]).toEqual([
      'Katlara dik bakılmazsa',
      `Işık noktaları katlara dik bakışa bağlıdır: altı katlı SPH yığını ${limit}° eğilince kararır. Aynı yükseklikteki YMK hemen her yönden karanlıktır; ` +
        'yalnızca bilye sıraları boyunca bakınca çok ince ışık noktaları geçirir.',
    ]);
  });
});
