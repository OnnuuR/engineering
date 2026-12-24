import type { Page } from '@playwright/test';

/**
 * Sayfada koşar. Adalarda iki sözcüğün arasında duran, yalnızca boşluktan oluşan metin düğümleri: iki yanında da aynı
 * satırın okunan yazısı vardır ve ekranda yer tutar. Satır sonuna denk gelen boşluk yer tutmaz, sayılmaz.
 */
function wordGaps(): Text[] {
  const lines = new Map<Element, Text[]>();
  for (const island of document.querySelectorAll('astro-island')) {
    const walker = document.createTreeWalker(island, NodeFilter.SHOW_TEXT);
    while (walker.nextNode()) {
      const text = walker.currentNode as Text;
      let box = text.parentElement!;
      if (box.closest('svg, [inert], [aria-hidden="true"]') || !box.checkVisibility({ visibilityProperty: true })) continue;
      while (/^(inline|contents)$/.test(getComputedStyle(box).display)) box = box.parentElement!;
      lines.set(box, [...(lines.get(box) ?? []), text]);
    }
  }
  const range = document.createRange();
  const isWord = (text: Text) => text.data.trim() !== '';
  const isPainted = (text: Text) => {
    range.selectNode(text);
    return range.getBoundingClientRect().width > 0;
  };
  return [...lines.values()].flatMap((texts) =>
    texts.slice(texts.findIndex(isWord), texts.findLastIndex(isWord)).filter((text) => !isWord(text) && isPainted(text)),
  );
}

/**
 * Ekranda iki sözcüğü ayıran, ekran okuyucuya ise ulaşmayan boşluklar; her biri geçtiği yazıyla. Boş dizi temizdir.
 *
 * Svelte `{@render}`, `{#if}` ve `{#each}`in ardına bir yorum düğümü bırakır. Chromium, yalnızca boşluktan oluşan metin
 * düğümünü yorumun yanında erişilebilirlik ağacına almaz: ekranda "Kütle m" yazan kaydırıcının adı "Kütlem" olur. axe da
 * Playwright da adı kendisi hesaplar ve o boşluğu sayar; kusuru yalnızca tarayıcının kendi ağacı gösterir.
 *
 * Çaresi, boşluğu komşu metnin içine yazmaktır (src/components/ui/symbols.svelte.ts).
 */
export async function lostSpaces(page: Page): Promise<string[]> {
  const cdp = await page.context().newCDPSession(page);
  try {
    const { result: gaps, exceptionDetails } = await cdp.send('Runtime.evaluate', { expression: `(${wordGaps})()` });
    // Sayfada fırlayan hata boş dizi gibi görünür ve denetim sessizce geçerdi.
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    const { result: entries } = await cdp.send('Runtime.getProperties', { objectId: gaps.objectId!, ownProperties: true });
    const lost: string[] = [];
    // Dizinin öğeleri düğümdür; `length`in nesne kimliği yoktur.
    for (const objectId of entries.flatMap(({ value }) => value?.objectId ?? [])) {
      const { nodes } = await cdp.send('Accessibility.getPartialAXTree', { objectId, fetchRelatives: false });
      if (nodes[0]?.ignored === false) continue;
      const { result: around } = await cdp.send('Runtime.callFunctionOn', {
        objectId,
        functionDeclaration: 'function () { return this.parentElement.textContent; }',
      });
      lost.push(String(around.value).replace(/\s+/g, ' ').trim().slice(0, 80));
    }
    return lost;
  } finally {
    await cdp.detach();
  }
}
