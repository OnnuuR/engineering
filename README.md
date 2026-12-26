# Mühendislik Atlası (çalışma adı)

Mühendislik teorisini etkileşimli simülasyon ve alıştırma, yanılgı çürütme ve aralıklı tekrarla öğreten, Türkçe öncelikli bir öğrenme sitesi. Tek kod tabanından web sitesi, kurulabilir PWA ve Android uygulaması çıkar. İlk disiplin Makine Mühendisliği; her kavram bir sayfadır.

> "Mühendislik Atlası" bir yer tutucudur. Ad kararı verilince yalnızca `src/config/site.ts` ve `public/` altındaki simgeler değişir.

## Durum

Bu depo, [docs/PLAN.md](docs/PLAN.md) içindeki planın **Faz 0 iskeleti** ile ilk kavram sayfalarını içerir. Sayfaların listesi burada tutulmaz: kaynağı içerik dizinidir (`src/content/concepts/tr/`), sitede ders sayfaları onu konu konu gösterir. Simülasyonların listesi `src/lib/sim/*.sim.ts` dosyalarıdır.

| Parça | Durum |
| --- | --- |
| İçerik şeması, taksonomi (12 ders), derleme anında içerik doğrulama | Hazır |
| Kavram sayfaları (tahmin kapısı, simülasyon, görevler, türetim, yanılgılar, çözümlü örnek, quiz) | Yazılanlar hazır, **hakem bekliyor**; simülasyonların kararları: [ADR-0002](docs/adr/0002-ikinci-simulasyon.md) ve ekleri, yenileri `docs/sims/<anahtar>.md` |
| Simülasyonsuz sayfa (Katman C: şema ve sınıflandırma alıştırması) | Hazır: [ADR-0007](docs/adr/0007-simulasyonsuz-sayfa.md) |
| İki katmanlı sayfa düzeni (çekirdek + kapalı kapılar), içerikten hesaplanan süre ve süre bütçesi | Hazır: [ADR-0003](docs/adr/0003-iki-katman.md) |
| Geniş ekranda iki sütunlu laboratuvar (yapışık çizim), yenilemede kaymayan sayfa | Hazır: [ADR-0005](docs/adr/0005-genis-ekran-duzeni.md) |
| Aralıklı tekrar kuyruğu (FSRS, cihazda saklanır) | Hazır |
| PWA: manifest, simgeler, çevrim dışı çalışan servis çalışanı | Hazır |
| Birim testleri, derleme testleri, uçtan uca testler (masaüstü + mobil), erişilebilirlik taraması (axe-core) ve sayfa başına test bütçesi | Hazır: [ADR-0004](docs/adr/0004-test-butcesi.md), [ADR-0006](docs/adr/0006-sayfa-basina-test-butcesi.md) |
| Android paketi (TWA) | Adımlar yazılı, alan adı ve Play hesabı bekliyor: [docs/android.md](docs/android.md) |
| Arama, site haritası, paylaşım görselleri, İngilizce, kısa video dışa aktarımı | Planlandı, henüz yok |

Bütün kavram sayfalarının durumu bilinçli olarak `review`: simülasyonlu sayfalarda simülasyon, çözümlü örnek ve hesaplanan cevaplar birim testli fizik modelinden gelir (simülasyonsuz sayfanın sayıları elle yazılır, derleme testi onları aynı fizik işlevleriyle yeniden hesaplar), ama anlatım ve metindeki sabit sayılar henüz bir alan uzmanı tarafından incelenmedi. Şema, hakemsiz içeriğin `published` olmasına izin vermez. Sitenin başlangıç noktası `src/config/site.ts` içindeki `START_CONCEPT` ile seçilir, ders sırasından çıkmaz: ana sayfadaki düğme ve boş tekrar kuyruğu Hidrostatik Basınç sayfasına götürür.

## Çalıştırma

Node 24 ve pnpm 10 gerekir (`.nvmrc` ve `packageManager` alanı sürümleri sabitler).

```bash
pnpm install
```

```bash
pnpm dev
```

Geliştirme sunucusu `http://localhost:4321` adresinde açılır. Servis çalışanı yalnızca üretim derlemesinde devrededir.

| Komut | Ne yapar |
| --- | --- |
| `pnpm dev` | Geliştirme sunucusu |
| `pnpm build` | `dist/` altına statik site + `sw.js` |
| `pnpm preview` | Derlenmiş siteyi `http://localhost:4322` adresinde sunar. Geliştirme sunucusundan ayrı köken: servis çalışanı `pnpm dev` ile karışmaz |
| `pnpm check` | Tip denetimi (Astro + Svelte) |
| `pnpm test` | Birim testleri (Vitest, `tests/unit`) |
| `pnpm test:dist` | Derleme testleri: derlenmiş `dist/` sayfalarını ve gerçek içerik koleksiyonunu okur (Vitest, `tests/build`; önce `pnpm build`) |
| `pnpm test:e2e` | Uçtan uca testler (Playwright, `tests/e2e`; önce `pnpm build`) |
| `pnpm test:budget` | Listelenen uçtan uca testleri proje ve dosya başına sayar; bütçeyi ya da sayfa başına sınırı aşan liste, fikstürü olmayan kavram sayfası ya da test atlayan spec dosyası hata verir (tarayıcı istemez, `pnpm build` sonrası koşar: liste `dist/` okur, `dist/` kaynaktan eskiyse saymadan düşer) |
| `pnpm verify` | check + test + build + test:dist + test:budget |
| `pnpm icons` | `public/icons/` altındaki simgeleri yeniden üretir |
| `pnpm reserve` | Adalar için ayrılan yüksekliği, ölçüm dosyası olmayan kavram sayfalarında ölçer ve `src/data/island-reserve/<kavram kimliği>.json` dosyasına yazar; var olan dosyalara dokunmaz (önce `pnpm build`; çıktı depoya eklenir) |
| `pnpm reserve --page <kavram>` | Tek sayfayı yeniden ölçer; ad, adresin son parçası ya da kavram kimliğidir |
| `pnpm reserve --all` | Bütün sayfaları yeniden ölçer (merdiven değişince) ve sayfası kalmamış dosyaları siler |
| `pnpm reserve --check` | Hiçbir şey yazmadan bütün sayfaları denetler; `--page <slug>` eklenirse yalnızca o sayfayı |
| `pnpm phone` | Siteyi USB ile bağlı Android telefonda gezer ve ekran görüntülü rapor yazar (önce `pnpm build`; ayrıntı [docs/android.md](docs/android.md), "Gerçek telefonda sınama") |

Uçtan uca testler için tarayıcı bir kez kurulur:

```bash
pnpm exec playwright install chromium
```

Bu komut, `@playwright/test` sürümüne bağlı Chromium derlemesini indirir; CI da aynısını kullanır. Testleri başka bir Chromium sürümüyle koşarsan sonuç ayrışabilir: örneğin başarısız olan bir dinamik `import()` kimi sürümde sayfa kapanana dek hatırlanır, kimi sürümde yeniden indirilir. Bu yüzden indirilemeyen bir parça için arayüz "yeniden dene" demez, sayfayı yenilemeyi söyler; testler de bunu sınar.

Yayın alan adı belli olunca kanonik bağlantılar için `SITE_URL` ortam değişkeni verilir:

```bash
SITE_URL=https://ornek.com pnpm build
```

## Testler

Testler üç katmandadır ve bir denetim, onu yapabilen en ucuz katmana yazılır. Gerekçeler, bütçe ve bilerek bırakılan kapsam [ADR-0004](docs/adr/0004-test-butcesi.md) içindedir; bütçenin sayfa başına formülü [ADR-0006](docs/adr/0006-sayfa-basina-test-butcesi.md) içindedir.

| Katman | Ne sınar | Komut |
| --- | --- | --- |
| Birim (`tests/unit`) | Saf mantık: fizik modelleri, simülasyon tanımları, biçimlendirme, tekrar planlayıcısı, süre hesabı; tuval çizimi kaydeden sahte tuvalle (`tests/unit/support/recording-canvas.ts`) | `pnpm test` |
| Derleme (`tests/build`) | Derlenmiş HTML'den ya da içerik koleksiyonundan okunabilen her şey, bütün sayfalarda: bölüm sırası, değer-birim bağı, canlı değer işaretleri, vurgu düğmeleri, okuma süreleri, metindeki sayıların modelle uyuşması, kart dosyası, robots | `pnpm build && pnpm test:dist` |
| Uçtan uca (`tests/e2e`) | Tarayıcı gerektiren her şey: gerçek yazı tipiyle yerleşim, renk, odak, klavye, etkileşim, servis çalışanı, axe taraması, yalnızca istemcideki betiğin ürettiği metin | `pnpm build && pnpm test:e2e` |

Derleme testleri `dist/` yoksa ya da kaynaktan eskiyse hiçbir test koşmadan, ne yapılacağını söyleyen bir iletiyle düşer; boş geçmezler.

