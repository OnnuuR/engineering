import { describe, expect, it } from 'vitest';
import { VERDICTS, answersOf, verdictOf } from '@/lib/content/classify';
import { formatById } from '@/lib/sim/display';
import { getSim } from '@/lib/sim/registry';
import type { SimParams } from '@/lib/sim/types';
import { symbolText } from '@/lib/symbols';
import { UNIT_PATTERN } from '@/lib/units';
import { PAGES as FIXTURES } from '../e2e/support/concepts';
import { nextInTopic } from '../e2e/support/taxonomy';
import { loadConcepts, stringsIn, type ConceptEntry } from './support/content';
import { distFile, distPage, distSource, distUrls } from './support/dist';
import { attr, parseHtml, textNodes, textOf, textWithout, type Element, type Html } from './support/html';
import { joinedSymbols, LATEX, META, READ_ATTRIBUTES, SAME_AS_WORD, symbolProblems, symbolsIn, UNREAD, UNSEEN, type PageTexts } from './support/symbols';

/**
 * Derlenmiş sitenin kendisi: betik çalışmadan sunulan HTML. Buradaki her denetim bütün kavram
 * sayfalarında koşar ve milisaniyeler sürer; tarayıcı gerektirmeyen şablon ve içerik sözleşmeleri
 * uçtan uca testlerden buraya taşındı. Tarayıcıda hesaplanan (yerleşim, renk, odak) ya da yalnızca
 * istemcide üretilen metin burada değil, uçtan uca testlerdedir.
 */

const BERNOULLI = 'me.fluid-mechanics.bernoulli.bernoulli-equation';
const HIDROSTATIK = 'me.fluid-mechanics.fluid-statics.hydrostatic-pressure';
const SUREKLILIK = 'me.fluid-mechanics.kinematics.continuity';
const RULMAN = 'me.machine-design.rolling-bearings.l10-life';

/** Şablonun derlediği kavram sayfaları: taslaklar üretim derlemesinde yoktur. */
const PAGES = loadConcepts().filter((concept) => concept.data.status !== 'draft');
const SIM_PAGES = PAGES.filter((concept) => concept.data.sim);
/** Simülasyonsuz (Katman C) sayfalar: yerini sınıflandırma alıştırması alır. */
const CLASSIFY_PAGES = PAGES.filter((concept) => !concept.data.sim);
const pageOf = (canonicalId: string): ConceptEntry => {
  const concept = PAGES.find((entry) => entry.data.canonical_id === canonicalId);
  if (!concept) throw new Error(`${canonicalId}: yayımlanmış kavram sayfası yok`);
  return concept;
};

/**
 * Başka hiçbir kavram sayfasından yol çıkmayan sayfalar ve nedenleri. Yalnızca aynı sözcüğü taşıyan bir cümleden verilen
 * bağ, öğrenciyi sorusunun cevabı olmayan bir sayfaya götürürdü. İyi bir kaynak yazılınca satır silinir: bağlanmış bir
 * sayfanın satırı kalırsa test düşer.
 */
const UNLINKED: Record<string, string> = {
  'me.control.frequency-response.bode-plot':
    "Başka hiçbir sayfa frekans cevabını, desibeli ya da köşe frekansını anmıyor. Rezonans'taki genlik eğrisi o sayfanın kendi çizimidir.",
  'me.dynamics.spatial-rotation.gyroscopic-effect':
    'Konuyu soran tek yer Mil Kritik Hızı\'nın "Disk milin ortasında değilse" maddesi ("jiroskop gibi direnir"). "Nerede bozulur?" düz metin basılır, bağ taşımaz.',
  'me.heat-transfer.steady-conduction.fins':
    "Başka hiçbir kart ya da gövde kanatçığı anmıyor. En yakını, Isı Değiştiriciler'deki soğutma kulesi kartı, kulenin radyatör olmadığını söyler.",
  'me.manufacturing.casting.chvorinov-rule':
    'Dökümü anan kartlar (magnezyum kasa, dökme demir, döküm boru) katılaşmanın süresini sormuyor.',
  'me.theory-of-machines.cams.cam-profiles':
    "Kamı anan tek yer Grübler'in formül notu (gövde, kam, izleyici). O da düz metin basılır, bağ taşımaz.",
  'me.theory-of-machines.gear-trains.planetary-gears':
    'Başka hiçbir kart ya da gövde vitesi, diferansiyeli ya da planet dişliyi anmıyor.',
  'me.vibrations.forced.tuned-mass-damper':
    "Kule salınımını ya da kütle sönümleyiciyi anan yer yok. Tacoma kartı yıkılışın basit rezonans olmadığını anlatır; ona bağ, düzelttiği yanılgıyı geri getirirdi.",
};

/** Yalnızca sınıflandırma alıştırmasının (ClassifyLab) ve şemalarının (ClassifyFigure) kullandığı sınıflar */
const CLASSIFY_STYLE = /\.(?:claim|reply|pick|tissue|brass)\.svelte-/;

/** Boşlukları tek tipe indirir (`toContainText` gibi): bölünemez ve dar boşluklar da boşluktur. */
const squash = (text: string): string => text.replace(/\s+/g, ' ').trim();

/**
 * Kavram kökünün elle yazılmış metni, MDX gövdesi dahil: hesaplanan değerler, okuma tabloları,
 * formüller, betikler ve kapının durağan figürü (SVG yazısı satır kırmaz) çıkarılmış.
 */
function authoredText(html: Html, root: Element): string {
  return textWithout(root, html.all('.live, .readout, .katex, script, style, template, svg', root));
}

/** Adanın özellikleri: Astro her değeri `[tür, değer]` ikilisi olarak yazar; burada yalnızca düz değer ve dizi vardır. */
function islandProps(island: Element): unknown {
  const revive = ([type, value]: [number, unknown]): unknown => {
    if (type === 1) return (value as [number, unknown][]).map(revive);
    if (type !== 0) throw new Error(`ada özelliğinde beklenmeyen tür: ${type}`);
    return value !== null && typeof value === 'object' ? entries(value) : value;
  };
  const entries = (value: object) => Object.fromEntries(Object.entries(value).map(([key, pair]) => [key, revive(pair as [number, unknown])]));
  return entries(JSON.parse(attr(island, 'props') ?? '{}') as object);
}

