import { describe, expect, it } from 'vitest';
import { SIM_KEYS } from '@/lib/sim/registry';
import { entryChunks, readChunk, readChunks, staticGraph } from './support/chunks';
import { distPage, distUrls } from './support/dist';
import { attr } from './support/html';

/**
 * Bir kavram sayfası yalnızca kendi simülasyonunun tanımını ve fiziğini indirir (src/lib/sim/page-sim.ts).
 * Bozulması sayfada görünmez: tarayıcı kodu bütün tanımları toplayan kaydı (`registry.ts`) ya da tek bir
 * tanımı durağan içe aktarırsa her şey çalışır, ama her sayfa her yeni simülasyonla ağırlaşır. 17
 * simülasyonda ortak parça bu yüzden 91,5 KB'tı. Burada derlenmiş parçaların içe aktarma grafiği okunur.
 */
const chunks = readChunks();
const simsIn = (files: readonly string[]) => files.flatMap((file) => chunks.get(file)!.sims.map((key) => `${key} (${file})`));
/** Anahtarın tanımını taşıyan parçalar */
const definedIn = (key: string) => [...chunks].filter(([, chunk]) => chunk.sims.includes(key)).map(([file]) => file);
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
      const view = [...chunks.keys()].filter((file) => file.startsWith(`_astro/${key.charAt(0).toUpperCase()}${key.slice(1)}View.`));
      expect(view, `${key}: görünümün parçası`).toHaveLength(1);
      expect(simsIn(staticGraph(chunks, [definition!, ...view])), key).toEqual([`${key} (${definition})`]);
    }
  });

  it('hiçbir sayfanın kendiliğinden indirdiği parçalarda tanım yoktur', () => {
    for (const url of distUrls()) expect(simsIn(staticGraph(chunks, entryChunks(url))), url).toEqual([]);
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
