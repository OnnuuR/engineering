import { tieUnits } from '../format';

/** Bu eklentinin baktığı kadar mdast düğümü. */
interface MarkdownNode {
  type: string;
  value?: string;
  children?: MarkdownNode[];
}

/**
 * MDX gövdesindeki düz metne, içerik şemasının YAML metinlerine uyguladığı kuralı uygular: değer ile
 * birimi, katsayı ve karşılaştırma işleci satır sonunda ayrılmaz (`tieUnits`). Yazar "5 kPa" diye sıradan
 * boşlukla yazar. Kaynakta satır sonuna denk gelen boşluk da sayılır; formüller (`math`, `inlineMath`) ve
 * kod kendi düğüm türlerindedir, dokunulmaz. Sınayan: tests/unit/remark-tie-units.test.ts ve derlenmiş
 * sayfanın taraması (tests/build/dist.test.ts).
 */
export function remarkTieUnits() {
  return function tie(node: MarkdownNode): void {
    if (node.type === 'text' && node.value !== undefined) node.value = tieUnits(node.value.replace(/(\d)[ \t]*\n[ \t]*/g, '$1 '));
    for (const child of node.children ?? []) tie(child);
  };
}
