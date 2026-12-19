# ADR-0006: Sayfa başına test bütçesi

Tarih: 2026-12-19. Durum: kabul edildi. ADR-0004'teki düz bütçenin (`BUDGET = 270`) yerini alır; ADR-0004'ün geri kalanı (katmanlar, cihaz kuralı, fikstürler, atlama yasağı, iki parça) geçerlidir.

## Bağlam

ADR-0004 listelenen uçtan uca testlere düz bir üst sınır koydu: 270. Üç kavram sayfası ve üç simülasyonla liste 265 testtir (masaüstünde 227, telefonda 38). Var olan Venturi simülasyonunu kullanacak dördüncü bir sayfa kendiliğinden 8 test ekler ve sığmaz. Düz sayı yanlış ölçüyü koruyordu: toplamı. Korunması gereken iki şey ise şunlardır: şablon testleri sayfa sayısıyla çoğalmaz ve her yeni sayfa sınırlı sayıda test ekler. Toplam sınırı her yeni sayfada elle yükseltilseydi sınır hiçbir şeyi ölçmez, yalnızca PR'a bir satır eklerdi.

## Karar

| Konu | Karar |
| --- | --- |
| Formül | `bütçe = TABAN + SIM_BASINA × (simülasyon sayısı) + SAYFA_BASINA × (kavram sayfası sayısı)`. Bugün `TABAN 231 + SIM_BASINA 5 × 3 + SAYFA_BASINA 8 × 3 = 270`; liste 265, pay 5 |
| Sabitler | Üçü de yalnızca `scripts/test-budget.mjs` içinde yazılır. `SAYFA_BASINA` ve `SIM_BASINA` ölçülmüş sayılardır (aşağıda); `TABAN` bugünkü sayfadan bağımsız testleri, bugünkü üç sayfanın formülü aşan kısmını ve 5 test payı taşır |
| Sayım kaynağı | Sayfa ve simülasyon sayısı elle yazılmaz. Bekçi `dist/` altındaki her `index.html`i okur: kök öğesinde `data-concept-root` taşıyan sayfa kavram sayfasıdır, aynı öğenin `data-sim` özniteliği simülasyonudur; simülasyon sayısı farklı kimliklerin sayısıdır. Fikstür listesi (`tests/e2e/support/concepts.ts`) kaynak değildir; denetimin karşılığıdır: derlenmiş her kavram sayfasının adresi `CONCEPTS`te olmalıdır, yoksa hata |
| Bekçinin davranışı | Toplam formülü aşarsa hata verir; tam sınırda geçer. İleti formülün üç terimini, sayfa ve simülasyon sayısını ve aşımı yazar. Çıktıda dosya tablosunun altında formül satırı, sayılan sayfalar ve simülasyonlar ve sayfa başına sayım durur. `dist/` kaynaktan eskiyse (`tests/build/support/dist.ts`teki kural) saymadan düşer. Atlama yasağı (`FORBIDDEN`) değişmedi |
| Sayfa başına ayrı denetim | Dondurulmamış her sayfa için (`CONCEPTS`te olup `FIXTURES` ve `TEMPLATE_FIXTURE`te olmayan): başlığında fikstürün kısa adı geçen testler `SAYFA_BASINA`yı aşamaz. Bugün Süreklilik 8 / 8. Simülasyon başına ayrı denetim yoktur (gerekçesi aşağıda) |

## Kararların gerekçeleri

**Kaynak `dist/`, içerik dosyaları değil.** Bekçi zaten `dist/` istiyor (erişilebilirlik taramasının spec dosyası sayfaları liste sırasında oradan okur). `dist/` derlemeye giren sayfaları verir: `status: draft` olan sayfa derlenmez ve uçtan uca testlerde de yoktur; içerik dosyalarından sayılsaydı taslak durumu bekçide yeniden yazılmalıydı. Simülasyonun kimliğini şablon kök öğeye zaten yazıyor (`data-sim`, `src/pages/[discipline]/[course]/[topic]/[concept].astro`); YAML ön bilgisini ayrıştırmak gerekmez.

