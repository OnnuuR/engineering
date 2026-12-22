import { describe, expect, it } from 'vitest';
import {
  BUDGET,
  READING,
  checkBudget,
  countLatexWords,
  countMdxWords,
  countWords,
  readingTime,
  type CardsForTiming,
  type ConceptForTiming,
  type PageForTiming,
  type ReadingTime,
} from '@/lib/content/reading-time';

/** n sözcüklük metin ("söz söz söz …"). */
const words = (n: number) => Array(n).fill('söz').join(' ');

/** Her metni tek sözcük, sabit maliyetli öğesi en az olan sayfa: süreler elle izlenebilsin. */
function concept(overrides: Partial<ConceptForTiming> = {}): ConceptForTiming {
  return {
    hook: 'kanca',
    predict: {
      prompt: 'soru',
      options: [
        { label: 'a', feedback: 'kısa' },
        { label: 'b', feedback: 'daha uzun geri bildirim' },
      ],
    },
    formulas: [{ id: 'f1', label: 'etiket', latex: 'p = \\rho g h' }],
    assumptions: ['varsayım'],
    derivation: [{ title: 'adım', text: 'metin' }],
    breaks: [{ condition: 'koşul', why: 'neden' }],
    applications: [{ id: 'baraj', title: 'Baraj', description: 'açıklama' }],
    worked: {
      intro: 'giriş',
      steps: [{ title: 'başlık', text: 'metin' }],
      faded: { prompt: 'soru', fields: [{ label: 'alan' }] },
    },
    ...overrides,
  };
}

function cards(overrides: Partial<CardsForTiming> = {}): CardsForTiming {
  return {
    sticky: [{ text: 'veri' }],
    quiz: [{ id: 'q1', type: 'choice', prompt: 'soru', options: [{ label: 'a' }], explanation: 'çünkü' }],
    selfExplainPrompt: 'yaz',
    ...overrides,
  };
}

function page(overrides: Partial<PageForTiming> = {}): PageForTiming {
  return {
    concept: concept(),
    body: 'gövde',
    cards: cards(),
    misconceptions: [{ id: 'y1', title: 'başlık', claim: 'iddia', whyWrong: 'neden', correct: 'doğrusu' }],
    ...overrides,
  };
}

const contributor = (time: ReadingTime, id: string) =>
  [...time.core.contributors, ...time.depth.contributors].find((c) => c.id === id);
const layerOf = (time: ReadingTime, id: string) =>
  time.core.contributors.some((c) => c.id === id) ? 'core' : time.depth.contributors.some((c) => c.id === id) ? 'depth' : null;

/** Dakikada 160 sözcük: sözcük başına 0,375 s. */
const read = (n: number) => (n * 60) / READING.wordsPerMinute;

