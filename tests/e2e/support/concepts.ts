import { readdirSync } from 'node:fs';
import { START_CONCEPT } from '@/config/site';
import type { ConceptFixture, PageFixture } from './fixture';
import { BERNOULLI } from './pages/bernoulli-denklemi';
import { HIDROSTATIK } from './pages/hidrostatik-basinc';

/**
 * Kavram sayfalarının listeleri. Her sayfanın fikstürü kendi dosyasındadır (`pages/<slug>.ts`) ve listeler
 * dizinden kurulur: yeni sayfa bir dosya ekler, burası değişmez. Her kavram sayfasında geçerli olması
 * gereken testler `PAGES` üzerinde döner, simülasyonu sınayanlar `CONCEPTS` üzerinde.
 *
 * Yalnızca dondurulmuş iki fikstür buradan adıyla verilir; bir sayfayı adıyla anan spec dosyası fikstürü
 * sayfanın kendi dosyasından alır.
 */
export * from './fixture';
export { BERNOULLI, HIDROSTATIK };

const DIRECTORY = new URL('./pages/', import.meta.url);

/** Dosyanın dışa aktardığı tek fikstür; yanındaki yardımcılar işlevdir. */
async function fixtureIn(file: string): Promise<PageFixture> {
  const exported = Object.values((await import(new URL(file, DIRECTORY).href)) as Record<string, unknown>);
  const [fixture, ...rest] = exported.filter((value) => typeof value === 'object');
  if (!fixture || rest.length > 0) throw new Error(`support/pages/${file}: tek bir fikstür dışa aktarmalı`);
  return fixture as PageFixture;
}

const files = readdirSync(DIRECTORY).filter((file) => file.endsWith('.ts'));

/** Bütün kavram sayfaları, adres sırasıyla, simülasyonsuzlar da: yalnızca sayfaya bakan testler bunun üzerinde döner. */
export const PAGES: readonly PageFixture[] = (await Promise.all(files.map(fixtureIn))).sort((a, b) => (a.url < b.url ? -1 : 1));

/** Simülasyonlu sayfalar, aynı sırayla. */
export const CONCEPTS: readonly ConceptFixture[] = PAGES.filter((page): page is ConceptFixture => page.sim !== null);

const startFixture = CONCEPTS.find((concept) => concept.id === START_CONCEPT);
if (!startFixture) throw new Error(`Başlangıç kavramının fikstürü yok: ${START_CONCEPT}`);
/** Ana sayfadaki düğmenin ve boş tekrar kuyruğunun götürdüğü kavram (`src/config/site.ts`). */
export const START: ConceptFixture = startFixture;

/**
 * Şablon katmanını süren testlerin dondurulmuş fikstürleri. Yeni bir kavram sayfası bu listeye
 * girmez: şablonun her dalı bu iki sayfadan birinde yürür. Yalnızca Hidrostatik'te kapı figürü ve
 * cümle uzunluğunda kapı seçenekleri, yalnızca Bernoulli'de geçerlilik işaretleri ve Derinleş
 * içindeki formüller vardır. Tek istisna simülasyonsuz daldır (`GUNLUK`): onu, `PAGES` üzerinde dönen
 * testler yürütür. Girdisi sayfanın kendi içeriği olan testler `PAGES` ve `CONCEPTS` üzerinde döner.
 */
export const FIXTURES: readonly [ConceptFixture, ...ConceptFixture[]] = Object.freeze([HIDROSTATIK, BERNOULLI] as const);

/** Tek sayfada yürüyen şablon testlerinin fikstürü: geçerlilik ve Derinleş formülleri yalnızca bu sayfada vardır. */
export const TEMPLATE_FIXTURE: ConceptFixture = BERNOULLI;

/**
 * Simülasyon başına bir sayfa: görünüm sözleşmesini (`SimViewProps`) sınayan testler sayfalar
 * değil simülasyonlar üzerinde döner. Aynı simülasyonu kullanan yeni bir sayfa test eklemez;
 * yeni bir simülasyonu taşıyan ilk sayfa kendiliğinden buraya girer. Dondurulmuş sayfalar önce gelir:
 * onların simülasyonunu kullanan yeni bir sayfa, adresi önde olsa da yerlerini almaz.
 * `view` çizimi taşıyan parçanın adıdır (`VenturiView`), test adlarında geçer.
 */
export const SIMS: ReadonlyArray<{ view: string; concept: ConceptFixture }> = [...FIXTURES, ...CONCEPTS]
  .filter((concept, index, all) => all.findIndex((other) => other.sim === concept.sim) === index)
  .map((concept) => ({ view: /(\w+View)/.exec(concept.viewChunk.source)?.[1] ?? concept.key, concept }));