**Fikstür kaynak olmaz.** Sayfa başına testler `CONCEPTS` üzerinde döner. Bütçe de `CONCEPTS`ten sayılsaydı fikstürü yazılmamış bir sayfa ne test ne bütçe eklerdi ve hiçbir yerde görünmezdi. `dist/`ten sayılınca böyle bir sayfa bütçeyi 8 büyütür, testi büyütmez; yalnızca payda görünseydi o 8 test şablon testlerine harcanabilirdi (bağımsız doğrulamada fikstürsüz bir sayfayla 13 sahte şablon testi 278 / 278 ile geçti). Bu yüzden bekçi fikstür dosyasını kaynak olarak değil karşılık olarak okur ve `dist/`teki her kavram sayfasının adresini `CONCEPTS`te arar; bulamazsa hata verir. Dosya TypeScript'tir ve `@playwright/test`i içe aktarır; bekçi onu yüklemez, `CONCEPTS`, `FIXTURES`, `TEMPLATE_FIXTURE` ve fikstürlerin `key` ile `url` alanlarını metinden okur. Okuyamadığı her parça hata verir, sessizce boş dönmez.

**Sabitler ölçüldü.** 265 test, nasıl üretildikleri okunarak sınıflandırıldı (aşağıdaki tablo). `CONCEPTS` üzerinde dönen testler masaüstünde sayfa başına 8 testtir: axe yürüyüşü (`a11y-axe.spec.ts`), 1024x768 ve 1280x800'de klavye odağı, %200 yazıda 320 ve 360 px taşması, ayrılan yükseklik süpürmesi (üçü `layout-robustness.spec.ts`), simülasyon açıkken geniş metin aralığı (`site-text-spacing.spec.ts`) ve fikstür denetimi (`support/concepts.spec.ts`). Axe yürüyüşünün telefon kopyası yalnızca `FIXTURES` (dondurulmuş) üzerinde koşar, yeni sayfa eklemez. `SIMS` üzerinde dönen testler simülasyon başına 2 testtir: görünüm sözleşmesi (`concepts-cross.spec.ts`) ve geniş ekran düzeni (`lab-wide.spec.ts`). Üç ölçüm doğrulandı: var olan simülasyonda sayfa 8, yeni simülasyonun ilk sayfası kendiliğinden 10 (8 + 2) ve Süreklilik 13 test ekledi (252'den 265'e: 8 + 2 + `sureklilik-lab.spec.ts` içindeki 3). `SAYFA_BASINA` bu yüzden 8, `SIM_BASINA` 13 − 8 = 5'tir: ölçülen, yeni bir simülasyonun gerçekten getirdiği sayı. Ayrıca sınandı: Venturi üzerinde sahte bir dördüncü sayfa derlenince bütçe 270'ten 278'e, fikstürü de yazılınca liste 265'ten 273'e çıktı; ikisi de tam 8. Sahte sayfa depoya girmedi.

**Eski sayfalar TABAN'dadır.** Bugünkü üç sayfa ve iki simülasyonu bütçeden önce yazıldı ve formülün yeni sayfaya tanıdığından çok test taşır: Hidrostatik ile Venturi'nin görünüm spec dosyaları 23 ve 35 test, Hidrostatik ile Bernoulli'nin kendi spec dosyaları 8 ve 2 test. Bu sayılar sabitlere ölçü yapılsaydı `SIM_BASINA` 20'nin, `SAYFA_BASINA` 11'in üstüne çıkardı ve her yeni sayfa eskilerin şişmanlığını miras alırdı. Fazlası açıkça `TABAN`a gömüldü: yeni sayfalar için geçerli olan `SAYFA_BASINA` ve `SIM_BASINA`dır.

