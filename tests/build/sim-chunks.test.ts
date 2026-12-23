import { describe, expect, it } from 'vitest';
import { SIM_KEYS } from '@/lib/sim/registry';
import { entryChunks, moduleScripts, readChunk, readChunks, requestSteps, staticGraph } from './support/chunks';
import { distPage, distUrls } from './support/dist';
import { attr } from './support/html';

/**
 * Bir kavram sayfası yalnızca kendi simülasyonunun tanımını ve fiziğini indirir (src/lib/sim/page-sim.ts).
 * Bozulması sayfada görünmez: tarayıcı kodu bütün tanımları toplayan kaydı (`registry.ts`) ya da başka bir
 * simülasyonun tanımını içe aktarırsa, durağan ya da dinamik, her şey çalışır, ama her sayfa her yeni
 * simülasyonla ağırlaşır. 17 simülasyonda ortak parça bu yüzden 91,5 KB'tı. Burada derlenmiş parçaların içe
 * aktarma grafiği okunur: hangi parça hangi tanımı getirebilir. Yükleyicinin çalışırken kaç tanım istediği
 * grafikte yoktur; onu tests/unit/page-sim.test.ts ve tarayıcıda tests/e2e/site-layout.spec.ts sınar.
 */
const chunks = readChunks();
const simsIn = (files: readonly string[]) => files.flatMap((file) => chunks.get(file)!.sims.map((key) => `${key} (${file})`));
/** Anahtarın tanımını taşıyan parçalar */
const definedIn = (key: string) => [...chunks].filter(([, chunk]) => chunk.sims.includes(key)).map(([file]) => file);
/** Anahtarın görünümünü taşıyan parçalar */
const viewsOf = (key: string) => [...chunks.keys()].filter((file) => file.startsWith(`_astro/${key.charAt(0).toUpperCase()}${key.slice(1)}View.`));
/** Yükleyicinin parçası (`page-sim.ts`): her tanımı isteyebilen parça */
const LOADER = [...chunks].filter(([, chunk]) => SIM_KEYS.every((key) => chunk.dynamicImports.includes(definedIn(key)[0]!))).map(([file]) => file);
const simOfPage = (url: string) => distPage(url).all('[data-concept-root]').map((root) => attr(root, 'data-sim'))[0];
const SIM_PAGES = distUrls().filter((url) => simOfPage(url));

it('okuyucu tanımı, içe aktarmaları ve üst düzey `await`i küçültülmüş kodda tanır', () => {
  // Aşağıdaki denetimlerin çoğu "yok" der: okuyucu hiçbir şey bulamasaydı hepsi boş yere geçerdi.
  const source = [
    'import{t as e}from"./store.A.js";import"./b.js";export*from"./c.js";',
    'var n={key:`mohr`,params:[],solve(e){return e}},r={key:`tab`},i=()=>import(`./mohr.sim.B.js`);',
    'async function a(){await i()}export{n as mohrSim,a as then};',
  ].join('');
  const chunk = { imports: ['_astro/store.A.js', '_astro/b.js', '_astro/c.js'], dynamicImports: ['_astro/mohr.sim.B.js'], exports: ['mohrSim', 'then'], sims: ['mohr'] };
  expect(readChunk('_astro/x.js', source)).toEqual({ ...chunk, topLevelAwait: false });
  expect(readChunk('_astro/x.js', `${source}var o=await i();`)).toEqual({ ...chunk, topLevelAwait: true });
});

