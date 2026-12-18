/**
 * Derinleş katmanının kapıları: başlıkları ve kapalı kapının özetinde görünen kısa tanıtım
 * satırları. Satırlar elle yazılmaz, içerikten hesaplanır: ilk öğenin adı ve kalanların sayısı
 * ("Sıvı tabana ağırlığı kadar basar · +2"). İçerik değişince satır da kendiliğinden değişir.
 *
 * Saf modüldür: şablon (`[concept].astro`) ve birim testleri aynı hesabı kullanır. Girdi tipleri
 * dardır; Astro'nun koleksiyon verisi olduğu gibi verilebilir.
 */

/**
 * Kapıların kimlikleri, sayfadaki sırasıyla; bölümlerin eski kimlikleridir. Şablon kapıları bu
 * kimliklerle çizer (`Door` yalnızca bunları kabul eder) ve aynı listeyi başlıktaki satır içi
 * betiğe yazar: boyamayı yalnızca kayıttaki bir kimlik gerçekten bir kapıysa bekletir.
 */
export const DOOR_IDS = ['yanilgilar', 'uygulamalar', 'ornek', 'turetim', 'kaynaklar'] as const;

export type DoorId = (typeof DOOR_IDS)[number];

/** Özet satırındaki parçaların ayracı. */
const SEPARATOR = ' · ';

export interface DoorContent {
  misconceptions: ReadonlyArray<{ title: string }>;
  applications: ReadonlyArray<{ title: string }>;
  worked: { steps: number; fadedFields: number };
  /** Derinleş formülleri (`depth: true`), sayfadaki sırasıyla */
  depthFormulas: ReadonlyArray<{ label: string }>;
  derivationSteps: number;
  assumptions: number;
  breaks: number;
  sources: number;
  /** Sayfa henüz hakem incelemesinden geçmedi: inceleme notu kaynaklar kapısındadır. */
  reviewPending: boolean;
}

/** İlk öğenin adı ve kalanların sayısı: "Baraj", "Baraj · +3". */
export function firstAndRest(titles: ReadonlyArray<string>): string {
  const [first, ...rest] = titles;
  if (first === undefined) return '';
  return rest.length > 0 ? `${first}${SEPARATOR}+${rest.length}` : first;
}

/** Sıfır olmayan sayıları birimleriyle birleştirir: "4 adım · 5 varsayım". */
function counts(entries: ReadonlyArray<readonly [number, string]>): string[] {
  return entries.filter(([count]) => count > 0).map(([count, unit]) => `${count} ${unit}`);
}

/** Türetim kapısının başlığı: derinleş formülü varsa onları da anar. Kimlik her durumda `turetim`. */
export function derivationDoorTitle(hasDepthFormulas: boolean): string {
  return hasDepthFormulas ? 'Diğer formüller, türetim ve sınırlar' : 'Türetim ve sınırlar';
}

/** Her kapının özet satırı. Gösterecek bir şeyi olmayan kapının satırı boştur. */
export function doorTeasers(content: DoorContent): Record<DoorId, string> {
  const derivation = [
    content.depthFormulas.map((formula) => formula.label).join(', '),
    ...counts([
      [content.derivationSteps, 'adım'],
      [content.assumptions, 'varsayım'],
      [content.breaks, 'sınır'],
    ]),
  ];
  const example = [
    ...counts([[content.worked.steps, 'adım']]),
    content.worked.fadedFields > 0 ? `Sıra sende: ${content.worked.fadedFields} soru` : '',
  ];
  // Kaynaklar kapısının ilk öğesi, varsa, sayfa başındaki etiketin götürdüğü inceleme notudur.
  const sources = [content.reviewPending ? 'Hakem incelemesi bekliyor' : '', ...counts([[content.sources, 'kaynak']])];
  const join = (parts: string[]) => parts.filter((part) => part !== '').join(SEPARATOR);
  return {
    yanilgilar: firstAndRest(content.misconceptions.map((m) => m.title)),
    uygulamalar: firstAndRest(content.applications.map((a) => a.title)),
    ornek: join(example),
    turetim: join(derivation),
    kaynaklar: join(sources),
  };
}