**TABAN nasıl çıktı.** Sayfadan bağımsız testler 164'tür. Sayfaya ve simülasyona bağlı testler 101'dir (aşağıda); formül bugünkü içerik için bunların 3 × 8 + 3 × 5 = 39'unu karşılar, 62'si artar. 164 + 62 = 226 ve 5 test pay: `TABAN = 231`. Pay, düz bütçedeki payla aynıdır (270 − 265); karar en çok 5'e izin verir. Pay şablon testleri içindir: sayfadan bağımsız yeni bir uçtan uca test bu payı kullanır ya da `TABAN`ı gerekçesiyle yükseltir.

**Sayfa başına denetim: neyi ölçer, neyi ölçmez.** İlk sürümde bu denetim eklenmemişti: her testin hangi sayfaya ait olduğunu bilmek, test adlarıyla `dist/` arasında bir bağ ister ve `CONCEPTS` testlerinin öneki (`bernoulli:`) `dist/`te yoktur. Bağımsız doğrulama bunun bedelini ölçtü: `CONCEPTS` üzerinde dönen bir test daha (sayfa başına 9) bugün 268 / 270 ile geçer, fikstürlü dördüncü sayfada 277 / 278 ile de; ilk kırılma 6. sayfada olur ve çarpanı büyüten değişikliği değil, o sayfanın değişikliğini kırar. Korunması gereken ilk şey (şablon testleri sayfayla çoğalmaz) yalnızca 5 testlik paya kalmıştı. Bağ, yeniden adlandırmadan ve elle eşleme yazmadan kurulabiliyor: fikstürün kendisi kısa adı (`key`) ve adresi (`url`) birlikte taşır, bekçi fikstür dosyasını zaten okur (yukarıda). Kural: `CONCEPTS` üzerinde dönen testler başlığa kısa adı yazar (`sureklilik: …` ya da describe başlığında `kavram sayfası: sureklilik`); başlık yolunun bir parçası bu adla başlayan ya da biten test o sayfanındır. Dondurulmuş sayfalar (`FIXTURES`, `TEMPLATE_FIXTURE`) aynı öneki şablon testlerinde de taşır ve ölçülmez; eski sayfaların fazlası zaten `TABAN`dadır. Dondurulmamış her sayfa için bu sayı `SAYFA_BASINA`yı aşarsa bekçi hata verir; bugün tek böyle sayfa Süreklilik'tir ve sayısı tam 8'dir. Sayfa başına dönen yeni bir test böylece onu ekleyen değişiklikte kırar (9 > 8). Hiç test bulunamazsa eşleme kopmuş demektir (her `CONCEPTS` girdisi en az `support/concepts.spec.ts`teki fikstür denetimini alır), o da hatadır.

Ölçmediği iki şey bilerek bırakıldı. Birincisi, yeni simülasyonun payı: `SIMS` testleri görünümün parça adını (`ContinuityView:`) taşır, ama görünümün elle yazılan spec dosyası (`sureklilik-lab.spec.ts`) ne sayfa ne simülasyon adıyla anılır; `SIM_BASINA`nın 3 testlik elle yazılan kısmı bu yüzden başlıktan sayılamaz, simülasyon başına çarpanın (bugün 2) büyümesi de ancak toplamdan görünür. Bunun için dördüncü bir sabit ya da dosya adlarında kural gerekirdi; ilki "üç sabit" kararına, ikincisi yeniden adlandırma yasağına takılır. İkincisi, sayfanın elle yazılan uçtan uca testi: başlığında kısa ad yoksa sayfaya değil toplama sayılır. Toplam formül ikisini de yine sınırlar.

## Sınıflandırma

Sınıflar: **şablon/site** sayfa sayısıyla çoğalmayan testler (şablonun dalları `FIXTURES` ve `TEMPLATE_FIXTURE` üzerinde, site, PWA, tekrar, destek dosyaları); **sayfa (üretilen)** `CONCEPTS` döngüleri; **simülasyon (üretilen)** `SIMS` döngüleri; **simülasyon (elle)** görünümün kendi spec dosyaları; **sayfa (elle)** bir sayfanın kendi iddiaları. Sayılar iki projenin toplamıdır.