/** Sayfanın gösterdiği durum: gösteri varsa onun bittiği yer, yoksa varsayılanlar (`[concept].astro`). */
function shownState(concept: ConceptEntry): { defaults: SimParams; shown: SimParams } {
  const config = concept.data.sim;
  if (!config) throw new Error(`${concept.file}: simülasyonu yok`);
  const sim = getSim(config.component, config.view);
  const defaults = sim.normalize(config.defaults);
  const shown = config.demo ? sim.normalize({ [config.demo.param]: config.demo.to }, defaults) : defaults;
  return { defaults, shown };
}

it('her yayımlanmış kavramın derlenmiş bir sayfası vardır', () => {
  expect(PAGES.length).toBeGreaterThan(0);
  const urls = distUrls();
  for (const concept of PAGES) expect(urls, concept.file).toContain(concept.url);
});

it('içerik, fikstürler ve derlenmiş çıktı aynı sayfaları ve aynı simülasyonları söyler; simülasyonsuz sayfa Katman C\'dir ve alıştırması vardır', () => {
  // Modele bağlı denetimler yalnızca SIM_PAGES'te koşar: bir sayfa `sim` alanını yitirirse ya da şablon simülasyonu
  // çizmezse o denetimler sessizce eksilmez. Beklenti sayfanın fikstüründeki bildirimdir (tests/e2e/support/pages).
  const declared = Object.fromEntries(FIXTURES.map((fixture) => [fixture.url, fixture.sim]));
  expect(Object.keys(declared)).toHaveLength(FIXTURES.length);
  expect(Object.fromEntries(PAGES.map((page) => [page.url, page.data.sim?.component ?? null]))).toEqual(declared);

  const built = distUrls().filter((url) => distPage(url).all('[data-concept-root]').length > 0);
  const having = (selector: string) => built.filter((url) => distPage(url).all(selector).length > 0).sort();
  const urls = (withSim: boolean) => FIXTURES.filter((fixture) => (fixture.sim !== null) === withSim).map((fixture) => fixture.url).sort();
  expect(Object.fromEntries(built.map((url) => [url, attr(distPage(url).one('[data-concept-root]'), 'data-sim') ?? null]))).toEqual(declared);
  expect(having('[data-concept-root][data-sim] #simulasyon astro-island')).toEqual(urls(true));
  expect(having('[data-concept-root]:not([data-sim]) #ornekler astro-island')).toEqual(urls(false));
  for (const page of CLASSIFY_PAGES) expect(page.data.tier, page.file).toBe('C');
});

