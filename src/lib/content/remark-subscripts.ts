import { symbolParts } from '../symbols';

/** Bu eklentinin baktığı ve ürettiği kadar mdast düğümü. */
interface MarkdownNode {
  type: string;
  value?: string;
  children?: MarkdownNode[];
  data?: object;
}

const text = (value: string): MarkdownNode => ({ type: 'text', value });
/** Markdown'da alt simge düğümü yoktur; HTML'e hangi etiketle çevrileceğini `hName` söyler. */
const subscript = (value: string): MarkdownNode => ({ type: 'subscript', data: { hName: 'sub' }, children: [text(value)] });

/**
 * MDX gövdesindeki `T_H` gerçek alt simge olur (yazım: `src/lib/symbols.ts`). Yalnızca `text` düğümüne bakılır: formül
 * (`math`, `inlineMath`), kod ve bağlantının adresi kendi alanlarındadır, dokunulmaz. `remarkTieUnits`ten sonra koşar: o,
 * "A₂ = 5" yazısını tek parça görmelidir. Gövdede `{ }` ifade sayıldığı için süslü parantez kaçışla yazılır: `σ_\{x′\}`.
 */
export function remarkSubscripts() {
  return function walk(node: MarkdownNode): void {
    if (!node.children) return;
    node.children.forEach(walk);
    node.children = node.children.flatMap((child) =>
      child.type === 'text' ? symbolParts(child.value ?? '').map((part, i) => (i % 2 ? subscript(part) : text(part))) : [child],
    );
  };
}