| Dosya | Sınıf | Sayı |
| --- | --- | --- |
| `a11y-axe.spec.ts` | sayfa (üretilen), masaüstünde kavram başına yürüyüş | 3 |
| `a11y-axe.spec.ts` | şablon/site (statik sayfalar, `TEMPLATE_FIXTURE` durumları, telefonda `FIXTURES` yürüyüşü 2) | 11 |
| `layout-robustness.spec.ts` | sayfa (üretilen): klavye odağı 2 × 3, %200 yazı 2 × 3, ayrılan yükseklik 3 | 15 |
| `layout-robustness.spec.ts` | şablon/site (yapışkan çubuklar, kapılar, klavye; `FIXTURES`, `TEMPLATE_FIXTURE`) | 18 |
| `site-text-spacing.spec.ts` | sayfa (üretilen) | 3 |
| `site-text-spacing.spec.ts` | şablon/site (kabuk sayfaları) | 7 |
| `support/concepts.spec.ts` | sayfa (üretilen): fikstür denetimi | 3 |
| `support/concepts.spec.ts` | şablon/site: fikstür listesi | 1 |
| `concepts-cross.spec.ts` | simülasyon (üretilen): görünüm sözleşmesi | 3 |
| `concepts-cross.spec.ts` | şablon/site (sayfalar arası) | 4 |
| `lab-wide.spec.ts` | simülasyon (üretilen): geniş ekran düzeni | 3 |
| `lab-wide.spec.ts` | şablon/site (yenilemede kayma, `TEMPLATE_FIXTURE`) | 2 |
| `hidrostatik-lab.spec.ts` | simülasyon (elle): Hidrostatik | 15 |
| `hidrostatik-canvas.spec.ts` | simülasyon (elle): Hidrostatik | 5 |
| `hidrostatik-labels.spec.ts` | simülasyon (elle): Hidrostatik | 3 |
| `islands-venturi-controls.spec.ts` | simülasyon (elle): Venturi | 14 |
| `canvas-labels.spec.ts` | simülasyon (elle): Venturi | 14 |
| `islands-venturi-canvas.spec.ts` | simülasyon (elle): Venturi | 7 |
| `sureklilik-lab.spec.ts` | simülasyon (elle): Süreklilik | 3 |
| `hidrostatik-content.spec.ts` | sayfa (elle): Hidrostatik | 8 |
| `content-copy.spec.ts` | sayfa (elle): Bernoulli | 2 |
| `lab-flow.spec.ts` | şablon/site (laboratuvar akışı, Bernoulli üzerinde) | 31 |
| `islands-lab.spec.ts` | şablon/site | 11 |
| `review-flow.spec.ts` | şablon/site | 11 |
| `site-layout.spec.ts` | şablon/site | 12 |
| `islands-quiz.spec.ts` | şablon/site | 10 |
| `islands-lab-a11y.spec.ts` | şablon/site | 9 |
| `concept.spec.ts` | şablon/site | 8 |
| `islands-review.spec.ts` | şablon/site | 5 |
| `site-pwa.spec.ts` | şablon/site | 5 |
| `concept-doors.spec.ts` | şablon/site (`TEMPLATE_FIXTURE`) | 4 |
| `site-concept.spec.ts` | şablon/site | 3 |
| `site-sw-update.spec.ts` | şablon/site | 3 |
| `support/test.spec.ts` | şablon/site | 3 |
| `support/wide-text.spec.ts` | şablon/site | 3 |
| `concept-smoke.spec.ts` | şablon/site (`FIXTURES`, telefon) | 2 |
| `site-static.spec.ts` | şablon/site | 1 |

Toplamlar: şablon/site 164, sayfa (üretilen) 24 (sayfa başına 8), simülasyon (üretilen) 6 (simülasyon başına 2), simülasyon (elle) 61 (Hidrostatik 23, Venturi 35, Süreklilik 3), sayfa (elle) 10. Toplam 265.