**Cihaz kuralı.** Bir uçtan uca test yalnızca masaüstü projesinde (`masaustu`) koşar. Sonucu telefona bağlı olan (piksel oranı, dokunma, telefonun varsayılan görünüm alanı, telefondaki site başlığı ya da mobil kullanıcı aracısı) test `@mobil` etiketiyle iki projede, yalnızca telefonda anlamlı olan (dar ekranda telefon düzeni, dokunma) test `@yalniz-mobil` etiketiyle yalnızca mobil projede koşar (`tests/e2e/support/test.ts`). Görünüm alanını kendisi ayarlayan ya da yalnızca klavyeyi, ARIA'yı, depoyu, saati, metni sınayan test etiket almaz. Telefonda anlamsız olan test atlanmaz; etiketi buna göre seçilir.

**Hangi sayfada koşar.** Bir kavram sayfasının testlerce bilinmesi gereken yanları (adres, kapının cevapları, kaydırıcı adları, quizin çözümü) sayfanın kendi fikstür dosyasındadır: `tests/e2e/support/pages/<slug>.ts` (`<slug>`, adresin son parçası); yalnızca o sayfanın kullandığı yardımcılar da oradadır. Fikstürün türü ve sayfaları süren ortak adımlar (tahmin kapısını geçmek, quizi bitirmek) `support/fixture.ts` içindedir. `support/concept.ts` ile `support/hydrostatic.ts` bu adımları birer sayfaya bağlar; spec dosyasına kopyalama. `support/concepts.ts` fikstürleri dizinden toplar ve beş liste kurar; yeni sayfa bu dosyayı değiştirmez:

- `FIXTURES` (Hidrostatik ve Bernoulli, dondurulmuş): şablonu süren testler bunun üzerinde döner. Şablonun her dalı bu iki sayfadan birinde yürür; yeni bir sayfa buraya yazılmaz, simülasyonsuz dalı `PAGES` üzerinde dönen testler yürütür.
- `TEMPLATE_FIXTURE` (Bernoulli): dalı yalnızca bir sayfada olan şablon testleri (geçerlilik işaretleri, Derinleş formülleri, "Sıra sende").
- `PAGES`: bütün kavram sayfaları. Yalnızca girdisi sayfanın kendi içeriği olan testler bunun üzerinde döner: %200 yazıda 320 ve 360 px'te taşma, tezgâhta klavye odağı, ayrılan yüksekliğin süpürülmesi, laboratuvar açıkken geniş metin aralığı, kavram başına axe yürüyüşü ve fikstürün kendi denetimi. Yeni sayfanın fikstür dosyası eklenince bunlar ona da koşar.
- `CONCEPTS`: simülasyonlu sayfalar; `PAGES` bunlara simülasyonsuz sayfayı ekler. İki liste de adres sırasıyladır. Simülasyonu sınayan testler yalnızca bunun üzerinde döner.
- `SIMS`: simülasyon başına bir sayfa; görünüm sözleşmesini sınayan testler sayfalar değil simülasyonlar üzerinde döner.

Yeni bir uçtan uca test yazarken önce bunun derleme ya da birim testi olup olamayacağına, sonra var olan bir testin adımı olup olamayacağına bak; aynı kurulumu yineleyen ikinci bir test yazma.

**Bütçe.** Listelenen uçtan uca test sayısının bir üst sınırı vardır ve sınır içerikle birlikte büyür: `TABAN + SIM_BASINA × (simülasyon sayısı) + SAYFA_BASINA × (kavram sayfası sayısı)`. Üç sabit yalnızca `scripts/test-budget.mjs` içinde yazılır; sayfa ve simülasyon sayısı elle yazılmaz, bekçi onları derlenmiş kavram sayfalarından (`dist/`, sayfanın `data-concept-root` kökü ve `data-sim` özniteliği) okur. Fikstür (`tests/e2e/support/pages/`) bütçenin kaynağı değildir, denetimin karşılığıdır: derlenmiş bir kavram sayfasının adresi `PAGES`te yoksa bekçi hata verir (yoksa sayfa bütçeyi büyütür ama sayfa başına testlerin hiçbiri ona koşmaz). `pnpm test:budget` listeyi proje ve dosya başına yazar, altına formülü terimleriyle, sayılan sayfaları ve simülasyonları ve dondurulmamış her sayfanın sayfa başına test sayısını ekler; toplam formülü aşarsa (tam sınırda geçer), `PAGES`te olup `FIXTURES` ve `TEMPLATE_FIXTURE`te olmayan bir sayfanın başlığında kısa adı (`sureklilik: …`) geçen testler `SAYFA_BASINA`yı aşarsa (şablona sayfa başına dönen yeni test, onu ekleyen değişiklikte yakalanır), `dist/` kaynaktan eskiyse ya da bir test dosyası (`tests/e2e`, `tests/build`, `tests/unit`) `test.skip(`, `test.fixme(`, `it.skip(`, `testInfo.skip(` gibi bir atlama ya da `.only(` taşıyorsa hata verir; CI'ın denetim işinde derlemeden sonra koşar. Hiçbir test atlanmaz, kapatılmaz ya da karantinaya alınmaz. Var olan simülasyonu kullanan yeni bir kavram sayfası kendiliğinden `SAYFA_BASINA` kadar (bugün 8) test ekler; yeni bir simülasyon ayrıca `SIM_BASINA` kadar (bugün 5: `SIMS` üzerinde dönen 2 test ve görünümün kendi spec dosyasına 3 test) getirir. Bundan fazlası ya var olan bir teste ya da daha ucuz bir katmana taşınır ya da sabit aynı değişiklikte, gerekçesiyle yükseltilir. Bugünkü üç sayfanın eski ve geniş spec dosyaları `TABAN` içindedir; yeni sayfa için ölçü onlar değildir. Gerekçe ve ölçüm [ADR-0006](docs/adr/0006-sayfa-basina-test-butcesi.md) içindedir.

**Yazı tipi ve metin aralığı.** Site kendi yazı tipini taşımaz; metin cihazın sistem yazı tipiyle çizilir ve genişliği makineden makineye değişir. Yerleşim testleri bu yüzden tek bir yazı tipine güvenmez: senaryolar genişletilmiş metin aralığıyla da koşar. Yeni bir yerleşim testi yazarken aynı yolu izle; yoksa test senin makinende geçip CI'da kırılır. Stili teste kendin ekleme, `tests/e2e/support/wide-text.ts` içindeki iki yardımcıyı kullan: `applyWideText(page)` metin aralığını genişletir, `enlargeText(page, yüzde)` yazıyı büyütür. İkisi de stil sayfaya uygulanana dek bekler ve geçişleri kapatır; stili ekleyip hemen ölçen test kimi koşuda eski yerleşimi ölçer. Hareket azaltılmışken site geçişleri kendisi de kapatır (kısaltmaz; [ADR-0005](docs/adr/0005-genis-ekran-duzeni.md)).

Derinleş kapıları kapalı başlar; kapının içindeki bir öğeye bakan ya da sayfa bütününü ölçen (axe, taşma, metin aralığı) test önce `tests/e2e/support/doors.ts` içindeki `openDoors(page)` ile kapıları açar. Yardımcı sayfada gezinmeden açar, bu yüzden JavaScript kapalıyken de çalışır.

Spec dosyaları `test` ile `expect`i `@playwright/test` yerine `tests/e2e/support/test.ts` içinden alır. Oradaki ortak denetim, sayfada yakalanmamış bir hata (bir adada fırlayan istisna, sahipsiz kalan reddedilmiş söz) varsa testi düşürür; yoksa böyle bir hata çoğu zaman arayüzde iz bırakmaz ve testler yeşil kalır.

`tests/e2e/a11y-axe.spec.ts` sitenin sayfalarını ve kavram sayfasının öğrencinin ulaşabildiği durumlarını axe-core ile tarar: WCAG 2.2 A ve AA kuralları. Sabit sayfalar iki projede de, her proje için tek testte taranır. Her kavram sayfası için bir yürüyüş kapıları kapalı ve açık, yanlış tahmini, simülasyonun uç durumlarını, görev ipucunu ve biten quizi tarar (masaüstünde her sayfa, telefonda `FIXTURES`); yalnızca şablonda bir kez olan durumlar ("Sıra sende", formül vurgusu, quizin ara durumu, kart ekleme) `TEMPLATE_FIXTURE` üzerinde, tekrar kartının iki yüzü ve oturumun sonu kendi testinde taranır. Yürüyüş her durumun ihlallerini durumun adıyla toplar ve sonda denetler. Kural kapatılmaz; gerçek ihlal kodda düzeltilir. Her durumda axe'ın göremediği iki kural da sınanır: ekranda iki sözcüğü ayıran boşluk, tarayıcının kendi erişilebilirlik ağacında da durur (`tests/e2e/support/spaces.ts`); formülde alt simgeli olan büyüklük sayfada ve tuvalde ham (`T_H`) ya da bitişik ("TH") kalmaz (`tests/e2e/support/symbols.ts`, [ADR-0009](docs/adr/0009-alt-simge.md)). Simülasyona özgü durumlar (uyarıların açıldığı uçlar) fikstürdeki `states` listesinden taranır; yeni bir ada durumu eklediğinde listeye de ekle.