describe('simülasyon tanımları', () => {
  it('her tanım tek bir parçadadır; kendisinin ve görünümünün durağan içe aktardıkları arasında başka tanım yoktur', () => {
    expect(SIM_KEYS.length).toBeGreaterThan(0);
    for (const key of SIM_KEYS) {
      const [definition, ...others] = definedIn(key);
      expect(definition, `${key}: tanımın parçası bulunamadı (tanım, \`key\` alanı düz metin olan bir nesnedir)`).toBeDefined();
      expect(others, key).toEqual([]);
      const view = viewsOf(key);
      expect(view, `${key}: görünümün parçası`).toHaveLength(1);
      expect(simsIn(staticGraph(chunks, [definition!, ...view])), key).toEqual([`${key} (${definition})`]);
    }
  });

  it('hiçbir sayfanın kendiliğinden indirdiği parçalarda tanım yoktur', () => {
    for (const url of distUrls()) expect(simsIn(staticGraph(chunks, entryChunks(url))), url).toEqual([]);
  });

  it('hiçbir parça birden çok tanım getirmez', () => {
    // Dinamik içe aktarma tembel görünür, ama tarayıcı kodunda `await import('…/registry')` bütün tanımları
    // birden indirir: istenen parça onların hepsini durağan içe aktarır.
    for (const file of chunks.keys()) expect(simsIn(staticGraph(chunks, [file])).length, file).toBeLessThanOrEqual(1);
  });

  it('tanımları yalnızca yükleyicinin parçası ister, her birini bir kez', () => {
    // Başka bir yerdeki `import('…/siphon.sim')` tek tanım getirir, ama sayfanın kendi tanımı olmayabilir. Görünümü
    // isteyen parça sayılmaz: görünüm kendi tanımını getirir, başkasınınkini getirmediği yukarıda sınanır.
    const views = SIM_KEYS.flatMap(viewsOf);
    const requests = [...chunks].flatMap(([file, chunk]) =>
      chunk.dynamicImports
        .filter((target) => !views.includes(target))
        .flatMap((target) => simsIn(staticGraph(chunks, [target])).map((sim) => ({ file, sim }))),
    );
    expect(LOADER).toHaveLength(1);
    expect([...new Set(requests.map(({ file }) => file))]).toEqual(LOADER);
    expect(requests.map(({ sim }) => sim).sort()).toEqual(SIM_KEYS.map((key) => `${key} (${definedIn(key)[0]})`).sort());
  });

  it('tanımı isteyen betik, kendisi indikten sonra en çok bir ardışık istek bekler', () => {
    // Modül betiği durağan içe aktardıklarının hepsi inmeden çalışmaz ve betikler belgedeki sırayla çalışır. Sayfa
    // betiğininkiler art arda iki istekte iner (depo, ardından biçimlendirici); tanımı o isteseydi tahmin kapısı ve quiz
    // gecikmesi yüksek ağda bir gidiş dönüş geç kurulurdu (ADR-0008).
    for (const url of SIM_PAGES) {
      const scripts = moduleScripts(url);
      const requester = scripts.findIndex((script) => staticGraph(chunks, [script]).includes(LOADER[0]!));
      const awaited = staticGraph(chunks, scripts.slice(0, requester + 1));
      const steps = requestSteps(chunks, scripts);
      expect(Math.max(...awaited.map((file) => steps.get(file)!)) - 1, url).toBeLessThanOrEqual(1);
    }
  });

  it('simülasyonlu sayfa kendi tanımına dinamik içe aktarmayla ulaşır', () => {
    expect(SIM_PAGES.length).toBeGreaterThan(0);
    for (const url of SIM_PAGES) {
      const lazy = staticGraph(chunks, entryChunks(url)).flatMap((file) => chunks.get(file)!.dynamicImports);
      expect(staticGraph(chunks, lazy), url).toContain(definedIn(simOfPage(url)!)[0]);
    }
  });
});

describe('tanımı eşzamanlı isteyen adalar', () => {
  it('tanım inene dek bekler: laboratuvarın ve quizin parçası `then` dışa aktarır', () => {
    // `then` olmasa ada parçası iner inmez kurulurdu; tanım o sırada inmişse çalışır, inmemişse düşerdi:
    // hata yalnızca yavaş ağda, ara sıra görünürdü.
    for (const url of SIM_PAGES) {
      const islands = distPage(url).all('.lab-slot astro-island, .quiz-slot astro-island');
      expect(islands, url).toHaveLength(2);
      for (const island of islands) {
        const file = attr(island, 'component-url')!.replace(/^\//, '');
        expect(chunks.get(file)?.exports.sort(), `${url}: ${file}`).toEqual(['default', 'then']);
      }
    }
  });

  it('hiçbir parçada üst düzey `await` yoktur', () => {
    // Beklemenin kısa yolu gibi görünür, ama WebKit böyle bir modülü iki yer aynı anda isteyince ikincisini modül
    // bitmeden çalıştırabiliyor, önizleme paketi (scripts/preview-bundle.mjs) üretilemiyor ve paketleyici bütün
    // sitede parça birleştirmeyi kapatıyor. Yerine: `afterPageSim` (src/lib/sim/page-sim.ts).
    expect([...chunks].filter(([, chunk]) => chunk.topLevelAwait).map(([file]) => file)).toEqual([]);
  });
});