describe('sözcük sayımı', () => {
  it('sözcük, harf ya da rakam taşıyan boşlukla ayrılmış parçadır', () => {
    expect(countWords('Su tabanı 117,72 kN ile iter.')).toBe(6);
    expect(countWords("ρgh = 1000 × 9,81 × 6 ≈ 59 kPa'dır")).toBe(6);
    // Yalnızca işleç olan parçalar sözcük değildir.
    expect(countWords('= × ≈ − → ( ) ; —')).toBe(0);
    expect(countWords('  ')).toBe(0);
    // Şemanın bölünmez boşlukla bağladığı değer ve birim de iki sözcüktür.
    expect(countWords('58,86\u202fkPa ve Ma\u00a0≈\u00a00,44')).toBe(5);
  });

  it('canlı değer, bitişik yazılsa da tek sözcüktür', () => {
    expect(countWords('F = {{force}}.')).toBe(2);
    expect(countWords('({{a1}} × {{h1}})')).toBe(2);
    expect(countWords('{{a}}/{{b}}')).toBe(2);
    expect(countMdxWords('Sıvı yüksekliği <Canli id="h" />, basınç <Canli id="pBottom" />.')).toBe(5);
  });

  it('formül ve satır içi matematik sözcük değildir; \\text{…} içindekiler sözcüktür', () => {
    expect(countLatexWords('\\st{p} + \\dy{\\tfrac{1}{2}\\rho v^2} + \\el{\\rho g z} = \\text{sabit}')).toBe(1);
    expect(countLatexWords('p_{\\text{gösterge}} = p - p_{\\text{atm}}')).toBe(2);
    expect(countLatexWords('\\text{toplam {iç} basınç}')).toBe(3);
    expect(countLatexWords('\\textstyle p = \\rho g h')).toBe(0);
    expect(countLatexWords(undefined)).toBe(0);
    expect(countMdxWords('Bu yüzden hız artar: $A_1 v_1 = A_2 v_2$.')).toBe(4);
    expect(countMdxWords('Statik basınç ($p$) ve $\\text{dinamik basınç}$ toplamı.')).toBe(6);
    expect(countMdxWords('Blok:\n\n$$\np = \\rho g h\n$$\n\nson')).toBe(2);
  });

  it('gövdede bağlantının yalnızca metni, bileşenin yalnızca içeriği sayılır', () => {
    expect(countMdxWords('Bkz. [Çengel kitabı](https://ornek.com/bolum-3) ve **kalın** yazı.')).toBe(6);
    expect(countMdxWords("import X from './x';\n\n{/* yazar notu, sayılmaz */}\n<Not tur=\"uyari\">iki sözcük</Not>")).toBe(2);
    // Öznitelik değerindeki `>` etiketi bitirmez; öznitelikler sözcük değildir.
    expect(countMdxWords('<Figure src="a>b" alt="çok uzun alt metin" />Sonra')).toBe(1);
    expect(countMdxWords("<Not tur='a>b' veri={x > 1}>içerik</Not>")).toBe(1);
    // JSX ifadesi sözcük değildir.
    expect(countMdxWords('{props.title} ifade')).toBe(1);
  });

  it('içerik taşıyan <Canli>…</Canli> de tek sözcüktür; kaçışlı dolar matematik başlatmaz', () => {
    expect(countMdxWords('<Canli id="p1"></Canli> kPa')).toBe(2);
    expect(countMdxWords('<Canli id="p1">58,86 kPa</Canli> tabanda')).toBe(2);
    expect(countMdxWords('Kaçış \\$5 ile $x$ değer.')).toBe(4);
    expect(countMdxWords('Fiyat \\$5 ve \\$6.')).toBe(4);
  });

  it('canlı değere bitişik harfler ayrı sözcüktür', () => {
    expect(countWords('{{h}}m derinlikte')).toBe(3);
  });
});