CI'da başarısız test bir kez yeniden denenir, ama ikinci denemede geçen (kararsız) test de işi kırar: yarış yeşil görünüp birikmesin. Uçtan uca testler CI'da, her biri siteyi kendisi derleyen on altı parçada (erişilebilirlik yürüyüşleri `--grep a11y-axe --shard=1/5` … `5/5`, ayrılan yerin süpürmesi `--grep ayrılan.yer --shard=1/4` … `4/4`, geri kalanı `--grep-invert 'a11y-axe|ayrılan.yer' --shard=1/7` … `7/7`) ve aynı anda koşar; test adımının sınırı 8, kurulumla birlikte işin sınırı 15 dakikadır ve biri kırılınca öbürleri kesilmez. Bir parçanın test adımı yaklaşık 240 saniyeyi geçince parça eklenir (kural `.github/workflows/ci.yml` içinde, matrisin yanında). Yerelde tek parça koşmak için `pnpm test:e2e --grep-invert 'a11y-axe|ayrılan.yer' --shard=2/7` yazılır. Ekran görüntüsü ve yeniden denemenin izi, parçanın `playwright-sonuclari-<parça no>` çıktısında bir hafta saklanır.

## Barındırma

`dist/` klasörünü sunan her statik barındırıcı yeter. Servis çalışanı barındırıcıdan dört şey ister:

- `sw.js` ve HTML uzun süre önbelleklenmez. Yoksa yeni sürüm fark edilmez.
- `/_astro/*` kalıcı önbelleklenebilir. Dosya adlarında içerik özeti vardır.
- Bilinmeyen adres `404.html` ile ve 404 koduyla yanıtlanır. Ana sayfayı 200 ile döndüren "tek sayfa uygulaması" ayarı kapalı olmalıdır.
- Adresler sondaki eğik çizgili biçime yönlendirilir (`/tekrar` → `/tekrar/`).

`sw.js` ile `/_astro/*` kuralları ve temel güvenlik başlıkları `public/_headers` dosyasındadır; Cloudflare statik varlıkları bu dosyayı kendiliğinden okur ve HTML'i zaten her seferinde yeniden doğrular. Dosyada HTML için ayrı bir kural yoktur; başka bir barındırıcıda bu kural da onun yapılandırmasına yazılır. Son iki madde barındırıcının kendi ayarıdır. İçerik güvenlik politikası (CSP) henüz yok; eklenirken Astro'nun `security.csp` seçeneği kullanılmalıdır. Ayrıntı: [docs/android.md](docs/android.md), "Barındırma".

## Önizleme paketi

`pnpm preview:bundle`, derlenmiş `dist/` klasörünü kök dizin dışında, alt klasörden sunulan özel önizleme için `.preview-site/` altında kendi kendine yeten bir pakete çevirir; `dist/` değişmez. Sürüm sıra adıdır, commit kimliği kabul edilmez:

```bash
pnpm build && pnpm preview:bundle --surum 2 --tarih "$(git log -1 --format=%cI)"
```

Ana sayfadaki "Son güncellemeler" listesi `scripts/preview-updates.json` dosyasından gelir; yeni madde başa yazılır. Barındıran, arama özeti için bir meta etiketi istiyorsa adı `--arama-etiketi` ile verilir. Sınırları: pakette çevrimdışı kullanım ve ana ekrana ekleme yoktur; adı `_` ya da `.` ile başlayan yol üretilmez. Beklenmeyen bir girdide betik paket yazmadan hata verir.

## Mimari

Ayrıntı ve gerekçeler: [docs/adr/0001-mimari.md](docs/adr/0001-mimari.md).

```
src/
├─ content.config.ts        Zod şeması: şema ihlali derleme hatasıdır
├─ content/                 İçerik (Git'te MDX + YAML)
│  ├─ disciplines/ courses/ topics/      taksonomi
│  ├─ concepts/tr/…/*.mdx                kavram sayfaları (dosya yolu = URL)
│  ├─ cards/tr/…/*.yaml                  akılda kalacak veriler, tekrar kartları, quiz
│  └─ misconceptions/*.yaml              paylaşılan yanılgı kaydı
├─ lib/
│  ├─ physics/              saf TypeScript fizik modelleri (DOM yok, birim testli)
│  ├─ sim/                  simülasyon sözleşmesi, kayıt defteri, sayfanın tanımını indiren yükleyici, terim sözlüğü, paylaşılan durum
│  ├─ content/              içerik sorguları ve dosyalar arası doğrulama
│  ├─ layout/               adalar için ayrılan yüksekliğin merdiveni ve okunması
│  ├─ srs/                  aralıklı tekrar (FSRS) ve IndexedDB
│  ├─ symbols.ts            alt simgenin yazımı (`T_H`) ve bütün yüzeylerin kullandığı ayrıştırıcısı
│  └─ format.ts             Türkçe sayı biçimi
├─ data/                    ölçülmüş veriler (island-reserve/, sayfa başına dosya; `pnpm reserve` yazar)
├─ components/
│  ├─ ui/                   Astro bileşenleri (istemciye JavaScript göndermez)
│  ├─ learn/                Svelte adaları: laboratuvar, quiz, tekrar kuyruğu
│  └─ sims/
│     ├─ views.ts           görünümleri ve kutularını klasörlerden toplar (tembel yüklenir)
│     ├─ shared/            görünümlerin ortak parçaları: araç çubuğu, tutamaç, tuval yardımcıları
│     ├─ venturi/           Venturi görünümü: Canvas çizimi + ölçek
│     └─ hydrostatic/       depo görünümü: yerleşim + Canvas çizimi
├─ pages/                   rotalar
└─ scripts/                 ada dışı HTML'i simülasyona bağlayan küçük betikler
integrations/
├─ service-worker.ts         derleme sonunda sw.js üretir (workbox-build)
└─ font-usage.ts             hiçbir sayfanın kullanmadığı yazı tiplerini ön-önbellek dışında bırakır
scripts/                     depo araçları: simge üretimi, ayrılan yüksekliğin ölçümü
tests/unit  tests/e2e
```

Üç ilke:

1. **İçerik veridir.** Kavram sayfası bir MDX dosyası ve bir YAML dosyasıdır. Sayfa düzenini şablon belirler; yazar sırayı bozamaz.
2. **Hesaplanan sayılar elle yazılmaz.** Çözümlü örnek, "Sıra sende" ve canlı quiz cevapları derleme anında fizik modelinden hesaplanır ve modelle çelişemez. Düz metindeki sabit sayılar (akılda kalacak veriler, sabit cevaplı quiz maddeleri) elle yazılır ve hakem kontrolüne tabidir.
3. **Fizik ve içerik çerçeveden bağımsızdır.** `src/lib/physics` ve `src/content` Astro ya da Svelte bilmez. Çerçeve değişse de bu iki varlık kalır.

## Kavram sayfası nasıl davranır

Şablon (`src/pages/[discipline]/[course]/[topic]/[concept].astro`) her kavramda aynı sırayı kurar. Sayfa iki katmandır:

- **Çekirdek** her zaman açıktır: tahmin ve simülasyon, açıklama ("Ne oluyor?"), formül, quiz, "Akılda kalsın". Konuyu tek başına öğretir. Simülasyonsuz sayfada (Katman C) simülasyonun yerinde sınıflandırma alıştırması durur; aşağıdaki maddelerin simülasyonla ilgili olanları o sayfada geçerli değildir ([ADR-0007](docs/adr/0007-simulasyonsuz-sayfa.md)).
- **Derinleş** (`#derinles`) beş kapıdan oluşur ve kapalı başlar: yanılgılar (`#yanilgilar`), gerçek dünya (`#uygulamalar`), çözümlü örnek ve "Sıra sende" (`#ornek`), türetim, varsayımlar ve "Nerede bozulur?" (`#turetim`), kaynaklar (`#kaynaklar`). Kapıdan sonra yalnızca sonraki kavram kartı ve sürüm satırı gelir.

Aşağıdaki davranışların her biri bilinçli bir karardır; değiştirmeden önce gerekçesini oku. Katmanların gerekçesi [docs/adr/0003-iki-katman.md](docs/adr/0003-iki-katman.md) içindedir.

