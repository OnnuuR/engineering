import { selectAll, selectOne, type Options } from 'css-select';
import { parse, type DefaultTreeAdapterMap } from 'parse5';

/**
 * Derlenmiş HTML'in okunması: tarayıcıların kullandığı ayrıştırıcı (parse5) ve CSS seçicileri
 * (css-select). Sayfa çalıştırılmaz; burada okunan, betik çalışmadan önce sunulan işaretlemedir.
 * Yalnızca istemcide üretilen metin (ör. boş tekrar kuyruğunun cümlesi) burada yoktur; o
 * denetimler uçtan uca testlerde kalır.
 */
type Node = DefaultTreeAdapterMap['node'];
export type Element = DefaultTreeAdapterMap['element'];

const isElement = (node: Node): node is Element => 'tagName' in node;
const childrenOf = (node: Node): Node[] => {
  if (isElement(node) && node.tagName === 'template') return (node as DefaultTreeAdapterMap['template']).content.childNodes;
  return 'childNodes' in node ? node.childNodes : [];
};

/** Düğümün metni, tarayıcının `textContent`i gibi: alt düğümlerin metinleri sırayla. */
export function textOf(node: Node): string {
  if (node.nodeName === '#text') return (node as DefaultTreeAdapterMap['textNode']).value;
  return childrenOf(node).map(textOf).join('');
}

const adapter: NonNullable<Options<Node, Element>['adapter']> = {
  isTag: isElement,
  getAttributeValue: (element, name) => element.attrs.find((attribute) => attribute.name === name)?.value,
  getChildren: childrenOf,
  getName: (element) => element.tagName,
  getParent: (node) => node.parentNode ?? null,
  getSiblings: (node) => {
    const parent = 'parentNode' in node ? node.parentNode : null;
    return parent ? childrenOf(parent) : [node];
  },
  getText: textOf,
  hasAttrib: (element, name) => element.attrs.some((attribute) => attribute.name === name),
  removeSubsets: (nodes) =>
    nodes.filter((node, index) => {
      if (nodes.indexOf(node) !== index) return false;
      let parent: Node | null = 'parentNode' in node ? (node.parentNode as Node | null) : null;
      while (parent) {
        if (nodes.includes(parent)) return false;
        parent = 'parentNode' in parent ? (parent.parentNode as Node | null) : null;
      }
      return true;
    }),
};

export interface Html {
  /** Seçiciye uyan bütün öğeler, belgedeki sırayla. */
  all(selector: string, within?: Element): Element[];
  /** Seçiciye uyan ilk öğe; yoksa test açık bir iletiyle düşer. */
  one(selector: string, within?: Element): Element;
  /** Seçiciye uyan öğelerin metinleri. */
  texts(selector: string, within?: Element): string[];
}

export function parseHtml(source: string, where: string): Html {
  const document = parse(source);
  const all = (selector: string, within?: Element) => selectAll(selector, within ?? document, { adapter });
  return {
    all,
    one(selector, within) {
      const found = selectOne(selector, within ?? document, { adapter });
      if (!found) throw new Error(`${where}: "${selector}" seçicisine uyan öğe yok`);
      return found;
    },
    texts: (selector, within) => all(selector, within).map(textOf),
  };
}

export const attr = (element: Element, name: string): string | undefined => adapter.getAttributeValue(element, name);

/**
 * Öğenin altındaki metin düğümleri, belgedeki sırayla; verilen öğelerin içi atlanır. Ağaç değiştirilmez; çıkarılan
 * öğelerin metni yalnızca bu okumada atlanır.
 */
export function textNodes(element: Element, removed: Element[]): string[] {
  const skip = new Set<Node>(removed);
  const walk = (node: Node): string[] => {
    if (skip.has(node)) return [];
    if (node.nodeName === '#text') return [(node as DefaultTreeAdapterMap['textNode']).value];
    return childrenOf(node).flatMap(walk);
  };
  return walk(element);
}

/** Öğenin metni, verilen alt öğeler çıkarılmış olarak (ör. hesaplanan değerler ve formüller). */
export const textWithout = (element: Element, removed: Element[]): string => textNodes(element, removed).join('');
