import type { Locator, Page } from '@playwright/test';
import { symbolParts } from '@/lib/symbols';
import { LATEX, META, READ_ATTRIBUTES, SAME_AS_WORD, symbolProblems, UNREAD, UNSEEN } from '../../build/support/symbols';
import { RAW_SUB, writtenSub } from '../../unit/support/label-runs';
import { canvas, recordedFrame } from './canvas';
import { PAGES } from './concepts';

/** Metnin kaynaktaki yazımı, tek biçimde: `ωₙ` ile `ω_n` aynı simgedir. */
export const asWritten = (text: string): string =>
  symbolParts(text)
    .map((part, i) => (i % 2 ? writtenSub(part) : part))
    .join('');

/**
 * Öğelerin yazısı, kaynaktaki yazımıyla: `T<sub>H</sub>` → `T_H`; `asWritten` ile karşılaştırılır. İşaretlenmeden kalan alt
 * simge kaynağa uymaz: düz "T_H" "T«_»H", düz "v₁" "v«₁»" okunur.
 */
export async function written(items: Locator): Promise<string[]> {
  const texts = await items.evaluateAll((elements) =>
    elements.map((element) => {
      const copy = element.cloneNode(true) as Element;
      for (const sub of copy.querySelectorAll('sub')) sub.textContent = `\0${sub.textContent}\0`;
      return (copy.textContent ?? '').replace(/\s+/g, ' ').trim();
    }),
  );
  const plain = new RegExp(RAW_SUB, 'gu');
  return texts.map((text) => text.split('\0').map((part, i) => (i % 2 ? writtenSub(part) : part.replace(plain, '«$&»'))).join(''));
}

interface Rules {
  unread: string;
  unseen: string;
  attributes: readonly string[];
  meta: string;
  latex: string;
}

/** Sayfada koşar: öğrenciye ulaşan metin, yargının ayırdığı gibi (`PageTexts`), ve sayfanın LaTeX'i. */
function readPage({ unread, unseen, attributes, meta, latex }: Rules) {
  const texts = { seen: [] as string[], unseen: [] as string[] };
  const walker = document.createTreeWalker(document.documentElement, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const { data, parentElement } = walker.currentNode as Text;
    if (data.trim() === '' || parentElement!.closest(unread)) continue;
    texts[parentElement!.closest(unseen) ? 'unseen' : 'seen'].push(data);
  }
  const all = (selector: string) => [...document.querySelectorAll(selector)].filter((element) => !element.closest(unread));
  for (const name of attributes) texts.unseen.push(...all(`[${name}]`).map((element) => element.getAttribute(name)!));
  texts.unseen.push(...all(meta).map((element) => element.getAttribute('content')!));
  return {
    ...texts,
    // Önündeki yazının son harfleriyle: tabanın bütünü mü (`NPSH`) son harfi mi (`ρgh`) olduğunu yargı ayırır.
    drawn: all('sub').map((sub) => `${/\p{L}*$/u.exec(sub.previousSibling?.textContent ?? '')![0]}_{${sub.textContent}}`),
    latex: [...document.querySelectorAll(latex)].map((formula) => formula.textContent).join('\n'),
  };
}

/**
 * Açık sayfanın yazım sorunları (`symbolProblems`): ham `_`, işaretlenmemiş `₁` ve sayfanın kendi formülünde alt simgeli
 * olduğu hâlde bitişik yazılmış büyüklük. Çizim kaydediliyorsa (`recordCanvas`) tuvalin yazıları da okunur.
 */
export async function wrongSymbols(page: Page): Promise<string[]> {
  const rules: Rules = { unread: UNREAD, unseen: UNSEEN, attributes: READ_ATTRIBUTES, meta: META, latex: LATEX };
  const { latex, drawn, ...texts } = await page.evaluate(readPage, rules);
  const recorded = (await canvas(page).count()) > 0 && (await page.evaluate(() => '__frame' in window));
  const labels = recorded ? (await recordedFrame(page)).texts.map(({ text }) => text) : [];
  const slug = new URL(page.url()).pathname.split('/').at(-2) ?? '';
  return symbolProblems({ ...texts, drawn: [...drawn, ...labels] }, latex, { words: SAME_AS_WORD[slug], titles: PAGES.map(({ title }) => title) });
}
