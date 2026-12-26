/**
 * Dokununca açıklama: formüldeki her sembol (`[data-sym]`) ve metindeki terimler (`.term`). Açıklamalar sayfaya derlemede
 * yazılan listeden okunur (`script[data-explain]`). Terimler burada işaretlenir: sözlükteki terimin her bölümdeki ilk
 * geçişi. Betik yoksa sayfa yine okunur; sembollerin listesi formülün altında zaten yazılıdır.
 */
interface SymbolNote { name: string; plain: string; sub?: string; unit?: string; feel?: string }
interface TermNote { id: string; title: string; plain: string; match: string[] }

/** Bu öğelerin içindeki metin işaretlenmez: kendi işi olan ya da ad taşıyan yerler. */
const SKIP = 'a, button, summary, h1, h2, h3, label, legend, figcaption, .katex, svg, .tag, .eyebrow, .term, input, code, noscript, .symbols, .glossary, .toc';

export function initExplain(): void {
  const source = document.querySelector('script[data-explain]');
  const balloon = document.querySelector<HTMLElement>('#aciklama-balonu');
  if (!source?.textContent || !balloon) return;
  const { symbols, terms } = JSON.parse(source.textContent) as { symbols: SymbolNote[]; terms: TermNote[] };

  const owner = new Map(terms.flatMap(({ id, match }) => match.map((stem) => [stem, id] as const)));
  const stems = [...owner.keys()].sort((a, b) => b.length - a.length).map((stem) => stem.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+'));
  const pattern = stems.length > 0 ? new RegExp(`(?<![\\p{L}\\p{N}])(${stems.join('|')})\\p{L}*`, 'giu') : null;

  const mark = (root: Element) => {
    if (!pattern) return;
    const seen = new Set<string>();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const nodes: Text[] = [];
    while (walker.nextNode()) nodes.push(walker.currentNode as Text);
    for (const node of nodes) {
      if (!node.parentElement || node.parentElement.closest(SKIP)) continue;
      const pieces: (string | HTMLElement)[] = [];
      let at = 0;
      for (const found of node.data.matchAll(pattern)) {
        const id = owner.get(found[1]!.toLocaleLowerCase('tr').replace(/\s+/g, ' '));
        if (!id || seen.has(id)) continue;
        seen.add(id);
        const term = document.createElement('span');
        term.className = 'term';
        term.role = 'button';
        term.tabIndex = 0;
        term.dataset.term = id;
        term.textContent = found[0];
        pieces.push(node.data.slice(at, found.index), term);
        at = found.index + found[0].length;
      }
      if (pieces.length > 0) node.replaceWith(...pieces, node.data.slice(at));
    }
  };

  const open = (target: HTMLElement) => {
    const note = target.dataset.sym === undefined ? undefined : symbols[Number(target.dataset.sym)];
    const term = terms.find(({ id }) => id === target.dataset.term);
    if (!note && !term) return;
    const glyph = balloon.querySelector<HTMLElement>('.glyph')!;
    glyph.replaceChildren(...(note ? [target.cloneNode(true)] : []));
    balloon.querySelector('strong')!.textContent = note?.name ?? term!.title;
    balloon.querySelector('.unit')!.textContent = note?.unit ?? '';
    balloon.querySelector('.plain')!.textContent = note?.plain ?? term!.plain;
    balloon.querySelector('.more')!.textContent = [note?.sub, note?.feel].filter(Boolean).join(' ');
    balloon.showPopover();
    // Dokunulan yerin altında; sığmazsa üstünde. Ekranın kenarından taşmaz.
    const spot = target.getBoundingClientRect();
    const { width, height } = balloon.getBoundingClientRect();
    const left = Math.min(Math.max(spot.left + spot.width / 2 - width / 2, 12), document.documentElement.clientWidth - width - 12);
    const below = spot.bottom + 10;
    balloon.style.left = `${left}px`;
    balloon.style.top = `${below + height < window.innerHeight - 8 ? below : Math.max(8, spot.top - height - 10)}px`;
  };

  for (const section of document.querySelectorAll('[data-concept-root] section')) mark(section);
  // Adalar sonradan gelir (canlı anlatımın altyazıları); hazır olunca kendilerini bildirirler.
  document.addEventListener('atlas:explain', ({ target }) => target instanceof Element && mark(target));
  document.addEventListener('click', ({ target }) => {
    const spot = target instanceof Element ? target.closest<HTMLElement>('[data-sym], .term') : null;
    if (spot) open(spot);
  });
  document.addEventListener('keydown', (event) => {
    if ((event.key !== 'Enter' && event.key !== ' ') || !(event.target instanceof HTMLElement) || !event.target.matches('.term')) return;
    event.preventDefault();
    open(event.target);
  });
}