it('her kavram sayfasına konu dizini dışında en az bir yol çıkar; yolu olmayanlar adıyla ve nedeniyle yazılıdır', () => {
  // Sayfalar birbirine dokunmadan yazılır: kimse bağlamazsa yeni sayfaya yalnızca konu listesinden varılır. Sayılan yol,
  // okuyanın izleyebildiğidir: ön koşul satırı, kartın "Ayrıntısı" bağı, gövdedeki bağ ve alıştırmanın bitmiş örneğindeki
  // bağ (onu ada çizer, aşağıda sınanır). Kırıntı yolu ile "Sıradaki kavram" konu dizininden gelir, sayılmaz.
  const reached = new Set(
    PAGES.flatMap((from) => {
      const drawn = distPage(from.url).all('.requires a, [data-application] .see a, #aciklama a').map((link) => attr(link, 'href') ?? '');
      const examples = (from.data.classify?.items ?? []).flatMap(({ see }) => (see ? [pageOf(see).url] : []));
      return [...drawn, ...examples].map((href) => href.replace(/#.*$/, '')).filter((href) => href !== from.url);
    }),
  );
  const unlinked = PAGES.filter((page) => !reached.has(page.url)).map((page) => page.data.canonical_id);
  expect(unlinked.sort(), 'yolu olmayan sayfalar').toEqual(Object.keys(UNLINKED).sort());
});

describe.each(PAGES.map((concept) => [concept.url, concept] as const))('%s', (_url, concept) => {
  const html = (): Html => distPage(concept.url);
  const root = (): Element => html().one('[data-concept-root]');

  it('"Akılda kalsın" quizden sonra gelir; içindekiler aynı sırayı izler', () => {
    const sections = html()
      .all('article > section[id]')
      .map((node) => attr(node, 'id'));
    // Özet kartları quizin üstünde dursaydı sorular hatırlamayı değil, aynı ekrandaki cevabı okumayı ölçerdi.
    // Çekirdek "Akılda kalsın" ile biter; ardından Derinleş gelir.
    expect(sections.slice(-3)).toEqual(['quiz', 'akilda-kalsin', 'derinles']);
    const links = html()
      .all('.toc a')
      .map((node) => attr(node, 'href'));
    expect(links).toEqual(sections.map((id) => `#${id}`));
  });

  it('başlık, formül ve yapılandırılmış veri HTML içindedir; JavaScript beklenmez', () => {
    // Başlıktaki alt simge de işaretlidir (`L<sub>10</sub>`): öğenin metni "L10"dur, "L₁₀" değil.
    expect(squash(textOf(html().one('h1')))).toBe(symbolText(concept.data.title));
    expect(distSource(concept.url)).toContain('class="katex"');
    const jsonLd = JSON.parse(textOf(html().one('script[type="application/ld+json"]'))) as { name?: string };
    expect(jsonLd.name).toBe(concept.data.title);
  });

  it('başlık, "Derinleş" ve yapılandırılmış veri içerikten hesaplanan süreleri yazar', () => {
    const { time } = concept;
    expect(squash(textOf(html().one('article .meta > .tag')))).toBe(`${time.core.minutes} dk`);
    expect(squash(textOf(html().one('article .meta a[href="#derinles"]')))).toBe(`derinleş +${time.depth.minutes} dk`);
    expect(squash(textOf(html().one('#derinles-baslik .depth-time')))).toBe(`+${time.depth.minutes} dk`);
    const jsonLd = JSON.parse(textOf(html().one('script[type="application/ld+json"]'))) as { timeRequired?: string };
    expect(jsonLd.timeRequired).toBe(`PT${time.core.minutes}M`);
  });

  it('ön koşul, kart, gövde ve sıradaki kavram bağları içerikte yazıldığı gibi çizilir; her biri derlenmiş başka bir kavram sayfasına gider', () => {
    const linksIn = (selector: string, within?: Element) => html().all(selector, within).map((link) => [squash(textOf(link)), attr(link, 'href')]);
    // Henüz yazılmamış kavram bağ değildir, "(yakında)" diye anılır.
    const written = (ids: string[]) => ids.flatMap((id) => PAGES.filter((page) => page.data.canonical_id === id));
    expect(linksIn('.requires a')).toEqual(written(concept.data.requires).map((page) => [squash(page.data.title), page.url]));
    expect(html().all('[data-application]').map((card) => [attr(card, 'data-application'), linksIn('.see a', card)])).toEqual(
      concept.data.applications.map(({ id, see }) => [id, written(see ? [see] : []).map((page) => [`Ayrıntısı: ${squash(page.data.title)}`, page.url])]),
    );
    const next = nextInTopic(concept.data.canonical_id);
    expect(html().all('article > footer .next').map((row) => squash(textOf(row)).replace(/^Sıradaki kavram/u, ''))).toEqual(next ? [`${next.title}${next.written ? '' : ' (yakında)'}`] : []);
    expect(linksIn('article > footer .next a')).toEqual(next?.written ? [[next.title, pageOf(next.id).url]] : []);
    // Gövdedeki adres elle yazılır: içerik doğrulayıcı onu görmez, yanlış adres burada yakalanır.
    expect(linksIn('#aciklama a')).toEqual(concept.links.map(({ text, href }) => [squash(text), href]));
    for (const { text, href } of concept.links) {
      const [url = '', anchor] = href.split('#');
      expect(PAGES.filter((page) => page !== concept).map((page) => page.url), `[${text}](${href})`).toContain(url);
      if (anchor !== undefined) expect(distPage(url).all(`[id="${anchor}"]`), href).toHaveLength(1);
    }
  });

  it('kartların "Simülasyonda göster" düğmeleri adlarında kartın başlığını taşır', () => {
    // Görünür metin adın başındadır (görünen ad, söylenen ad); başlık listede düğmeleri ayırır.
    const cards = html()
      .all('[data-application]')
      .filter((card) => html().all('button', card).length > 0);
    expect(cards.length).toBe(concept.data.applications.filter((application) => application.preset).length);
    for (const card of cards) {
      const title = squash(textOf(html().one('h3', card)));
      const [button, ...others] = html().all('button', card);
      expect(others, title).toEqual([]);
      expect(attr(button!, 'aria-label')).toBe(`Simülasyonda göster: ${title}`);
      expect(squash(textOf(button!))).toBe('Simülasyonda göster');
    }
  });

  it('elle yazılmış değer, katsayı ve karşılaştırma işleci yanındaki sayıdan satır sonunda ayrılmaz', () => {
    // İçerik dosyalarında sıradan boşlukla yazılır ("≈ 0,5 kPa"); YAML metnini şema, MDX gövdesini
    // `remarkTieUnits` bağlar. Hesaplanan değerler, okuma tabloları ve formüller burada taranmaz: onları
    // biçimlendirici yazar.
    const authored = authoredText(html(), root());
    expect(authored).toMatch(new RegExp(`\\d\\u202f${UNIT_PATTERN}`, 'u'));
    expect(authored).not.toMatch(new RegExp(`\\d ${UNIT_PATTERN}`, 'u'));
    // Katsayı da sayısından ayrılmaz ("4 katına").
    expect(authored).not.toMatch(/\d katı(?:na|yla|ndan|dır)?(?!\p{L})/u);
    // Kısa karşılaştırma ("Ma > 0,3") işleciyle birlikte bağlanır.
    expect(authored).not.toMatch(/\S [=≈<>≤≥] \d/);
  });

  it('formül işaretlemesi tek KaTeX sürümündendir', () => {
    // İkinci bir KaTeX kopyası (ör. rehype-katex'in kendi bağımlılığı) MDX gövdesini eski sınıf adlarıyla
    // üretir; yayımlanan stil dosyası onları tanımaz. Bütün sayfalar aşağıda da taranır.
    expect(distSource(concept.url)).not.toMatch(/class="(base|strut|sizing)[ "]/);
  });
});

describe.each(SIM_PAGES.map((concept) => [concept.url, concept] as const))('%s (simülasyonlu)', (_url, concept) => {
  const html = (): Html => distPage(concept.url);
  const root = (): Element => html().one('[data-concept-root]');

  it('yapılandırılmış veri simülasyonu söyler; sayfa sınıflandırma alıştırmasının stilini indirmez', () => {
    const jsonLd = JSON.parse(textOf(html().one('script[type="application/ld+json"]'))) as { learningResourceType?: string };
    expect(jsonLd.learningResourceType).toBe('Etkileşimli simülasyon');
    // Alıştırmanın stili kendi betiğindedir (`css="injected"`); şablon onu her sayfada içe aktarır.
    const css = [distSource(concept.url), ...html().all('link[rel="stylesheet"]').map((link) => distFile(attr(link, 'href')!.replace(/^\//, '')))];
    for (const text of css) expect(text).not.toMatch(CLASSIFY_STYLE);
  });

  it('canlı değerler gösterinin bittiği durumla, modelin biçimlendirdiği gibi yazılır', () => {
    // Varsayılan durumda anlatım gösterinin sonucunu anlatırken sayılar henüz hiçbir şeyin değişmediği
    // durumu gösterirdi (Bernoulli'de giriş ve boğaz aynı hız, Hidrostatik'te kuvvet = ağırlık).
    const sim = getSim(concept.data.sim?.component ?? '', concept.data.sim?.view);
    const { defaults, shown } = shownState(concept);
    const atShown = sim.solve(shown);
    const atDefaults = sim.solve(defaults);
    const spans = html().all('[data-live]');
    expect(spans.length).toBeGreaterThan(0);
    let differs = 0;
    for (const span of spans) {
      const id = attr(span, 'data-live') ?? '';
      const expected = formatById(sim, atShown, id);
      expect(textOf(span), id).toBe(expected);
      if (formatById(sim, atDefaults, id) !== expected) differs += 1;
    }
    // Gösterinin değiştirdiği en az bir değer metindedir; yoksa bu denetim varsayılanı da kabul ederdi.
    expect(differs, 'gösterinin değiştirdiği canlı değer sayısı').toBeGreaterThan(0);
  });

  it('metindeki canlı değerlerden yalnızca modelin geçersizken veremedikleri işaretlidir', () => {
    // İşareti derleme anında `liveSpan` koyar; hangi büyüklüklerin etkilendiğini simülasyon bildirir.
    // Bildirimi olmayan simülasyonun sayfasında işaretli değer yoktur.
    const simKey = attr(root(), 'data-sim');
    expect(simKey).toBe(concept.data.sim?.component);
    const affected = getSim(simKey ?? '').validity?.affected ?? [];
    const spans = html().all('[data-live]');
    expect(spans.length).toBeGreaterThan(0);
    for (const span of spans) {
      const id = attr(span, 'data-live') ?? '';
      expect(attr(span, 'data-live-guarded') !== undefined, id).toBe(affected.includes(id));
    }
  });

  it('sayfa düzeyindeki çizim seçeneği laboratuvar adasına olduğu gibi geçer; verilmeyen seçenek geçmez', () => {
    const propsOf = (name: string) => {
      const island = html()
        .all('astro-island')
        .find((element) => new RegExp(`/${name}\\.[^/]+\\.js$`).test(attr(element, 'component-url') ?? ''));
      expect(island, name).toBeDefined();
      return JSON.parse(attr(island!, 'props') ?? '{}') as Record<string, unknown>;
    };
    // Astro özellikleri [tür, değer] çiftleriyle yazar; düz nesne 0 türündedir.
    const view = concept.data.sim?.view;
    const expected = view ? [0, Object.fromEntries(Object.entries(view).map(([key, value]) => [key, [0, value]]))] : undefined;
    expect(propsOf('ConceptLab').viewOptions).toEqual(expected);
    // Simülasyonu quiz adası ya da sayfa betiği de başlatabilir: ilk başlatan sayfanın tanımını
    // (`getSim(key, view)`, ör. göstergeli sayfada 400 kPa'lık hat) seçer, ikisi de seçeneği almalı.
    expect(propsOf('Quiz').simView).toEqual(expected);
    const attribute = attr(root(), 'data-sim-view');
    expect(attribute === undefined ? undefined : JSON.parse(attribute)).toEqual(view);
  });

  it('çözümlü örneğin geçerlilik notu yalnızca örnek, model geçersizken etkilenen bir büyüklüğü kullanıyorsa yazılır', () => {
    const affected = getSim(concept.data.sim?.component ?? '').validity?.affected ?? [];
    const { worked } = concept.data;
    const used = [worked.intro, ...worked.steps.map((step) => step.text)].join('\n');
    const guarded = affected.some((id) => used.includes(`{{${id}}}`));
    expect(html().all('#ornek .model-note')).toHaveLength(guarded ? 1 : 0);
  });

  it('formüldeki her renkli terimin bir vurgu düğmesi vardır; düğmeler bir grupta, basılı değildir', () => {
    // Terimler KaTeX'in ekran okuyucudan gizlenen çıktısındadır ve odaklanamaz. Düğmeleri şablon yazar.
    // Düğmenin terimle aynı renkte olması tarayıcıda sınanır (site-concept.spec.ts).
    const kinds = (selector: string, name: string) =>
      [...new Set(html().all(selector).map((node) => attr(node, name)))].sort();
    const terms = kinds('#formul .katex [data-hl]', 'data-hl');
    // Simülasyonu hiçbir terimi çizemeyen sayfada (Süreklilik: basınç yok, `highlights: []`) formülde renkli
    // terim de düğme de yoktur. Terim bildiren simülasyonun sayfasında tarama boş geçemez.
    if (getSim(concept.data.sim?.component ?? '').highlights.length === 0) {
      expect(terms).toEqual([]);
      expect(html().all('#formul button[data-hl-toggle], #formul .hl-toggles')).toEqual([]);
      return;
    }
    expect(terms.length).toBeGreaterThan(0);
    expect(kinds('#formul button[data-hl-toggle]', 'data-hl-toggle')).toEqual(terms);

    const group = html().one('#formul .hl-toggles');
    expect(attr(group, 'role')).toBe('group');
    const labelId = attr(group, 'aria-labelledby');
    expect(squash(textOf(html().one(`[id="${labelId}"]`)))).toBe('Simülasyonda vurgula:');
    for (const toggle of html().all('button', group)) {
      expect(attr(toggle, 'aria-pressed')).toBe('false');
      expect(attr(toggle, 'type')).toBe('button');
      expect(squash(textOf(toggle))).toBeTruthy();
    }
  });

  it('yalnızca betiğin çalıştırdığı düğmeler yerlerinde ve kapalı gelir; betik yoksa stil onları gizler', () => {
    // Betik bağlayınca açılırlar (concept-page.ts). `hidden` ile gelselerdi belirdiklerinde altlarındaki
    // her şeyi iterdi: yenilemede okunan satır kayardı. global.css'teki `[hidden]` kuralı her `display`ı ezer.
    const buttons = html().all('button[data-hl-toggle], [data-hl-show] button, button[data-preset]');
    expect(buttons.length).toBeGreaterThan(0);
    for (const button of buttons) {
      const where = `${attr(button, 'data-hl-toggle') ?? attr(button, 'aria-label') ?? squash(textOf(button))}`;
      expect(attr(button, 'disabled'), where).toBe('');
      for (let node: Element | null = button; node && node.tagName !== 'body'; node = node.parentNode as Element | null) {
        expect(attr(node, 'hidden'), `${where}: <${node.tagName}> hidden`).toBeUndefined();
      }
    }
    // "Simülasyonda gör" satırı baştan yer tutar ama görünmezdir; terim sabitlenince görünür.
    for (const row of html().all('[data-hl-show]')) expect(attr(row, 'class')?.split(' ')).toContain('is-idle');

    // JavaScript yoksa düğmeler hiç çalışmaz: sayfanın stil dosyalarında `scripting: none` onları gizler.
    const css = html()
      .all('link[rel="stylesheet"]')
      .map((link) => distFile(attr(link, 'href')!.replace(/^\//, '')))
      .join('\n');
    const hiding = [...css.matchAll(/@media\s*\(scripting:\s*none\)\s*\{(.*?\})\s*\}/gs)]
      .flatMap((block) => [...block[1]!.matchAll(/([^{}]+)\{display:\s*none\s*(?:!important)?;?\}/g)])
      .flatMap((rule) => rule[1]!.split(',').map((selector) => selector.replace(/\[data-astro-cid-[^\]]+\]/g, '').trim()));
    expect(hiding).toEqual(expect.arrayContaining(['.hl-toggles', '.hl-show', 'button[data-preset]']));
  });
});

describe.each(CLASSIFY_PAGES.map((concept) => [concept.url, concept] as const))('%s (simülasyonsuz)', (_url, concept) => {
  const html = (): Html => distPage(concept.url);

  it('modele bağlı hiçbir şey taşımaz: canlı değer, vurgu düğmesi, hazır ayar, simülasyon bağlantısı', () => {
    expect(html().all('[data-sim], [data-sim-defaults], [data-live], [data-hl-toggle], [data-preset], #simulasyon')).toEqual([]);
    expect(html().all('.toc a[href="#ornekler"]')).toHaveLength(1);
    const jsonLd = JSON.parse(textOf(html().one('script[type="application/ld+json"]'))) as { learningResourceType?: string };
    expect(jsonLd.learningResourceType).toBe('Etkileşimli alıştırma');
  });

  it('JavaScript kapalıyken sorular, örnekler, iddialar, hükümler ve gerekçeler düz metindir', () => {
    // `noscript`in içi, betiği açık bir ayrıştırıcı (parse5) için metindir: ayrıca ayrıştırılır.
    const { criteria, items } = concept.data.classify!;
    const plain = parseHtml(textOf(html().one('#ornekler noscript')), `${concept.url} noscript`);
    expect(plain.texts('li').map(squash)).toEqual(criteria.map((c) => squash(`${c.title} ${c.question}`)));
    const sections = plain.all('section');
    expect(sections.map((section) => squash(textOf(plain.one('h3', section))))).toEqual(items.map((item) => item.title));
    for (const [index, item] of items.entries()) {
      const text = squash(textOf(sections[index]!));
      expect(text, item.id).toContain(squash(item.claim));
      expect(text, item.id).toContain(VERDICTS[verdictOf(criteria, item)].label);
      expect(text, item.id).toContain(squash(item.why));
      if (item.stops.length === 0) {
        expect(text, item.id).toContain('Üç sorudan da geçiyor.');
        continue;
      }
      const [first, ...others] = criteria.flatMap((c, i) => (item.stops.includes(c.id) ? [i + 1] : []));
      expect(text, item.id).toContain(`${first}. soruda takılıyor`);
      for (const no of others) expect(text, item.id).toContain(`${no}. soru da doğru cevaptır`);
      for (const id of answersOf(criteria, item)) expect(text, `${item.id}: ${id}`).toContain(squash(item.reasons[id]!));
    }
  });

  it('bitmiş örneğin "Ayrıntısı" bağlantısı, içerikte yazılan kavramın derlenmiş sayfasına gider', () => {
    // Bağlantı ancak tarayıcıda çizilir: kırık bağlantı taraması görmez, adresi adanın verisinden okunur.
    const island = html().one('#ornekler astro-island');
    const { classify } = islandProps(island) as { classify: { items: { id: string; see?: { url: string; title: string } }[] } };
    const { items } = concept.data.classify!;
    expect(classify.items.map((item) => item.id)).toEqual(items.map((item) => item.id));
    expect(items.some((item) => item.see)).toBe(true);
    for (const [index, item] of items.entries()) {
      const target = item.see ? pageOf(item.see) : undefined;
      expect(classify.items[index]!.see, item.id).toEqual(target && { url: target.url, title: target.data.title });
      if (target) expect(distUrls()).toContain(target.url);
    }
    // Alıştırmanın stili kendi parçasıyla gelir; öbür sayfalarda aranan sınıflar gerçekten oradadır.
    expect(distFile(attr(island, 'component-url')!.replace(/^\//, ''))).toMatch(CLASSIFY_STYLE);
  });

  it('cevap, betik çalışırken okunan metinde önceden durmaz: yer tutan ileti yalnızca kapının sorusunu taşır', () => {
    const fallback = squash(textOf(html().one('#ornekler .lab-fallback')));
    expect(fallback).toContain(squash(concept.data.predict.prompt));
    for (const { label } of Object.values(VERDICTS)) expect(fallback).not.toContain(label);
  });
});

describe('sayfaya özgü metinler', () => {
  it('Bernoulli: elle yazılmış metin bağlanmış birimleri ve karşılaştırmayı taşır', () => {
    const html = distPage(pageOf(BERNOULLI).url);
    const authored = html
      .texts('#akilda-kalsin .card p, #turetim .assumptions li, #turetim .breaks div')
      .join('\n');
    expect(authored).toMatch(/\d\u202f(?:kPa|Pa|m\/s)/);
    // "Ma > 0,3" sıradan boşlukla yazılır; şema bağlar.
    expect(authored).toMatch(/Ma\u00a0[<>]\u00a00,3/);
  });

  it('Hidrostatik: elle yazılmış metin bağlanmış birimleri taşır', () => {
    const html = distPage(pageOf(HIDROSTATIK).url);
    const authored = html
      .texts('#akilda-kalsin .card p, #turetim .assumptions li, #turetim .breaks div')
      .join('\n');
    expect(authored).toMatch(/\d\u202f(?:m²|m³|m|kN|kPa|atm|bar|mm|ton)(?!\p{L})/u);
  });

  it('Bernoulli: etiketler ve notlar olanı söyler', () => {
    const html = distPage(pageOf(BERNOULLI).url);
    // Kart baştan beri açıktır; görev onu açmaz, yalnızca işaretler. Etiketin görünmesi tarayıcıdadır.
    expect(squash(textOf(html.one('.unlocked-tag')))).toBe('Görevde gördün');
    // "Ölçek" çizimin ölçeği, "büyüklük" de tablodaki nicelik için kullanılır; kart türleri onlarla karışmaz.
    const kinds = html.texts('#akilda-kalsin .eyebrow').map(squash);
    expect(kinds.length).toBeGreaterThanOrEqual(3);
    expect(kinds).toContain('Ölçekleme');
    expect(kinds).toContain('Büyüklük mertebesi');
    expect(kinds).not.toContain('Ölçek');
    expect(kinds).not.toContain('Büyüklük');
    // Hakem uyarısı yazılım jargonu ("birim testli") kullanmaz ve etiketle aynı sözcüğü ("hakem") taşır.
    // Uyarı Kaynaklar kapısındadır; başlıktaki kısa etiket ona bağlanır.
    expect(squash(textOf(html.one('article .meta a[href="#hakem-notu"]')))).toBe('Hakem bekliyor');
    const notice = squash(textOf(html.one('#kaynaklar #hakem-notu')));
    expect(notice).toContain('Bu sayfa henüz hakem (alan uzmanı) incelemesinden geçmedi.');
    expect(notice).toContain('otomatik testlerle denetlenen fizik modelinden');
    // "Ma" ilk geçtiği yerde açılır: varsayım listesi kısaltmayı adıyla birlikte verir.
    expect(squash(textOf(html.one('#turetim .assumptions')))).toContain('gazlarda Mach sayısı Ma');
    // Not üç ayrı durumda görünür; yalnızca ikisini sayan bir parantez yanlış nedeni gösterirdi.
    const note = squash(textOf(html.one('.model-note')));
    expect(note).toContain('Nedeni simülasyondaki uyarıda yazıyor.');
    expect(note).not.toContain('kavitasyon');
  });

  it('Bernoulli: kavram metni TDK yazımını izler; uzun tamlama ilk okuyuşta doğru anlaşılır', () => {
    const html = distPage(pageOf(BERNOULLI).url);
    // "hâl" düzeltme işaretiyle yazılır (sitenin geri kalanı: rüzgâr, kâğıt). Yük biçimi bir derinlik
    // formülüdür; türetim kapısında durur.
    expect(squash(textOf(html.one('#turetim')))).toContain("Aynı denklemin ρg'ye bölünmüş hâli.");
    // "akışın yarattığı akım çizgisi" diye okunmasın: yaratılan şey basınç farkıdır.
    const paper = html.all('.application').filter((card) => textOf(card).includes('Üflenen kâğıt şeridi'));
    expect(paper).toHaveLength(1);
    expect(squash(textOf(paper[0]!))).toContain('eğri yüzeyi izleyen akışın akım çizgilerine dik yönde yarattığı basınç farkıdır.');
    // "Coanda etkisi" adı basınç farkına verilmez (eğri akım çizgileri sayfasında yüzeyi izleme eğiliminin adıdır);
    // kart o sayfaya bağlanır.
    expect(html.all('p.muted', paper[0]).map(textOf).join(' ')).not.toContain('Coanda');
    const see = html.all('a', paper[0]).map((link) => [squash(textOf(link)), attr(link, 'href')]);
    expect(see).toEqual([['Ayrıntısı: Eğri Akım Çizgileri ve Coanda Etkisi', '/makine/akiskanlar-mekanigi/bernoulli/egri-akim-cizgileri/']]);
  });

  it('Bernoulli: akılda kalacak veriler: ölçek cümlesi debi koşulunu, liste geçerlilik sınırını içerir', () => {
    const items = distPage(pageOf(BERNOULLI).url).all('li').map(textOf);
    expect(items.filter((item) => item.includes('Aynı debide boğaz çapını yarıya indir'))).toHaveLength(1);
    expect(items.filter((item) => item.includes('iki nokta aynı akım çizgisinde mi?'))).toHaveLength(1);
  });

  it('Bernoulli: İngilizce kaynak başlıkları dil etiketi taşır; Türkçe açıklama başlığın içinde kalmaz', () => {
    const html = distPage(pageOf(BERNOULLI).url);
    // Etiketsiz İngilizce başlığı ekran okuyucu Türkçe ses kurallarıyla okur. Başlığa karışan Türkçe
    // açıklama ise etiketi imkânsız kılar: parça hangi dilde okunsa yanlış olur.
    const sources = html.all('#kaynaklar li');
    const white = sources.filter((item) => textOf(item).includes('White, F. M.'));
    expect(white).toHaveLength(1);
    expect(html.texts('[lang="en"]', white[0]).map(squash)).toEqual([
      expect.stringMatching(/Chapter 3: Integral Relations for a Control Volume\.$/),
    ]);
    // Türkçe açıklama kaybolmaz: dil etiketi taşımayan metinde durur.
    const iso = sources.filter((item) => textOf(item).includes('ISO 5167-4'));
    expect(iso.map((item) => squash(textOf(item)))).toEqual(['ISO 5167-4: Venturi tüpleri (kalıcı basınç kaybı aralığı için)']);
    expect(html.texts('[lang="en"]').filter((text) => /rüzgâr tüneli|kalıcı basınç kaybı/.test(text))).toEqual([]);
  });

  it('Hidrostatik: İngilizce kaynak adları dil etiketi taşır; Türkçe kaynak taşımaz', () => {
    const html = distPage(pageOf(HIDROSTATIK).url);
    const sources = html.all('#kaynaklar ul li');
    expect(sources).toHaveLength(3);
    expect(sources.flatMap((item) => html.texts('[lang="en"]', item)).map(squash)).toEqual([
      expect.stringMatching(/^White, F\. M\. Fluid Mechanics\./),
      expect.stringMatching(/^Munson, B\. R\./),
    ]);
    expect(squash(textOf(sources[0]!))).toContain('Çengel, Y. A., Cimbala, J. M. Akışkanlar Mekaniği');
    expect(html.all('[lang]', sources[0])).toEqual([]);
    // Yanılgı kartlarındaki İngilizce kaynak da etiketlidir.
    expect(html.texts('#yanilgilar .misconception [lang="en"]').map(squash)).toEqual([expect.stringMatching(/^White, F\. M\./)]);
  });

  it('Süreklilik: gaz yalnızca iki yerde, metin olarak: ilk formülün notunda ve "Nerede bozulur?" maddesinde; maddenin sayıları sabittir', () => {
    const html = distPage(pageOf(SUREKLILIK).url);
    const gas = (text: string) => /(?<!\p{L})(?:hava|gaz|mach|sıkıştırılabilir)/iu.test(text) || /(?<!\p{L})Ma(?!\p{L})/u.test(text);
    const note = html.one('#formul .formula--main .small');
    const item = html.all('.breaks > div').filter((entry) => gas(textOf(entry)));
    expect(item).toHaveLength(1);
    expect(squash(textOf(note))).toContain("Mach sayısı 0,3'ü aşan hızlı gaz değildir");
    expect(squash(textOf(item[0]!))).toBe(
      squash(
        "Gaz hızlı akıyorsa (Ma > 0,3)Yoğunluk kesitten kesite belirgin biçimde değişir; aynı kalan A·v değil ρ·A·v'dir. " +
          "Simülasyondaki borudan girişte 60 L/s hava geçseydi sabit yoğunluk hesabı 5 cm²'lik orta bölümde 120 m/s (Ma ≈ 0,35) verirdi. " +
          'Kayıpsız ve adyabatik sıkıştırılabilir akış hesabı orada yaklaşık 128 m/s verir; yoğunluk girişe göre yaklaşık %6,5 düşüktür. ' +
          'Simülasyon yalnızca suyu gösterir.',
      ),
    );
    // Sayfanın geri kalanında (çekirdek, görevler, quiz, kartlar, yanılgılar, tablo) gaz geçmez. Sembol ve terim
    // açıklamaları dersin ortak sözlüğündendir; havayı orada örnek olarak anar.
    const rest = textWithout(html.one('body'), [note, item[0]!, ...html.all('script, style, .symbols, .glossary')]);
    expect(gas(rest), rest.match(/.{0,60}(?:hava|gaz|mach|Ma(?!\p{L})).{0,60}/iu)?.[0]).toBe(false);
  });
});

/** Derlenmiş sayfada öğrenciye ulaşan bütün metin, simge yargısının ayırdığı gibi. */
function readerTexts(url: string): PageTexts {
  const html = distPage(url);
  const [unread, unseen] = [html.all(UNREAD), html.all(UNSEEN)];
  // `noscript`in içi ayrıştırıcı için tek metindir; betiksiz okuyan onu sayfa olarak görür.
  const plain = html.all('noscript').map((node) => parseHtml(textOf(node), `${url} noscript`).one('body'));
  // Laboratuvar istemcide çizilir, ama hazır ayarın fare ipucu derlemede hesaplanır: adanın özelliklerindedir.
  const presets = html.all('#simulasyon astro-island').flatMap((island) => (islandProps(island) as { presets: { description?: string; tooltip?: string }[] }).presets);
  return {
    seen: [html.one('html'), ...plain].flatMap((node) => textNodes(node, [...unread, ...unseen])),
    unseen: [
      ...unseen.flatMap((node) => textNodes(node, unread)),
      ...READ_ATTRIBUTES.flatMap((name) => html.all(`[${name}]`).map((element) => attr(element, name)!)),
      ...html.all(META).map((element) => attr(element, 'content')!),
      ...html.all('script[type="application/ld+json"]').flatMap((node) => stringsIn(JSON.parse(textOf(node))).map(({ text }) => text)),
      ...presets.map(({ description = '', tooltip = description }) => tooltip),
    ],
  };
}

describe('alt simge', () => {
  const latexOf = (url: string): string => distPage(url).texts(LATEX).join('\n');

  it('hiçbir sayfa ham alt çizgi, işaretlenmemiş ya da bitişik alt simge yazmaz', () => {
    const titles = PAGES.map((concept) => concept.data.title);
    const problems = distUrls().flatMap((url) =>
      symbolProblems(readerTexts(url), latexOf(url), { words: SAME_AS_WORD[url.split('/').at(-2)!], titles }).map((problem) => `${url} ${problem}`),
    );
    expect(problems).toEqual([]);
    // Yargı formülleri gerçekten okur: hangi büyüklüğün alt simgeli olduğunu bilmeseydi bitişik yazımı hiç bulamazdı.
    for (const { url } of PAGES) expect(latexOf(url), url).not.toBe('');
    expect(PAGES.filter(({ url }) => symbolsIn(latexOf(url)).length > 0).length).toBeGreaterThan(PAGES.length / 2);
  });

  it('bağışlanan her sözcük, adı yazılı sayfada gerçekten geçer', () => {
    const found = PAGES.flatMap(({ url }) => {
      const words = joinedSymbols(readerTexts(url).seen, latexOf(url)).map((problem) => problem.split(' → ')[0]!);
      return words.length > 0 ? [[url.split('/').at(-2)!, [...new Set(words)].sort()] as const] : [];
    });
    expect(Object.fromEntries(found)).toEqual(SAME_AS_WORD);
  });

  it('Rulman: L₁₀ sayfanın her bölümünde işaretli alt simgedir; işaretleme taşımayan yerde Unicode kalır', () => {
    const html = distPage(pageOf(RULMAN).url);
    // Şablonun metin yollarının her biri: başlık, MDX gövdesi, formül kartının adı, kart, yanılgının adı ve metni, kapının
    // tanıtım satırı, canlı değerli çözümlü örnek, türetim ve sunucuda çizilen "Sıra sende" adası.
    const places = ['h1', '#aciklama p', '#formul figcaption', '#akilda-kalsin .card p', '#yanilgilar h3', '#yanilgilar .correct', '#yanilgilar .teaser', '#ornek .prose > p', '#turetim .steps p', '.faded label'];
    for (const place of places) expect(html.texts(`${place} sub`), place).toContain('10');
    // Kırıntı düz metindir; geri kalan hiçbir görünen metinde işaretlenmemiş alt simge yoktur.
    const body = html.one('body');
    const plain = html.all('.crumbs, script, style, noscript, .katex', body);
    expect(plain.map(textOf).join()).toContain('L₁₀');
    expect(textWithout(body, plain)).not.toMatch(/[₀-₉ₐ-ₜᵢ-ᵥ]|\p{L}_\p{L}/u);
    expect(textOf(html.one('title'))).toContain('L₁₀');
    expect(attr(html.one('meta[name="description"]'), 'content')).toContain('L₁₀');
  });

  it('Carnot: meta, paylaşım ve yapılandırılmış veri ham alt çizgi taşımaz', () => {
    // Unicode'da H ve L alt simgesi yoktur: açıklamadaki `T_L/T_H` düz metinde "TL/TH" olur.
    const html = distPage(pageOf('me.thermodynamics.second-law.carnot-cycle').url);
    const jsonLd = JSON.parse(textOf(html.one('script[type="application/ld+json"]'))) as { description?: string };
    const plain = [attr(html.one('meta[name="description"]'), 'content'), attr(html.one('meta[property="og:description"]'), 'content'), jsonLd.description];
    for (const text of plain) expect(text).toContain('1 − TL/TH?');
  });
});

describe('site sayfaları', () => {
  it('alt bilgi, sitede olmayan bir bildirim yolunu göstermez', () => {
    for (const url of distUrls()) {
      const footer = squash(textOf(distPage(url).one('.site-footer')));
      expect(footer, url).toContain('İçerikler hakem (alan uzmanı) incelemesinden geçmeden "Hakemli" etiketi almaz.');
      expect(footer, url).not.toContain('bildir');
    }
  });

  it('ders sayfası kavram sayısını Türkçe söz dizimiyle verir', () => {
    expect(squash(textOf(distPage('/makine/akiskanlar-mekanigi/').one('main')))).toMatch(
      /Planlanan \d+ kavramdan \d+ tanesi hazır\./,
    );
  });

  it('ana sayfa ve disiplin sayfasındaki özetler TDK yazımıyla ve eksiksiz tamlamayla yazılır', () => {
    // "kontrole makine mühendisliğinin" diye okunmasın: "…-den …-e kadar".
    expect(squash(textOf(distPage('/').one('main')))).toContain(
      'termodinamikten kontrole kadar makine mühendisliğinin temel teorisi',
    );
    const discipline = squash(textOf(distPage('/makine/').one('main')));
    expect(discipline).toContain('Hareket hâlindeki cisimler');
    // Öne çıkan kavramların listesinde de alt simge işaretlidir; öğenin metni "L10"dur.
    expect(discipline).toContain('Rulman ömrü: L10');
    expect(distPage('/makine/').texts('.courses li sub')).toContain('10');
  });

  it('tekrar sayfasının açıklaması unutanın kim olduğunu söyler', () => {
    // Boş kuyruğun görünen cümlesi istemcide yazılır; uçtan uca testte sınanır (concepts-cross.spec.ts).
    expect(attr(distPage('/tekrar/').one('meta[name="description"]'), 'content')).toBe(
      'Aralıklı tekrar kuyruğun: kartlar, sen tam unutmak üzereyken yeniden sorulur.',
    );
  });

  it('noindex taşıyan sayfalar robots.txt ile yasaklanmaz', () => {
    // Yasaklanan sayfa okunmaz; okunmayan sayfanın `noindex` etiketi de görülmez ve adres, içeriği
    // olmadan dizine girebilir.
    const robots = distFile('robots.txt');
    const disallowed = Array.from(robots.matchAll(/^Disallow:\s*(\S+)/gim), ([, rule = '']) => rule);
    const noindex = distUrls().filter((url) =>
      distPage(url)
        .all('meta[name="robots"]')
        .some((meta) => /noindex/.test(attr(meta, 'content') ?? '')),
    );
    for (const url of ['/tekrar/', '/cevrimdisi/']) {
      expect(noindex, url).toContain(url);
      expect(distSource(url), url).toMatch(/<meta name="robots" content="noindex"/);
    }
    for (const url of noindex) expect(disallowed.filter((rule) => url.startsWith(rule)), url).toEqual([]);
  });

  it('formüller tek KaTeX sürümüyle üretilir: hiçbir sayfada eski sınıf adı yoktur', () => {
    const withMath = distUrls().filter((url) => distSource(url).includes('class="katex"'));
    expect(withMath.length).toBeGreaterThan(0);
    for (const url of withMath) expect(distSource(url), url).not.toMatch(/class="(base|strut|sizing)[ "]/);
  });
});

describe('tekrar kartları (veri/kartlar.json)', () => {
  const cards = (): Record<string, { front?: string; back?: string }> =>
    JSON.parse(distFile('veri/kartlar.json')) as Record<string, { front?: string; back?: string }>;

  it('kart dosyası her kavramın kartlarını kendi önekiyle taşır; sahipsiz kart yoktur', () => {
    const keys = Object.keys(cards());
    for (const concept of PAGES) {
      const own = keys.filter((key) => key.startsWith(`${concept.data.canonical_id}#`));
      expect(own.sort(), concept.file).toEqual([...concept.cardKeys].sort());
      expect(own, concept.file).toHaveLength(concept.cards.flashcards.length);
    }
    // Dosyada sahipsiz kart yoktur; hiçbir kart iki kavrama birden sayılmaz.
    expect(PAGES.flatMap((concept) => concept.cardKeys).sort()).toEqual(keys.sort());
  });

  it('kartlarda uzun tire ve kısa tire yoktur', () => {
    for (const [key, card] of Object.entries(cards())) expect(JSON.stringify(card), key).not.toMatch(/[–—]/);
  });

  it('Bernoulli: her kart tek bilgi sorar; eski liste kartının kimliği başka soruya verilmez', () => {
    const all = cards();
    const keys = Object.keys(all).filter((key) => key.startsWith(`${BERNOULLI}#`));
    const fronts = keys.map((key) => all[key]?.front);
    expect(fronts).toHaveLength(pageOf(BERNOULLI).cards.flashcards.length);
    // Beş maddelik "bütün varsayımlar" kartı yok; yerine tek bilgilik üç kart var.
    expect(fronts.join('\n')).not.toContain('hangi varsayımlar');
    expect(fronts).toContainEqual(expect.stringContaining('hangi Mach sayısına kadar'));
    expect(fronts).toContainEqual(expect.stringContaining('pompanın girişi ile çıkışı arasında'));
    expect(fronts).toContainEqual(expect.stringContaining('su jetinin içindeki basınç'));
    // Ölçek kartı koşulunu taşır: debi sabit değilse "çap yarıya, hız 4 katına" doğru olmaz.
    expect(fronts).toContainEqual(expect.stringMatching(/^Debi sabitken boru çapı yarıya inerse/));
    // Kart anahtarı tekrar geçmişini taşır; eski kartın geçmişi yeni bir soruya geçmemeli.
    expect(keys.filter((key) => key.endsWith('#f2'))).toEqual([]);
  });
});