describe('süre hesabı', () => {
  it('her katman ham saniyeyi, yukarı yuvarlanmış dakikayı ve katkıları verir', () => {
    const time = readingTime(page());
    for (const layer of [time.core, time.depth]) {
      const sum = layer.contributors.reduce((total, c) => total + c.seconds, 0);
      expect(layer.seconds).toBeCloseTo(sum, 9);
      expect(layer.minutes).toBe(Math.ceil(layer.seconds / 60));
      for (const c of layer.contributors) expect(c.seconds).toBeCloseTo(c.reading + c.fixed, 9);
    }
    expect(time.core.contributors.map((c) => c.id)).toEqual([
      'hook',
      'gate',
      'body',
      'formula:f1',
      'quiz:q1',
      'self-explain',
      'sticky',
    ]);
    expect(time.depth.contributors.map((c) => c.id)).toEqual([
      'misconception:y1',
      'application:baraj',
      'worked',
      'faded',
      'derivation',
      'assumptions',
      'breaks',
    ]);
  });

  it('dakika yukarı yuvarlanır: 480 s 8 dk, 480,375 s 9 dk', () => {
    // Sabit kısım: kapı 15 + gösteri 2, formül 10, quiz 15, yazma alanı 30 = 72 s. Kalan 408 s, 1088 sözcüktür.
    const withDemo = (body: string) => page({ body, concept: concept({ sim: { demo: { durationMs: 2000 }, challenges: [] } }) });
    const base = readingTime(withDemo('gövde'));
    const fixed = base.core.contributors.reduce((total, c) => total + c.fixed, 0);
    expect(fixed).toBe(72);
    const body = words(1088 - (base.core.words - 1));
    expect(readingTime(withDemo(body)).core).toMatchObject({ seconds: 480, minutes: 8 });
    expect(readingTime(withDemo(`${body} bir`)).core).toMatchObject({ seconds: 480.375, minutes: 9 });
  });

  it('tahmin kapısı: soru, seçenekler ve en uzun geri bildirim; 15 s ve gösterinin süresi', () => {
    const time = readingTime(page({ concept: concept({ sim: { demo: { durationMs: 2600 }, challenges: [] } }) }));
    // soru 1 + etiketler 2 + en uzun geri bildirim 4 (kısa olan sayılmaz)
    expect(contributor(time, 'gate')).toMatchObject({ words: 7, fixed: READING.gate + 2.6, seconds: read(7) + 17.6 });
  });

  it('görev: kısa etiket, hedef, tahmin sorusu (açıklaması bir kez) ve başarı metni; 60 s, sorusu varsa +15 s', () => {
    const time = readingTime(
      page({
        concept: concept({
          sim: {
            challenges: [
              { id: 'yalin', goal: 'hedef cümlesi', success: 'oldu' },
              {
                id: 'sorulu',
                short: 'F/W ≥ 6',
                goal: 'hedef',
                ask: { prompt: 'önce tahmin et', options: [{ label: 'bir' }, { label: 'iki kat' }], explanation: 'çünkü böyle' },
                success: 'oldu',
              },
            ],
          },
        }),
      }),
    );
    expect(contributor(time, 'task:yalin')).toMatchObject({ words: 3, fixed: 60, seconds: read(3) + 60 });
    // kısa 2 + hedef 1 + soru 3 + seçenekler 3 + açıklama 2 + başarı 1
    expect(contributor(time, 'task:sorulu')).toMatchObject({ words: 12, fixed: 75, seconds: read(12) + 75 });
    expect(layerOf(time, 'task:sorulu')).toBe('core');
  });

  it('sınıflandırma: sorular bir kez, her örnek doğru cevaplarının gerekçeleriyle ve tek seçimin 15 saniyesiyle sayılır', () => {
    // Payı kapının ve seçmeli quizin payıdır; görevin 60 saniyesi değil (simülasyonda aranacak bir ayar yok).
    expect(READING.classifyItem).toBe(READING.quizChoice);
    expect(READING.classifyItem).toBe(READING.gate);
    const item = {
      id: 'top',
      title: words(2),
      claim: words(10),
      places: ['bir', 'iki söz'],
      between: words(3),
      stops: ['akis', 'enerji'],
      // Üçüncü gerekçe yalnızca yanlış seçimde görünür: sayılmaz.
      reasons: { akis: words(4), enerji: words(6), neden: words(50) },
      why: words(20),
    };
    const time = readingTime(
      page({
        concept: concept({
          classify: {
            before: words(5),
            after: words(4),
            criteria: [{ title: words(2), question: words(8) }, { title: words(3), question: words(7) }],
            items: [item, { ...item, id: 'kapak', stops: [] }],
          },
        }),
      }),
    );
    expect(contributor(time, 'classify')).toMatchObject({ words: 29, fixed: 0, seconds: read(29) });
    expect(contributor(time, 'classify:top')).toMatchObject({ words: 48, fixed: 15, seconds: read(48) + 15 });
    // Bütün sorulardan geçen örnekte gerekçe yazılmaz, yalnızca ortak açıklama okunur.
    expect(contributor(time, 'classify:kapak')).toMatchObject({ words: 38, fixed: 15 });
    expect(layerOf(time, 'classify:top')).toBe('core');
    expect(contributor(readingTime(page()), 'classify')).toBeUndefined();
  });

  it('quiz: soru, seçenekler ve açıklama; çoktan seçmeli 15 s, sayısal 40 s', () => {
    const time = readingTime(
      page({
        cards: cards({
          quiz: [
            { id: 'q1', type: 'choice', prompt: 'hangisi doğru', options: [{ label: 'a' }, { label: 'b' }], explanation: 'çünkü' },
            { id: 'q2', type: 'numeric', prompt: 'A₁/A₂ = {{areaRatio}} iken kaç kat?', explanation: 'kare' },
          ],
        }),
      }),
    );
    expect(contributor(time, 'quiz:q1')).toMatchObject({ words: 5, fixed: READING.quizChoice });
    expect(contributor(time, 'quiz:q2')).toMatchObject({ words: 6, fixed: READING.quizNumeric });
  });

  it('kendi kelimelerinle yazma alanı 30 s; akılda kalsın ve açılış yalnızca okunur', () => {
    const time = readingTime(page({ cards: cards({ selfExplainPrompt: 'Bir cümleyle yaz.', sticky: [{ text: 'bir iki' }, { text: 'üç' }] }) }));
    expect(contributor(time, 'self-explain')).toMatchObject({ words: 3, fixed: READING.selfExplain });
    expect(contributor(time, 'sticky')).toMatchObject({ words: 3, fixed: 0 });
    expect(contributor(time, 'hook')).toMatchObject({ words: 1, fixed: 0 });
  });

  it('formül: ilk formül her zaman çekirdektedir, öbürü `depth: true` ise derinleşe geçer; ikisi de 10 s', () => {
    const formulas = [
      { id: 'ana', label: 'Ana bağıntı', latex: 'p = \\text{sabit}', note: 'not burada', depth: true },
      { id: 'ikinci', label: 'İkinci', latex: 'q', depth: false },
      { id: 'yuk', label: 'Yük biçimi', latex: 'H', note: 'metre' },
      { id: 'durma', label: 'Durma basıncı', latex: 'p_0', depth: true },
    ];
    const time = readingTime(page({ concept: concept({ formulas }) }));
    expect(layerOf(time, 'formula:ana')).toBe('core');
    expect(layerOf(time, 'formula:ikinci')).toBe('core');
    expect(layerOf(time, 'formula:yuk')).toBe('core');
    expect(layerOf(time, 'formula:durma')).toBe('depth');
    // etiket 2 + not 2 + \text 1
    expect(contributor(time, 'formula:ana')).toMatchObject({ words: 5, fixed: READING.coreFormula });
    expect(contributor(time, 'formula:durma')).toMatchObject({ words: 2, fixed: READING.depthFormula });
    // Derinleş formülleri kapıda türetimden hemen önce durur.
    const ids = time.depth.contributors.map((c) => c.id);
    expect(ids.indexOf('formula:durma')).toBe(ids.indexOf('derivation') - 1);
  });

  it('derinleş: yanılgı kartları kaynaksız, gerçek dünya kartları başlık ve açıklamayla sayılır', () => {
    const time = readingTime(
      page({ misconceptions: [{ id: 'y', title: 'Eşit geçiş', claim: 'üstten giden', whyWrong: 'zorunluluk yok', correct: 'saptırır' }] }),
    );
    expect(contributor(time, 'misconception:y')).toMatchObject({ words: 7, fixed: 0 });
    expect(contributor(time, 'application:baraj')).toMatchObject({ words: 2, fixed: 0 });
  });

  it('derinleş: formüllü örnek adımı ve her türetim adımı 10 s, "Sıra sende" alanı 60 s', () => {
    const time = readingTime(
      page({
        concept: concept({
          derivation: [
            { title: 'denge', latex: 'dp = -\\rho g\\, dz', text: 'dilim' },
            { title: 'integre et', text: 'doğrusal' },
          ],
          worked: {
            intro: 'şu anki değerlerle',
            steps: [
              { title: 'Verilenler', text: 'ρ = {{rho}}' },
              { title: 'Basınç', latex: 'p_{\\text{gösterge}} = \\rho g h', text: 'p = {{pBottom}}' },
            ],
            faded: { prompt: 'kendin çöz', fields: [{ label: 'kuvvet F' }, { label: 'ağırlık W' }] },
          },
        }),
      }),
    );
    expect(contributor(time, 'derivation')).toMatchObject({ words: 5, fixed: 2 * READING.derivationStep });
    // giriş 3 + "Verilenler ρ {{rho}}" 3 + "Basınç gösterge p {{pBottom}}" 4
    expect(contributor(time, 'worked')).toMatchObject({ words: 10, fixed: READING.workedStepWithFormula });
    expect(contributor(time, 'faded')).toMatchObject({ words: 6, fixed: 2 * READING.fadedField });
    expect(contributor(time, 'assumptions')).toMatchObject({ words: 1, fixed: 0 });
    expect(contributor(time, 'breaks')).toMatchObject({ words: 2, fixed: 0 });
  });
});

