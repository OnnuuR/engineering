# ADR-0007: Simülasyonsuz kavram sayfası (Katman C)

Tarih: 2026-12-22. Durum: kabul edildi. ADR-0001'deki "Katman C sayfa şablonu" ertelemesini kapatır.

## Bağlam

Onuncu sayfa, Günlük Hayatta Bernoulli: Doğru ve Yanlış Örnekler, yeni bir fizik öğretmez. Öğrencinin işi, bir iddiaya bakıp Bernoulli ilkesinin onu açıklayıp açıklamadığına karar vermektir. Bunun parametresi, hesaplanan büyüklüğü ve oynatılacak bir gösterisi yoktur. Şablon ise o güne kadar her sayfada bir simülasyon istiyordu: kapı kaydırıcıyı açar, formül çizimi vurgular, canlı değerler modelden gelir, testler `[data-sim-stage]` bekler.

## Karar

Şablona ikinci bir dal eklendi. `sim` alanı olmayan sayfa `tier: C` olmak ve `classify` alanını taşımak zorundadır.

- **Veri.** `classify`: ön adım (`before`), üç soru (`criteria`), örnekler (`items`) ve üç sorudan geçen iddiada yapılacak iş (`after`). Bir örneğin cevabını tek alan söyler: `stops`, iddianın takıldığı sorular. Hüküm ondan türetilir; metin ile hüküm ayrışamaz. `laterNo`, takılınan sorudan sonra cevabı yine "hayır" olan soruları taşır; hükmü değiştirmez, yalnızca sorunun cevabının doğru yazılmasını sağlar.
- **Etkileşim.** Öğrenci her örnekte ilk "hayır"ın hangi soruda çıktığını seçer. İki hakkı vardır, sayaca yalnızca ilk seçimde bilinen girer. Durum makinesi, sayaç, geri bildirim ve kayıt biçimi saf modüldedir (`src/lib/content/classify.ts`); `ClassifyLab.svelte` onu çizer. Tahmin kapısı ortaktır (`PredictGate.svelte`).
- **Şema.** Her örneğin küçük bir şeması vardır (`src/components/learn/classify-figures/`): karşılaştırılan iki yer baştan, aralarındaki yol hükümden sonra çizilir.
- **Kalan her şey aynıdır:** quiz, kartlar, kapılar, süre hesabı, tekrar kuyruğu, çevrim dışı çalışma.

## Gerekçe: dürüstlük

Sayfanın verecek bir simülasyonu yoktur ve bunu gizlemez. Liste etiketi "Alıştırma"dır, sayfa simülasyon sözü vermez, modelden gelmeyen bir sayı canlı değer gibi görünmez. Simülasyonsuz sayfada modele dayanan alanlar (`quantity`, canlı değer, hazır ayar, renkli terim) derleme hatasıdır.

## Reddedilen yollar

- **Sahte simülasyon sözleşmesi:** parametresi olmayan, `{ params: [], … }` döndüren bir kayıt. Şablon değişmezdi, ama sözleşmenin bütün garantileri (değişmezler, geçerlilik, gösteri) boş yere yeşil olur, bütçe de var olmayan bir simülasyon için pay verirdi.
- **Var olan bir simülasyonu yeniden kullanmak:** Venturi çizimi "gerçek" örnekleri gösterir, ama sayfanın konusu ilkenin açıklamadığı örneklerdir. Vantilatörü ya da dönen topu Venturi borusunda göstermek, sayfanın çürüttüğü hatayı yapmak olurdu.
- **Yalnızca düzyazı:** öğrenci karar vermeden cevabı okur; sayfanın kazandırmak istediği beceri çalışılmaz.

## Bedeller

- Şablonda `sim` ile `classify` arasında dallanma vardır. İki dal da derleme testlerinde ayrı bloklarda sınanır; hiçbir test koşul içinde atlanmaz.
- `PredictGate` iki adanın ortak parçası olunca stili ayrı bir dosyaya çıktı; küçük olduğu için her kavram sayfasına satır içi yazılır (sayfa başına 1851 bayt).
- `scripts/measure-reserve.mjs` ve uçtan uca yardımcılar `[data-case]` öğesini de tanır.

## Bekçiler

- `src/lib/content/validate.ts`: Katman A ve B'de simülasyonsuz sayfa, `sim` ile `classify`ın birlikte olması, hiç kullanılmayan soru, ikiden az "gerçek" örnek ve hep aynı düğmeye basanın örneklerin yarısından çoğunu bilmesi hatadır. Örneğin metinleri soru numarası, yön ya da takılınan yeri yazamaz.
- `tests/unit/classify.test.ts`: durum makinesi, sayaç, geri bildirim seçimi, kayıt.
- `tests/build/dist.test.ts`: simülasyonlu ve simülasyonsuz sayfa sayısını sabitler; yeni bir simülasyonsuz sayfa burada kırılır ve bu karar yeniden okunur. JavaScript kapalı görünüm de buradadır. Sonradan: sayı yerine içerik, fikstürdeki `sim` bildirimi ve derlenmiş sayfa karşılaştırılır; simülasyonsuz sayfa bunu `sim: null` ile bildirir ve Katman C olmak zorundadır.
- `tests/build/pages/gunluk-hayatta-bernoulli.test.ts` (ilk adı `tests/build/classify.test.ts`): bu sayfanın sayıları fizik işlevlerinden yeniden hesaplanır; soruların cevapları ve şemaların yerleşimi (`layouts.ts`) içerikle karşılaştırılır.
- Uçtan uca: yeni test yazılmadı. Yalnızca sayfaya bakan döngüler `PAGES` üzerinde, simülasyonu sınayanlar `CONCEPTS` üzerinde döner; sayfa `SAYFA_BASINA` payını (8) alır, `SIM_BASINA` payını almaz. Bütçe 231 + 5 × 6 + 8 × 10 = 341, liste 336'dır.

## Kapsam

Bugün planda başka simülasyonsuz sayfa yoktur: konu listelerinde (`src/content/topics/`) `tier: C` taşıyan tek kavram budur. Bu dal, simülasyonu yetişmeyen sayfa için kaçış yolu değildir. Bir kavramın değişen bir büyüklüğü varsa sayfası simülasyonludur.