- **Önce izle.** Ön bilgisinde `story` taşıyan sayfa başka bir sırayla açılır: canlı anlatım (`#izle`), formül, simülasyon ("Şimdi sen dene"), açıklama, quiz, özet, derinleş. Bugün Akışkanlar Mekaniği'nin sayfaları böyledir; öbürleri yukarıdaki sırayı korur. Anlatım, konuyu gerçek nesnelerle ve altyazıyla adım adım oynatır; ekrana gelince başlar, durdurulur, istenen adıma atlanır. Hareket azaltılmışsa kendiliğinden oynamaz. JavaScript yoksa ilk kare ve bütün altyazılar okunur. Sorudan önce geldiği için bu sayfalarda kapı bir tahmin değil, izleneni hatırlama sorusudur; giriş cümlesi de konuyu düz söyler.
- **Her sembol ve terim açıklanır.** Canlı anlatımlı sayfada formülün altında günlük dilde bir cümlesi (`says`) ve sembollerinin listesi durur; formüldeki sembole, metindeki altı noktalı terime dokununca açıklaması çıkar (`src/scripts/explain.ts`). Açıklamalar dersin sözlüğündedir (`src/content/glossary/<disiplin>/<ders>.yaml`); formülde geçip sözlükte olmayan sembol derlemeyi durdurur.
- **Önce tahmin.** Simülasyon, tahmin sorusu cevaplanana dek kilitlidir. Cevaptan sonra gösteri bir kez oynar; hareket azaltılmışsa tek adımda biter.
- **Dönüş ziyareti gösterinin bittiği durumda açılır.** Tahmin kayıtlıysa gösteri yeniden oynamaz, simülasyon gösterinin vardığı değerle başlar. Böylece açıklama, çözümlü örnek ve canlı quiz maddesi açılış durumunu değil gösterinin vardığı durumu anlatır: Bernoulli sayfasında düz boruyu değil daralmış boruyu, Hidrostatik Basınç sayfasında dik çeperli depoyu değil ince borulu depoyu. "Sıfırla" yine açılış durumuna döner.
- **Görev, öğrencinin kendi ulaştığı durumda sayılır.** Hedef durum bir hazır ayarla ya da karttaki "Simülasyonda göster" düğmesiyle hazır gelirse görev tamamlanmaz; öğrenci bir değeri değiştirip hedefe kendisi ulaşır. Hazır ayarlar ve kart düğmeleri hiçbir zaman kilitli değildir.
- **Hedef çizimin yanındadır.** Öğrenci kaydırıcıyı oynatırken o anki görevin kısa hali (içerikteki `short` alanı, en çok 28 karakter) ve tamamlanınca kısa bir onay, çizimin hemen yanındaki satırda görünür. Görev o an sayılamıyorsa satır hedefi değil engeli söyler: "önce soruyu cevapla" (görevin sorusu bekliyor) ya da "hedefe kendin ulaş" (hedef durum hazır geldi). Satır bir düğmedir: andığı görevi görev listesinde hedefiyle birlikte gösterir (görev ekrana sığmıyorsa başını) ve odağı göreve, sorusu bekliyorsa sorusuna taşır; adı eylemini de söyler ("…, göreve git") ve vardığı yer, dokunuşla gelindiğinde de çerçevelenir. Gösteri kendiliğinden bittiğinde ve hiçbir görev tamamlanmamışsa satır birkaç saniye görevlere işaret eder ("3 görev seni bekliyor"). Tam hedef, ipucu ve açıklama görev listesinde kalır; cevaplanan görev sorusunun sonucu ve açıklaması da görev tamamlandıktan sonra orada durur.
- **Formül ile çizim bağlıdır.** Formülde renkli bir terim seçilince "Simülasyonda gör" düğmesi çizime götürür ve aynı renkli öğe öne çıkar; çizimin yanındaki "Vurgu: … ✕" düğmesi vurguyu kaldırır. Düğme kullanım ipucunun yerini alır, görev satırı ise altına iner: vurguyu açık bırakan öğrenci de hedefi ve onayı çizimin yanında görür. Üçü birlikteyken de 360x740 telefonda çizim ile iki kaydırıcı aynı ekrandadır. Simülasyonu vurgu tanımlamayan sayfada formülde renkli terim ve vurgu düğmesi yoktur (Süreklilik Denklemi: basıncın rengi orada bilerek kullanılmaz).
- **Özet quizden sonra gelir.** "Akılda kalsın" quizin altındadır; üstünde dursaydı cevaplar sorularla aynı ekranda olurdu.
- **Kapı yerel bir `<details>` öğesidir.** Kapı, bölümün eski kimliğini taşır; özetinde bölümün başlığı, içerikten hesaplanan kısa bir tanıtım satırı ("Sıvı tabana ağırlığı kadar basar · +2") ve açık/kapalı göstergesi vardır. Tanıtım satırı elle yazılmaz (`src/lib/content/doors.ts`). Özetin tamamı dokunma hedefidir, klavyeyle ulaşılır ve açık/kapalı durumunu ekran okuyucuya bildirir. Her ziyaret kapalı kapılarla başlar; açık kapılar hiçbir yerde saklanmaz.
- **Yenilemede ve geri-ileri gezintisinde açık kapılar açık kalır.** Kapıların durumu o geçmiş kaydının `history.state.doors` alanına yazılır (`src/scripts/doors.ts`); kavram sayfasında son kapının ardındaki satır içi betik kapıları ayrıştırma sırasında, ilk boyamadan ve tarayıcı kaydırma konumunu geri yüklemeden önce yeniden açar. Kayıttaki kimliklerden biri bu sayfanın bir kapısıysa tarayıcı ayrıştırma bitene dek, en çok bir saniye, hiçbir kare boyamaz (başlıktaki betiğin eklediği `<link rel="expect" blocking="render">`; hedefi bilerek sayfada yoktur, betik onu bir saniye sonra kaldırır). Kapı kimliklerini betiğe şablon yazar (`DOOR_IDS`, `src/lib/content/doors.ts`); kayıtta kapı olmayan kimlikler boyamayı bekletmez. Ayrıştırma bir saniye içinde biterse ilk kare kapıyı açık ve öğrenciyi eski konumunun yakınında gösterir, sayfanın başını göstermez. HTML yavaş gelirse ya da yüklü bir cihazda ayrıştırma bir saniyeden uzun sürerse süre dolunca sayfa yine boyanır: öğrenci ayrıştırma bitene dek sayfanın başını kapı kapalıyken görür, sonra görünüm bir kez eski konuma, kapı açıkken sıçrar. Sayfa yerleşirken okunan satır yerinde kalır: laboratuvar ve quiz yuvaları ada hazır olana dek ayrılan yükseklikte tutulur ([ADR-0005](docs/adr/0005-genis-ekran-duzeni.md)). Yeni bir ziyarette kapılar kapalıdır.
- **Kapının içindeki öğeye ya da kapının kendisine giden bağlantı kapıyı açar.** Sayfa `#yanilgi-<kimlik>` ya da `#ornek` gibi bir çapayla açıldığında ve aynı sayfadaki bir bağlantıya tıklandığında betik çevreleyen kapıları (hedef kapıysa kapıyı da) açar ve kaydırmayı tarayıcıya bırakır. Tıklama dışındaki parça gezintisinde (adres çubuğu, `location.hash`, parçalar arasında geri-ileri; `hashchange`) tarayıcı kaydırmaya kapı kapalıyken başlar; betik kapıyı açınca çapa kaydırmasını bir kez yeniden yapar. Yükte kaydıran betikler laboratuvarın `keepHashTarget` işlevi ile ada yuvasının bırakılmasıdır (`src/lib/layout/hold.ts`; yalnızca yuva okurun gördüğü yerin üstündeyse, boy farkı kadar). Quizde yanlış cevabın "Yaygın yanılgı" etiketi yanılgı kartına, tamamlanan görevin "Gerçek dünyada gör" bağlantısı gerçek dünya kartına götürür. Kart kimlikleri `yanilgi-<kimlik>` ve `uygulama-<kimlik>`dir.
- **Yazdırırken bütün kapılar (ve türetimin adımları) açılır**, yazdırma bitince yalnızca bu yüzden açılanlar kapanır.
- **JavaScript olmadan** sayfa okunur ve her kapı dokunuşla ya da klavyeyle açılır. Kapının içine giden bağlantı, tarayıcı `<details>` öğesini parça çapası için kendiliğinden açıyorsa hedefe iner; açmıyorsa en iyi ihtimalle kapıya iner. Bu kabul edilmiş bir sınırdır (ADR-0003).
- **Süre içerikten hesaplanır, elle yazılmaz.** Sayfa başlığı çekirdek süreyi ("8 dk") ve derinleş süresini gösterir; "derinleş +9 dk" bağlantısı `#derinles` bölümüne götürür, "Derinleş" başlığında da aynı süre durur. Ders ve konu listeleri ile JSON-LD `timeRequired` çekirdek süreyi kullanır. Sayı, dakikada 160 sözcük okuyan ve her etkileşimi bir kez, takılmadan yapan bir öğrencinin tahminidir ve ölçümle ayarlanmamıştır (ADR-0003).
- **İlk tekrar ertesi güne kalır.** Quizden sonra tekrar kuyruğuna eklenen kartın ilk vadesi yaklaşık 20 saat sonradır (`src/lib/srs/scheduler.ts`). Quiz aynı günün geri çağırması sayılır; hemen sorulan kart hafızayı değil az önce okunanı ölçerdi.
- **Klavye odağı çizimi gereğinden fazla örtmez.** Tek sütunlu tezgâhta (60rem'den dar ekran) her kontrol, çizimin üst kenarına uzanan bir kaydırma payı taşır (`ConceptLab`): Tab ile gelinince çizim de ekrandadır. Kontrol çizimden ekranın sığdırabileceğinden daha aşağıdaysa kontrol ekranın altına oturur ve çizimin yalnızca sığmayan üst kısmı ekran dışında kalır. Geniş ekranda kontroller çizimin yanındaki sütundadır; bu payı yalnızca araç satırının düğmeleri taşır.
- **Büyütülmüş yazıda düğme yazısı sözcük içinden bölünmez.** Sayfa (`body`) bir sorgu kabıdır; 16em'den dar sayfada (telefonda yaklaşık %150 yazı ve üstü) sayfanın kenar payı ve çerçeveli kutuların yan payları küçülür. Sütuna sığan her sözcük, düğmenin bir satırına da sığar.
- **Site başlığı yalnızca geniş ekranda yapışkandır** (48rem ve üstü). Telefonda ve büyütülmüş yazıda başlık sayfayla birlikte kayar; yapışkan kalsaydı alt satıra inen menü, gidilen başlığı ve klavyeyle odaklanan denetimi örterdi. İçindekiler şeridi de aynı genişlikten itibaren yapışır.

## Yeni kavram eklemek

Yazmaya başlamadan önce [docs/sayfa-yazim-rehberi.md](docs/sayfa-yazim-rehberi.md) dosyasını oku: önceki sayfalarda yapılmış hatalar, onlardan çıkan kurallar ve teslim denetim listesi.

Sayfa eklemek yeni dosya eklemektir (dosya listesi rehberde, "Yeni sayfa hangi dosyaları ekler"). Var olan dosyaya üç yerde dokunulur: yeni sayfaya en az bir eski sayfadan bağ açılır (rehber, 3.11), "Sıra sende" satırı `tests/build/wrong-answers.test.ts` tablosuna girer (12.6) ve yeni bir ders açan sayfa dersin dosyasında bir satır değiştirir (`status: active`).

1. Kavram, konusunun listesinde (`src/content/topics/<disiplin>/<ders>/<konu>.yaml`, `concepts`) var mı bak. Yoksa listeye dokunma: sayfa yerini kendi ön bilgisinde bildirir (`listing.after`: ardına gireceği kavramın kimliği, `listing.title_en`: İngilizce adı). Konu yeniyse dosyasını kavramla birlikte ekle.
2. Sayfayı yaz: `src/content/concepts/tr/<disiplin>/<ders>/<konu>/<kavram>.mdx`. Örnek olarak `hidrostatik-basinc.mdx` ya da `bernoulli-denklemi.mdx` dosyasını kullan. Sayfa `status: draft` iken yalnızca `pnpm dev` ile görünür; derlemeye `review` olunca girer. Taslağın fikstürü (6. adım) ve ölçümü (5. adım) olmaz, ikisi de `review` ile birlikte eklenir. Hangi öğenin çekirdeğe, hangisinin derinleşe gideceği aşağıda, "İki katman: ne nereye gider" başlığındadır; süre bütçesini baştan hesaba kat.
3. Kartları yaz: aynı yolda `src/content/cards/tr/…/<kavram>.yaml`. Yeni yanılgılar `src/content/misconceptions/` altına birer dosyadır.
4. `pnpm build` çalıştır. Eksik ya da tutarsız içerik, dosya adı ve nedeniyle birlikte derlemeyi durdurur; çekirdek ya da derinleş süre bütçesini aşan sayfa da böyle durdurulur (aşağıda). Şemayı ya da içeriği değiştirince `pnpm build --force` kullan.
5. `pnpm build && pnpm reserve` çalıştır ve yazdığı `src/data/island-reserve/<kavram kimliği>.json` dosyasını depoya ekle; betik öbür sayfaların dosyalarına dokunmaz. Adalar canlanmadan önce sayfanın zıplamaması için ayrılan yer, o sayfanın laboratuvarı ve quizi ölçülerek yazılır; ölçülmemiş sayfa birim testini ve yerleşim testini kırar. Ayrılan yer, iki yazı tipinde (Inter ve DejaVu Sans) adanın gerçek yüksekliğinin ±%15'i içinde kalmalıdır. Betik yazdıktan sonra bunu süpürerek doğrular: 320 ile 800 px arasında 8 px, 880 ile 1440 px arasında 80 px aralıkla, ayrıca her kademede ve ondan bir piksel önce; ihlal ederse hangi kavramın, adanın ve genişliğin dışarıda kaldığını tablolar ve o genişlikte merdivene kademe eklemeni ister (`src/lib/layout/reserve-ladder.ts` ile şablondaki medya sorguları, ikisini `tests/unit/reserve.test.ts` eşler). Yazmadan yalnızca denetlemek için `pnpm reserve --check` çalıştır; bu bir geliştirici aracıdır, CI'da koşmaz. Ölçüm iki yazı tipi ister; biri kurulu değilse betik dosyayı yazmaz, `dist/` kaynaktan eskiyse de çalışmayı reddeder. Laboratuvarın ya da quizin boyunu değiştiren her içerik değişikliğinden sonra yalnızca o sayfa yeniden ölçülür (`pnpm reserve --page <kavram>`).
6. Sayfanın fikstürünü `tests/e2e/support/pages/<slug>.ts` dosyasına yaz ("Testler"); listeler onu dizinden bulur. Sayfa başına testler (`SAYFA_BASINA`, bugün 8 uçtan uca test) ve bütün derleme testleri sayfaya kendiliğinden koşar; bütçe de sayfayla birlikte aynı sayı kadar büyür. Fikstürü yazılmamış derlenmiş sayfayı `pnpm test:budget` hata olarak gösterir. Sayfanın kendi metin iddiaları (metindeki sözcükler, görevler, hazır ayarlar, kapının cevabı) `tests/build/pages/<slug>.test.ts` dosyasına yazılır; dosya zorunludur, yoksa derleme testi düşer. Giriş cümlesinin söylememesi gerekenler fikstürün `lede` alanındadır. Yalnızca tarayıcı gerektiren bir iddia için `hidrostatik-content.spec.ts` örneğindeki gibi bir spec yazılabilir, ama sayfa başına pay bunu içermez: ya bir sayfa başına teste adım olarak girer ya da bütçeyi gerekçesiyle büyütür. `pnpm test:budget` sayının bütçede kaldığını söyler.

Canlı anlatımlı sayfa için ek adımlar:

1. Sahneyi çiz: `src/components/story/scenes/<kavram>.svelte`. Örnek `bernoulli-denklemi.svelte`; ortak parçalar `src/components/story/kit/`, hareket hesapları `engine.ts` içindedir. Sahne yalnızca aldığı dört değerden (`step`, `t`, `k`, `s`) çizilir: kendi zamanlayıcısı ve rastgeleliği yoktur, her an tek başına çizilebilir. Hazır nesneler `sprites/` altındadır.
2. Ön bilgiye `story` (3-8 adım, her biri en çok 190 karakter) ve her formüle `says` yaz.
3. Dersin sözlüğüne sayfanın sembollerini ve terimlerini ekle. Harf bu sayfada başka anlam taşıyorsa `pages.<kavram>` altına yaz.
4. `pnpm build && pnpm posters <kavram>` listelerdeki küçük resmi yazar (`src/assets/posters/`); dosyayı depoya ekle.

Derlemenin denetlediği kurallardan bazıları:

- Her yanılgı en az bir quiz maddesiyle sınanır.
- Akılda kalacak veriler 3 ile 5 arasındadır ve en az üç farklı türdedir.
- Simülasyona yüklenen varsayılan ve hazır ayar değerleri kaydırıcı aralığındadır (sessiz kırpma olmaz).
- Hazır ayarlar her parametreyi sayar ve değerleri kaydırıcı adımına oturur.
- Bir görevin koşulu sayfa açılışında ya da gösterinin bittiği durumda zaten sağlanmış olamaz.
- Sayfa düzeyindeki çizim seçeneği (`sim.view`) simülasyonun tanıdığı bir seçenektir; seçeneğin sabit tuttuğu parametreler (Venturi'nin ölçme tüplerinde akışkan ve p₁) kontrol olamaz ve hazır ayarla değişemez.
- Formül yalnızca simülasyonun çiziminde gösterebildiği terimleri renklendirir (`SimDefinition.highlights`).
- İçerik dosyasındaki tanınmayan anahtar (yazım hatası dahil) derleme hatasıdır.
- Taksonomi bağlantıları (konu → ders → disiplin) var olan dosyaları gösterir.
- Canlı metindeki `{{kimlik}}` belirteçleri simülasyonun gerçek bir büyüklüğüne karşılık gelir.
- Hakemsiz içerik `published` olamaz.
- Ön koşul ilişkilerinde döngü yoktur.
- Çekirdek süresi 480 s'yi, derinleş süresi 720 s'yi aşmaz (aşağıda).
- İlk formül `depth: true` taşımaz.
- Görev ipucu ve "Sıra sende" alan ipucu en çok 35, hazır ayar açıklaması en çok 25 sözcüktür.
- Quiz 3 ile 8 madde taşır.

İçerik şeması metni derlenirken dönüştürür (değer ile birimi bağlayan `tieUnits` gibi). Astro, dosyası değişmeyen içeriğin dönüştürülmüş hâlini önbellekte tutar: şemayı ya da dönüşümü değiştirdikten sonra `pnpm build --force` ile derle, yoksa yerel çıktı eski dönüşümü gösterir. CI her seferinde sıfırdan derler.

### İki katman: ne nereye gider

Çekirdek, kapıları hiç açmayan öğrencinin kavramı öğrendiği kısımdır; derinleş merak edenin açtığı kısımdır.

| Katman | Ne içerir |
| --- | --- |
| Çekirdek | Açılış cümlesi, tahmin kapısı ve simülasyon, görevler, MDX gövdesi, çekirdek formüller, quiz, kendi kelimelerinle alanı, "Akılda kalsın" |
| Derinleş | Yanılgı kartları, gerçek dünya kartları, çözümlü örnek ve "Sıra sende", `depth: true` formüller, türetim, varsayımlar, "Nerede bozulur?", kaynaklar |

- **`depth` bayrağı.** Formül listesinin ilk formülü sayfanın ana bağıntısıdır ve her zaman çekirdektedir; ona `depth: true` yazılamaz. Öbür formüller varsayılan olarak çekirdektedir. Birincil olmayan bir formülü (ör. Bernoulli'de yük biçimi ve durma basıncı) derinleşe almak için formülün altına `depth: true` yazılır. Böyle formüller "Türetim" kapısında, türetimden önce, aynı terim vurgusuyla görünür; kapının başlığı "Diğer formüller, türetim ve sınırlar" olur ve tanıtım satırı formül adlarıyla başlar. Varsayımlar derinleştedir; bu yüzden ilk formülün notu geçerlilik koşulunu tek cümleyle söyler.
- **Quiz yalnızca çekirdeğin öğrettiğini sorar.** Her quiz maddesi, quizin üstündeki çekirdek içerikten cevaplanabilmelidir; yanılgı kartı, çözümlü örnek ya da türetim kapıda kaldığı için cevabı oradan öğrenilen madde yazılmaz. Bu kural yazarındır, derleme denetlemez. Her yanılgı yine en az bir quiz maddesiyle sınanır; kartı derinleştedir, ama maddenin kendisi çekirdekten cevaplanır.
- **Sıra sende** tek ada olarak kapının içindedir; laboratuvar ve quiz çekirdekte kalır.
- **Süre bütçesi.** Çekirdek en çok 480 s (8 dk; canlı anlatımı olan sayfada 540 s), derinleş en çok 720 s (12 dk) sürebilir; karşılaştırma ham saniyelerle yapılır, başlıktaki dakika yukarı yuvarlanmıştır. Hesap tek modüldedir: `src/lib/content/reading-time.ts` (sabitlerin hepsi `READING` içinde, bütçe `BUDGET` içinde). Okuma hızı dakikada 160 sözcüktür; sözcük, boşlukla ayrılmış ve en az bir harf ya da rakam taşıyan parçadır, formülün LaTeX'i sözcük sayılmaz (yalnızca içindeki `\text{…}` sayılır), canlı değer (`{{kimlik}}`, `<Canli />`) tek sözcüktür. Sabit süreler: tahmin kapısı 15 s ve gösterinin süresi, her görev 60 s (tahmin sorusu varsa 15 s daha), her çekirdek formül 10 s, quiz maddesi seçmeliyse 15 s sayısalsa 40 s, kendi kelimelerinle alanı 30 s; derinleşte her derinleş formülü, türetim adımı ve formüllü çözümlü örnek adımı 10 s, "Sıra sende" alanı başına 60 s. Sayı bir tahmindir ve ölçümle ayarlanmamıştır.
- **Bütçe aşılınca derleme şunu söyler** (sayılar örnektir):

  ```
  <dosya yolu>: çekirdek süresi bütçeyi 215 s aşıyor (695 s; sınır 480 s). En büyük katkılar: Görev ornek-gorev-1 127,1 s, Görev ornek-gorev-2 108 s, Metin (Ne oluyor?) 66,8 s.
  ```

  İleti dosyayı, aşımı ve üç en büyük katkıyı söyler; kırpılacak yer çoğunlukla ilk iki katkıdadır. Aşım bir içerik hatasıdır ve derlemeyi durdurur. `status: draft` sayfada aynı bulgu yalnızca uyarıdır (bir kez yazılır) ve sayfa `pnpm dev` ile görünmeye devam eder; taslak zaten üretim derlemesine girmez, bu yüzden uyarıyı yok sayma. Bütün katkıların dökümü `readingTime()` işlevinin döndürdüğü `contributors` listesindedir.
- **Sayılmayan metin sınırlıdır.** İstenince açılan ipuçları ve hazır ayar açıklamaları süreye girmez; metin oraya kaymasın diye görev ipucu ile "Sıra sende" alan ipucu en çok 35, hazır ayar açıklaması en çok 25 sözcüktür. Aşan metin derleme hatasıdır.
- **Kaldırılan alan.** `estimated_minutes` şemadan kalktı; yazarsan tanınmayan anahtar hatası alırsın.

Simülasyonsuz sayfa (Katman C) `sim` ve `challenges` yerine `classify` alanını taşır: üç soru, örnekler ve her örneğin takıldığı sorular (`stops`). Şablon alıştırmayı `src/components/learn/ClassifyLab.svelte` ile çizer; Katman A ve B'de simülasyonsuz sayfa derleme hatasıdır. Adımlar [yazım rehberinde](docs/sayfa-yazim-rehberi.md) "Simülasyonsuz sayfa (Katman C)" başlığında, gerekçe [ADR-0007](docs/adr/0007-simulasyonsuz-sayfa.md) içindedir. Yalnızca okuma içeren sayfa yoktur.

## Yeni simülasyon eklemek

İkinci simülasyon (hidrostatik depo) eklenirken genel sayılan katmandaki Venturi'ye özgü yerler ayıklandı; gerekçeler [docs/adr/0002-ikinci-simulasyon.md](docs/adr/0002-ikinci-simulasyon.md) içinde. Bir simülasyonun parçaları şunlardır; hepsi yeni dosyadır, `<ad>` simülasyonun anahtarıdır:

1. **Fizik modeli.** `src/lib/physics/<ad>.ts` içinde saf fonksiyonlar (DOM yok) ve `tests/unit/<ad>.test.ts` içinde değişmezleri ile elle hesaplanmış örnek değerleri. Sabitler `physics/constants.ts` dosyasından gelir: yerçekimi ivmesi site genelinde 9,81 m/s²'dir ki elle yapılan hesap ekrandaki sayıyı tutsun.
2. **Simülasyon tanımı.** `src/lib/sim/<ad>.sim.ts` içinde bir `SimDefinition`: `key`, parametreler, büyüklükler (birim ve basamak sayısıyla), `highlights`, gerekiyorsa `validity`, `defaults`, `range`, `normalize` ve `solve`.
   - `highlights`, çizimin öne çıkarabildiği terimleri ve o sayfadaki adlarını sayar. Tür sözlüğü `src/lib/sim/terms.ts` içindedir (`static`, `dynamic`, `elevation`; formüldeki makroları `\st`, `\dy`, `\el`). Formül bölümündeki vurgu düğmeleri ve çizimin yanındaki "Vurgu: …" düğmesi adlarını buradan alır; içerik doğrulayıcı, formülün yalnızca bu terimleri renklendirmesine izin verir. Yeni bir tür sözlüğe bir satır; `global.css` içine formül ve vurgu düğmesi için bir renk kuralı ve bir `--c-<tür>` değişkeni; tuvalin o renkle çizebilmesi için de `shared/canvas.ts` içindeki `Theme` tipine ve `readTheme` işlevine bir alan ister. Makro bağımsız değişkenini her zaman `{…}` içinde alır (`\dy{v}`); doğrulayıcı parantezsiz yazımı reddeder.
   - `validity`, modelin geçersiz ya da şüpheli sayıldığı bayrakları, o durumda gerçek bir okuma olmayan büyüklükleri ve çözümlü örneğin notunu bildirir. Sayfa betiği ve şablon tek tek büyüklük adı bilmez. Model her durumda geçerliyse alan yazılmaz (hidrostatik depo ve süreklilik borusu böyledir).
   - Tanımdaki metinler (parametrelerin `hint` alanı) içerik şemasından geçmez; değer ile birimi ("750 kg/m³") `tieUnits` ile elle bağlarsın. `tests/unit/sim-contract.test.ts` her `hint` metninin bağlı olduğunu denetler. `tieUnits` kapalı bir birim listesi (`src/lib/units.ts`, `UNITS`) bilir: mol ya da lm gibi yeni bir birim o listeye ve `tests/unit/format.test.ts` içindeki örneklere birer satırdır (fikstürün `units` alanını hiçbir test okumaz); eklenmezse hiçbir test kırılmaz, birim yalnızca satır sonunda sayıdan ayrılır.
   - `normalize` kullanıcı etkileşimini arayüz aralığına sıkıştırır, `solve` ise verilen değeri olduğu gibi çözer. İki yol bilinçli olarak ayrıdır: içerikteki "10 m/s", kaydırıcı 6'da bitiyor diye 6 olmaz.
3. **Kayıt.** Elle yazılan kayıt listesi yoktur; dosyalar adlarından bulunur. `src/lib/sim/registry.ts`, `<ad>.sim.ts` dosyasının adı `Sim` ile biten tek dışa aktarımını alır ve anahtarının dosya adı olmasını ister. `src/components/sims/views.ts`, görünümü `<ad>/<Ad>View.svelte` yolundan, çizim kutusunu `<ad>/stage.ts` içindeki `stage` dışa aktarımından toplar; klasörde `View.svelte` ile biten başka dosya hatadır. Kayıt defteri bütün tanımları birden yükler; yalnızca derlemede (şablon, içerik doğrulama) ve testlerde kullanılır, tarayıcı kodu onu `await import()` ile de istemez. Tarayıcıda sayfa kendi simülasyonunun tanımını, fiziğini (`src/lib/sim/page-sim.ts`) ve görünümünü indirir, öbürlerininkini değil; bir görünüm bu yüzden başka bir simülasyonun `.sim.ts` dosyasını içe aktarmaz ([ADR-0008](docs/adr/0008-sayfa-basina-simulasyon-tanimi.md)). Eşliği `tests/unit/views.test.ts` ve `tests/unit/stage.test.ts`, her tanımın sözleşmeye uyduğunu `tests/unit/sim-contract.test.ts`, tanımların öbür sayfalara durağan ya da dinamik bir içe aktarmayla sızmadığını `tests/build/sim-chunks.test.ts`, yükleyicinin yalnızca sayfanın tanımını istediğini `tests/unit/page-sim.test.ts` denetler.
4. **Görünüm.** `src/components/sims/<ad>/` altında, `SimViewProps` sözleşmesine uyan bir Svelte bileşeni (`src/components/learn/types.ts`). Yerleşim ve çizim saf modüllerde durur (`geometry.ts`, `renderer.ts`) ve birim testlidir; bileşen yalnızca durumu okur ve çizdirir.
   - Görünüm sözleşmesinin üç yükümlülüğü sessizce unutulur: `children` (parametre kontrolleri) bölmenin hemen arkasında çizilir, çizimden bir parametre yazılmadan önce `oninteract` çağrılır, `locked` iken sürükleme tutamacı gösterilmez. İlki ve sonuncusu `tests/e2e/concepts-cross.spec.ts` içinde her kavram sayfası için sınanır; `oninteract` sınanmaz, sen kontrol et.
   - Görünümün kökü `view` sınıfını taşır; çizim alanı `stage` sınıflı ve `data-sim-stage` işaretlidir; tahmin sonrası gösteri o alan ekrana girince başlar. Çizim alanının boyunu CSS verir: oranı ve sınırları simülasyonun klasöründeki `stage.ts` dosyasındadır, görünüm kutuyu gözlemler ve tuvalini ölçtüğü genişlik ve yüksekliğe göre boyutlandırır; yer tutucu aynı kutuyu ayırır (telefon genişliğinde sınanır; geniş ekranda çizimin boyu pencerenin yüksekliğiyle sınırlıysa yer tutucu çizim yerleşene dek 54-78 px uzundur, ADR-0005).
   - Yerleşim sözleşmesi öznitelikleridir (ayrıntısı `SimViewProps` belgesinde): kök `data-sim-view`, ilk çocuğu `data-sim-pane` (çizim alanı, `data-sim-toolbar` araç satırı, `data-sim-key` açıklama, `data-sim-key="alerts"` çıkıp kaybolan uyarılar), ardından `children` (kontroller, `data-sim-controls`) ve `data-sim-readout` tablolar. Geniş ekranda (60rem ve üstü) laboratuvar bu özniteliklere bakarak iki sütun kurar: solda kalıcı kısmı (çizim, araç satırı, açıklama) sığarsa yapışan bölme, sağda kontroller, görevler ve tablolar; uyarılar yapışık bölmeyi oynatmaz, ekrana sığmayan kısımları ekranın altına taşar (`src/lib/layout/pin.ts`). Telefonda bölme kutusuzdur: açıklama ve uyarılar DOM'da kontrollerden önce gelir, ekranda eskisi gibi altlarında durur. Laboratuvarın yuvası görünüm yerleşene dek ayrılan yükseklikte tutulur ve iki kare sonra bırakılır (`src/lib/layout/hold.ts`); görünüm çizim alanını ilk karede ölçüp tuvalini kurmalıdır. Gerekçeler [ADR-0005](docs/adr/0005-genis-ekran-duzeni.md) içindedir. Tablonun dar düzen kuralları `@container` iledir. Ölçüm betiği ve ortak e2e yardımcısı yalnızca `data-sim-stage`i bekler: çizim tuval olmak zorunda değildir (SVG ya da DOM olabilir). Tuvale özgü testler (`support/canvas.ts`) ise `.stage canvas` okur.
   - Ortak testlerin dayandığı sınıf adları: okuma tablosu `.readout`, uyarılar `.alerts .alert` (`alert--warn`, `alert--bad`), ekran okuyucu özeti `.view > [role=status]`.
   - Çizimin altındaki satır ortak `shared/SimToolbar.svelte` bileşenidir: vurgu düğmesi, görev satırı ve kullanım ipucu her görünümde aynı davranır. Sürekli hareketi olmayan görünüm `motion` vermez; duraklatma düğmesi de çıkmaz.
   - Sürükleme tutamacı `shared/DragHandle.svelte` bileşenidir (44 px hedef, sekme sırasının dışında); aynı parametre her zaman bir kaydırıcıda da vardır. Renkler, soluklaşma ve halelenmiş, alt simgeli yazı (`writeLabel`, ölçüsü `measureIn`) `shared/canvas.ts` içindedir; tablo ve lejant aynı simgeyi `symbols` ile yazar (rehber, 3.12). Temadaki `mark` (`--c-mark`, pembe) bir terimin rengi değildir: Süreklilik çiziminde aynı hacmin izlendiği işaretli dilimleri, akarken yerinde kalan iki sabit dilimin çerçevesini ve onların "0,2 L" etiketlerini boyar; mavi (basınç) ve turuncu (hız) bu iş için kullanılamaz.
   - Sahne durağansa çizim döngüsü kurulmaz: tuval, onu etkileyen bir şey değişince bir kez yeniden çizilir.
   - Tuvale yazılan her değer, okuma tablosundaki hücreyle aynı biçimlendirilmiş metindir (`formatById`).
5. **İçerik.** Kavram sayfası `sim.component` alanıyla anahtara başvurur ("Yeni kavram eklemek"). Gösteri tek bir sayısal parametreyi hedefine kaydırır; hazır ayarlar ve görev koşulları tanımdaki kimliklerle yazılır.
6. **Ayrılan yükseklik.** `pnpm build && pnpm reserve`; yeni sayfanın dosyası (`src/data/island-reserve/<kavram kimliği>.json`) depoya eklenir.
7. **Testler.** Sayfanın fikstürü `tests/e2e/support/pages/<slug>.ts` dosyasına yazılır; ortak testler ona kendiliğinden koşar. Sayfaya özgü yardımcılar aynı dosyada durur; çizim çağrılarını kaydeden sahte tuval birim testlerinde `tests/unit/support/recording-canvas.ts` dosyasında hazırdır. Yeni simülasyonu taşıyan ilk sayfa, sayfa başına testlere ek olarak görünüm sözleşmesi testini ve geniş ekran düzeni testini (`SIMS`) kendiliğinden alır; fikstürüne biri uyarı açmayan, biri uyarı açan iki hazır ayarın adını (`presets`) yazar; simülasyon hiçbir ayarda uyarı vermiyorsa (Süreklilik) `alert` `null` yazılır ve uyarıya bağlı adımlar o sayfada koşmaz. Sayfanın uyarısız hazır ayarı yoksa (Sifon: iki hazır ayarın ikisi de bir bölge uyarısı açar) `calm` `null` yazılır; geniş ekran testinin uyarısız adımı o zaman açılış durumunda koşar ve açılışta uyarı olmadığını sınar. Görünümün kendi testleri ayrı spec dosyalarıdır ve test bütçesine girer: yeni simülasyonun payı (`SIM_BASINA`) bu dosyalara bugün 3 test bırakır ([ADR-0006](docs/adr/0006-sayfa-basina-test-butcesi.md)); çizimin yalnızca saf modülden gelen gerçeklerini kaydeden tuvalle birim testine, gerçek yazı tipine bağlı olanları (yazıların çakışması, sığması) tarayıcıya yaz, aynı kurulumu yineleyen testleri tek testte topla. CI'da uçtan uca testler üç parçadadır; bir parçanın test adımı yaklaşık 240 saniyeyi geçince parça eklenir. Hidrostatik depo için: `hidrostatik-lab.spec.ts` (laboratuvar sözleşmesi), `hidrostatik-canvas.spec.ts` (çizim modelin söylediğini söyler), `hidrostatik-labels.spec.ts` (tuvaldeki yazılar çakışmaz), `hidrostatik-content.spec.ts` (sayfanın kendi iddiaları). Yeni görünümün tek dosyası vardır: `tests/e2e/<kısa ad>-lab.spec.ts`, üç test. 320 px'te gerçek yazı tipiyle tuvaldeki yazılar çakışmaz ve değerler tablodakidir; iki görev fareyle ve klavyeyle tamamlanır; kilitli kapıda cevap çizilmez ve gösteri sonu durağan bir karedir (örnekler: `sifon-lab`, `kanat-lab`, `mohr-lab`, `euler-lab`). `concepts-cross.spec.ts` iki sayfanın kayıtlarının birbirine sızmadığını sınar.
8. **Karar notu.** Kapsam, model varsayımları, renklerin anlamı ve bilinen sınırlar `docs/sims/<anahtar>.md` dosyasına yazılır.

İki görünümün aynı olan parçaları `src/components/sims/shared/` altındadır ve yeni görünüm onları kullanır: `sim-view.css` (`.stage` kutusu ve içindeki tuval, açıklama listesi ve renk anahtarının kalıbı, uyarı kutuları `.alerts .alert`, okuma tablosu `.readout` ve onun 29.875rem'lik kap kuralı, zorlanmış renkler; görünüm `import '../shared/sim-view.css'` ile alır, kendi stilinde yalnızca renk anahtarlarının renkleri, satır renkleri ve tablosuna özgü dar düzen kuralları kalır), `observe.ts` (çizim alanının boyutunu ve piksel oranını izleyen gözlemciler), `SettledStatus.svelte` (değerler durulunca okunan ekran okuyucu özeti; kökün doğrudan çocuğu olarak yazılır) `highlight.ts` (çizimin gösterebildiği vurgu ve tablo üzerine gelince çalışan işlev) ve `particles.ts` (kesiti değişen bir borudan akışla taşınan parçacıklar ve hacim koordinatı; borunun biçimini, çizim ölçeğini ve izlerin rengini görünüm verir, Venturi ve süreklilik görünümleri kullanır). Ortak stil dosyası küreseldir; seçicileri görünümün kapsamlı kurallarıyla aynı özgüllüktedir, görünümdeki bir kural ortak kuralı eskisi gibi daha özgül olduğu için ezer. Bilinçli olarak görünümde kalanlar: boyuta göre çizen etki (Venturi'de uyuyan bir çizim döngüsü, Hidrostatik'te eşzamanlı tek çizim), tuval öğesi ve sürükleme işleyicileri (görünümün durumuna yazarlar), tablo hücresi parçacıkları ve `td wbr` kuralı (iki tablonun dar düzeni farklıdır).

## Bilinen sınırlar

Yeni simülasyonların modeline özgü sınırlar buraya değil `docs/sims/<anahtar>.md` dosyasına yazılır.

- Yazılmış kavram sayfalarının hepsi hakem bekliyor. İçerik üretimi, teknoloji değil, bu projenin darboğazıdır (bkz. plan, "Planındaki Zayıf Noktalar").
- Günlük Hayatta Bernoulli sayfasının ölçütü bir eleme aracıdır, kanıt değil: hızlı gazda, akışın zamanla değiştiği olayda ve iki yerin aynı akışta olup olmadığının belirsiz kaldığı örnekte (rüzgârda perde) tek başına karar vermez. Sayfanın kaynağı bir ders kitabıdır; kalp kapağı, dönen top, saç kurutma makinesi, vantilatör ve duş perdesi anlatımları kaynakla karşılaştırılmadı ve hakem notu taşır.
- Hidrostatik depo modeli atmosfere açık, durgun, sabit yoğunluklu sıvıyı çözer; çeperleri ya düşey ya yataydır. Kapalı ve basınçlandırılmış tank, ivmelenen kap ve eğik çeper modelde yoktur. Benzinin yoğunluğu (750 kg/m³) öğretim amaçlı yuvarlak bir değerdir. Çizimde depo yatayda 1,5 kat geniş çizilir (en ince boru telefonda da görünsün diye); alanlar yine hacimle orantılıdır.
- Rezonans modeli yalnızca kalıcı rejimi, doğrusal yayı ve büyüklüğü frekansla değişmeyen kuvveti çözer. Geçici hareket, dönen dengesizlik ve taban uyarımı modelde yoktur; Derinleş'te anılır. Sönüm oranı 0,10'da kesilir. Sahnedeki hareket ağır çekimdir (doğal frekansta iki saniyede bir tur).
- Serbest cisim diyagramının sahnesi tektir: 2 m'lik kol, duvarda mafsal, eğik halat ve tabela. Öğrenci her kesimde hazır seçeneklerden birini koyar, serbest ok çizmez; sürtünme, ivmelenen cisim ve üçten çok bilinmeyen modelde yoktur.
- Tahmin kapısı cevaplanmamışken kapının altındaki metin (çözümlü örnek, yanılgı kartları, canlı değerler) gösterinin vardığı durumu söyler ve bu yüzden kapının cevabını içerir. Şablon düzeyinde kabul edilmiş bir sınırdır; ayrıntı ADR-0002'de ("Kabul edilen sınırlar").
- Daha önce gelmiş öğrencinin laboratuvarı ayrılan yerden uzundur (kapı cevaplanmış, kayıtlı durum); sayfa bir çapayla açılırsa hedef yer değiştirebilir. Bu da kabul edilmiş şablon davranışıdır.
- Süreklilik modeli tek boyutludur: kesitteki ortalama hızı verir, kesit içindeki hız dağılımını vermez. Akışkan yalnızca sudur, yoğunluğu sabittir; hızlı akan gaz yalnızca metinde anlatılır: formülün notunda bir yan cümle, Derinleş'te "Nerede bozulur?" içinde sabit sayılarla. Kol, dolan depo ve ani kesit değişimi modelde yoktur; Derinleş'te anlatılır.
- Venturi modeli tek boyutlu, daimi ve sıkıştırılamazdır. Geçersiz olduğu yerde (kavitasyon, Ma > 0,3) uyarı verir, sonucu düzeltmez. Çizim, geçersiz bölgede buhar basıncı ya da mutlak vakum çizgisinde durur; tablodaki değerin üstü çizilir.
- "Gerçek akışkan" anahtarındaki kalıcı kayıp temsilidir: giriş-boğaz basınç farkının sabit %10'u. Boru sürtünmesi modellenmez; düz boruda kayıp sıfırdır.
- Tekrar verisi yalnızca tarayıcı deposundadır (IndexedDB). Tarayıcı verisi silinirse ya da Safari'de site 7 gün hiç açılmazsa kaybolabilir; dışa aktarma ve hesapla eşitleme henüz yok. Aynı tarayıcıdaki sekmeler birbirini ezmez: tekrar kuyruğu sekmeye her dönüşte depoyu yeniden okur, görev ve cevap kayıtları yazılmadan önce depodaki güncel haliyle birleştirilir.
- Tekrar hatırlatması yok. PWA ve TWA yerel bildirim zamanlayamaz; bu, Capacitor aşamasının gerekçesidir.
- Derinleş kapıları JavaScript olmadan açılır, ama kapının içindeki öğeye giden bağlantı `<details>` öğesini parça çapası için açmayan tarayıcıda yalnızca kapıya iner. Kapının kendisine giden bağlantıyı (`#ornek`) betik her tarayıcıda açar; betiğin kapalı olduğu durumda kapalı kapıya inilir. ADR-0003, "Kabul edilen sınırlar".
- Sayfa süresi bir tahmindir: sabitleri ölçülmemiştir (ADR-0003).
- Koyu tema tek temadır. Renkler `src/styles/global.css` içindeki belirteçlerdedir.