`lab-flow.spec.ts`, `islands-lab.spec.ts` ve benzerleri Bernoulli sayfasında koşar, ama sınadıkları şey şablonun laboratuvarıdır (`support/concept.ts` onları Bernoulli'ye bağlar); yeni sayfa bunlara test eklemez, bu yüzden şablon/site sınıfındadırlar.

## Reddedilen seçenekler

- **Düz sayıyı her sayfada yükseltmek.** Sınır her PR'da elle büyüseydi şablon testlerinin sayfayla çoğalmasını ayırt edemezdi; büyüme incelemede görünmezdi, yalnızca yeni bir sayı yazılırdı.
- **Sayıları içerik dosyalarından okumak.** Bekçi taslak kuralını ve ön bilgiyi yeniden yazmak zorunda kalırdı; `dist/` derlemenin vardığı sonucu zaten taşır.
- **Sayıları fikstürden okumak.** Fikstürü unutulan sayfa görünmez olurdu (yukarıda).
- **Eski sayfaların spec dosyalarını sabitlere ölçü almak.** Bütçeden önce yazılmış dosyaların şişmanlığını her yeni sayfaya bütçe olarak tanırdı.

## Analiz: büyüme ve sonraki kaldıraçlar

Bu bölüm yalnızca analizdir; kod değişikliği yoktur.

**Sayfa başına testlerden hangileri `tests/build`e inebilir?** Sekiz testin yedisi tarayıcıya bağlıdır ve kalır: axe yürüyüşü (canlanan adaların DOM'u, hesaplanan kontrast, kapı ve quiz durumları), iki ekran boyunda klavye odağı (yapışkan çubukların gerçek yüksekliği, odaklanınca kaydırma), %200 yazıda 320 ve 360 px taşması ile simülasyon açıkken geniş metin aralığı (gerçek yazı tipiyle yerleşim), ayrılan yükseklik süpürmesi (canlanan adanın ölçülen boyu). İnebilecek tek aday fikstür denetimidir (`support/concepts.spec.ts`), o da yarısıyla: başlık, konu bağlantısı, kapının iki cevabı, quiz maddesi sayısı, "Sıra sende" alanı sayısı ve kart sayısı içerik koleksiyonundan ya da `dist/veri/kartlar.json`dan okunur; kaydırıcı adları, canlı değer ve quizin maddeleri ise istemcideki adaların ürettiği DOM'dadır (laboratuvar ve quiz `dist/` HTML'inde yoktur). Yol: fikstür verisini Playwright'sız bir modüle ayırmak (bugün `concepts.ts` `@playwright/test`i içe aktarır ve quiz çözümü gibi tarayıcı adımları taşır), içerik yarısını derleme testine yazmak, DOM yarısını sayfayı zaten açıp kapıyı geçen axe yürüyüşüne adım olarak eklemek. Kazanç sayfa başına 1 test (`SAYFA_BASINA` 8'den 7'ye, %12) ve tahminen sayfa başına 1 ile 2 s parça süresi (bir sayfa yüklemesi ve adaların yerleşmesi). `SIMS` üzerindeki iki test de tarayıcıda kalır: görünüm sözleşmesi canlanmış görünümün içindeki kaydırıcılara ve kilitliyken tutamacın yokluğuna, geniş ekran düzeni yerleşime bakar. Katman değiştirmeden sayıyı düşüren ayrı bir kaldıraç birleştirmedir (iki ekran boyundaki klavye odağı ve iki genişlikteki taşma birer teste, `expect.soft` ile; ADR-0004'teki gibi): sayfa başına 2 test daha az, ama süre aynı kalır. Sayfa başına maliyetin büyüğü tarayıcıdadır; bu katmandan beklenen kazanç küçüktür.

**Büyüme tablosu.** Varsayım: yeni sayfalar var olan simülasyonları kullanır (her yeni simülasyon 5 test daha ekler) ve test süresi listelenen test sayısıyla doğrusal büyür. Ölçüm son CI koşusudur: 265 test, iki parçanın test adımları 157 s + 164 s = 321 s, yani test başına 1,21 s parça süresi; büyük parça toplamın %51'i. Parça sayısı, parça başına 240 s kuralıyla `⌈süre / 240⌉`dır.

| Sayfa | Listelenen test | Bütçe (formül) | Test adımlarının toplamı | Gereken parça | Parça başına |
| --- | --- | --- | --- | --- | --- |
| 3 (bugün) | 265 | 270 | 321 s | 2 | 157-164 s |
| 4 | 273 | 278 | 331 s | 2 | yaklaşık 166 s |
| 10 | 321 | 326 | 389 s | 2 | yaklaşık 195 s |
| 30 | 481 | 486 | 583 s | 3 | yaklaşık 194 s |
| 60 | 721 | 726 | 873 s | 4 | yaklaşık 218 s |
| 170 | 1601 | 1606 | 1939 s | 9 | yaklaşık 215 s |

Parça eklemek duvar saatini 240 s civarında tutar, ama her parça kurulum, derleme ve tarayıcı için yaklaşık bir dakikalık sabit bedel öder (ADR-0004): 170 sayfada her PR dokuz parçayla yaklaşık 9 dakika sabit bedel ve 32 dakika test süresi harcar, değişmeyen sayfaların testlerinin neredeyse hepsi için. Sayfa başına testler ortalama testten ağırsa tablo iyimserdir: ADR-0004'teki ölçüm (sayfa başına 54-60 s test süresi, CI'dan yaklaşık 2,4 kat yavaş makinede, iki işçi) CI'a çevrilince sayfa başına yaklaşık 12 s parça süresi verir; tablodaki 8 × 1,21 = 9,7 s'den %25 fazla. O hesapla 170 sayfa 10 parça ister.

**Değişen dosyaya göre test seçimi.** 19. sayfada zorunlu olur: o sayfada liste 393 teste, test adımlarının toplamı 476 s'ye çıkar ve parçalar testleri sayıca bölüp bugünkü dengesizliği (%51) korursa büyük parça 243 s ile 240 s kuralını aşar; o noktadan sonra eklenen her parça yalnızca PR'ın dokunmadığı sayfaların testlerini taşır, oysa PR'da yalnızca farkın dokunduğu sayfanın 8 testini (ana dalda hepsini) seçmek listeyi kalıcı olarak iki parçada tutar. Dengeli bölünmede eşik 20. sayfadır, sayfa başına testler yukarıdaki ağır hesapla ölçülürse 16. ile 17. sayfa; her yeni simülasyon (5 test) eşiği yaklaşık 0,6 sayfa öne çeker. ADR-0004'ün "60 sayfa civarı" tahmini, parça eklemeyi değil 10 dakikalık iş sınırını ölçüt alıyordu; 240 s kuralı daha erken bağlar.

## Sonuçlar

- `pnpm test:budget` bugün `TABAN 231 + SIM_BASINA 5 × 3 simülasyon + SAYFA_BASINA 8 × 3 sayfa = 270` yazar; liste 265, pay 5. Var olan simülasyonu kullanan dördüncü sayfa bütçeyi 278'e, listeyi 273'e taşır; pay aynı kalır.
- Formül, terimleri, sayım ve ileti birim testindedir (`tests/unit/test-budget.test.ts`): tam sınırda geçer, bir fazlasında kalır; sıfır sayfada bütçe `TABAN`dır. Ölçülen sabitler (8, 5, 231) tek tek sabitlenir: birbirini dengeleyen değişiklik toplamı tutsa da kalır. Fikstürün okunması (gerçek dosya dahil), sayfa başına sayım, fikstürsüz sayfa, iç içe `dist/` okuma ve eskilik denetimi de birim testindedir.
- `pnpm test:budget` bugün `Sayfa başına (dondurulmamış sayfalar, sınır SAYFA_BASINA 8): sureklilik 8` de yazar.
- Hiçbir uçtan uca ya da derleme testi değişmedi; birim testlerinden yalnızca bekçininki büyüdü. CI'daki parça sayısı (iki) değişmedi.