describe('bütçe denetimi', () => {
  const FILE = 'src/content/concepts/tr/makine/x/y/z.mdx';

  it('bütçe içindeki sayfa ne hata ne uyarı verir; sınırın kendisi bütçe içindedir', () => {
    expect(checkBudget(readingTime(page()), { file: FILE, status: 'review' })).toEqual({ errors: [], warnings: [] });
    const atLimit: ReadingTime = {
      core: { seconds: BUDGET.core, minutes: 8, words: 0, contributors: [] },
      depth: { seconds: BUDGET.depth, minutes: 12, words: 0, contributors: [] },
    };
    expect(checkBudget(atLimit, { file: FILE, status: 'review' })).toEqual({ errors: [], warnings: [] });
  });

  /** Çekirdeği bütçeyi aşan sayfa: uzun gövde ve iki uzun görev. */
  const over = () =>
    readingTime(
      page({
        body: words(600),
        concept: concept({
          sim: {
            challenges: [
              { id: 'uzun', goal: words(120), success: 'oldu' },
              { id: 'kisa', goal: words(40), success: 'oldu' },
            ],
          },
        }),
      }),
    );

  it('bütçeyi aşan çekirdek hatadır: ileti dosyayı, aşımı ve en büyük katkıları söyler', () => {
    const time = over();
    expect(time.core.seconds).toBeGreaterThan(BUDGET.core);
    const { errors, warnings } = checkBudget(time, { file: FILE, status: 'review' });
    expect(warnings).toEqual([]);
    expect(errors).toHaveLength(1);
    const [message] = errors;
    const excess = String(time.core.seconds - BUDGET.core).replace('.', ',');
    expect(message).toContain(FILE);
    expect(message).toContain(`çekirdek süresi bütçeyi ${excess} s aşıyor`);
    expect(message).toContain('sınır 480 s');
    // En büyük üç katkı, büyükten küçüğe: gövde 225 s, görev "uzun" 105,4 s, görev "kisa" 75,4 s.
    expect(message).toMatch(/En büyük katkılar: Metin \(Ne oluyor\?\) 225 s, Görev uzun 105,4 s, Görev kisa 75,4 s\.$/);
  });

  it('bütçeyi aşan derinleş katmanı da hatadır', () => {
    const time = readingTime(
      page({ concept: concept({ worked: { ...concept().worked, faded: { prompt: 'çöz', fields: Array(13).fill({ label: 'alan' }) } } }) }),
    );
    expect(time.depth.seconds).toBeGreaterThan(BUDGET.depth);
    const { errors } = checkBudget(time, { file: FILE, status: 'published' });
    expect(errors).toEqual([expect.stringMatching(/^src\/.*z\.mdx: derinleş süresi bütçeyi .* En büyük katkılar: Sıra sende 785,3 s/)]);
  });

  it('taslak sayfada aynı bulgu yalnızca uyarıdır', () => {
    const time = over();
    const review = checkBudget(time, { file: FILE, status: 'review' });
    const draft = checkBudget(time, { file: FILE, status: 'draft' });
    expect(draft.errors).toEqual([]);
    expect(draft.warnings).toHaveLength(1);
    expect(draft.warnings[0]).toContain(review.errors[0]);
    expect(draft.warnings[0]).toContain('Taslak');
  });
});
