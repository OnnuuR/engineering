# ADR-0005: Geniş ekranda iki sütunlu laboratuvar ve yenilemede kaymayan sayfa

Tarih: 2026-12-18. Durum: kabul edildi.

## Bağlam

Laboratuvar her ekranda tek sütundu: çizim, altında kontroller, en altta görevler. Geniş ekranda öğrenci son görevi okurken çizim ekrandan çıkıyordu; görevin sorduğu sonuç ile onu gösteren çizim aynı anda görünmüyordu. Sahibi şu düzeni onayladı: geniş ekranda çizim solda yapışık durur, kontroller ve görevler sağda kayar.

İkinci sorun yenilemeydi. Kayıtlı ilerlemesi olan öğrenci sayfanın derininde yenileyince okuduğu satır, ilk kareden sayfa yerleşene dek yüzlerce, kimi zaman binlerce piksel kayıyordu. Nedenler: adalar (laboratuvar, quiz) canlanırken boy değiştiriyordu, yalnızca betiğin açtığı düğmeler sonradan beliriyordu, tarayıcının geri yüklemesi yumuşak kaydırmayla sayfanın başından kayarak geliyordu ve Chrome eski konumu yükleme biterken bir kez daha piksel olarak uyguluyordu. Bu kayıt iki işin kararlarını toplar. ADR-0003'ün "kalan sınırlar" olarak yazdığı yerleşme kayması burada giderilmiştir. README'de "Yeni simülasyon eklemek" başlığı yazarın bilmesi gerekeni anlatır.

## Karar

| Konu | Karar |
| --- | --- |
| İki sütunun koşulları | Ekran `@media (min-width: 60rem)` ve laboratuvar `@container lab (min-width: 56rem)`. İkisi birden tutmazsa tezgâh bugünkü tek sütundur. CSS kararını tezgâha `--lab-wide: 1` olarak yazar, `ConceptLab` görev listesinin yerini bundan okur |
| Genişlik | Yalnızca simülasyon bölümü genişler: `min(100% - 2rem, 80rem)`. Metin bölümleri ve tahmin kapısı (tezgâhın üstünde, bölüm genişliğinde) değişmez |
| Izgara | `minmax(0, 1fr) minmax(19rem, 22rem)`. Solda bölme: çizim, araç satırı, açıklama, uyarılar. Sağda DOM sırasıyla kontroller, görev listesi, okuma tabloları. Sağ sütunun parça sayısını betik sayar (`--right-rows`); sınır yoktur |
| Yerleşim sözleşmesi | Görünüm parçalarını özniteliklerle işaretler; laboratuvar sınıf adına ya da sıraya bakmaz: `data-sim-view` (kök), `data-sim-pane` (kökün ilk çocuğu), `data-sim-stage`, `data-sim-toolbar` (`SimToolbar` koyar), `data-sim-key` (açıklama), `data-sim-key="alerts"` (çıkıp kaybolan uyarılar), `data-sim-controls` (`ParamControls` koyar), `data-sim-readout`. Ayrıntı `SimViewProps` belgesindedir (`src/components/learn/types.ts`) |
| Çizim alanının boyu | CSS verir: görünüm başına oran ve sınırlar `STAGES` kaydındadır (`views.ts`, `stage.ts`). Görünüm kutuyu gözlemler, tuvalin arka belleği CSS boyu çarpı (en çok 2'ye kırpılmış) piksel oranıdır. 320 px'lik yer tutucu kalktı; yer tutucu aynı kutuyu ayırır |
| Yapışma | Bölme yalnızca kalıcı kısmı (çizim, araç satırı, açıklama) yapışkan çubukların altında, 16 px payla ekrana sığarsa yapışır (`paneFit`, `src/lib/layout/pin.ts`). Uyarılar karara girmez. Geniş ekranda çizimin en çok yüksekliği kalıcı kısmın geri kalanını (`--pane-rest`, betik ölçer) ve iki satırlık bir uyarının yerini (`--alert-room: 5.5rem`) bütçeye katar |
| Tut ve bırak | Laboratuvar ve quiz yuvası (`[data-hold]`) ada hazır olana dek tam ayrılan yüksekliktedir, taşanı kırpılır (`overflow: clip`). Görünüm yerleşince iki kare sonra bir kez bırakılır; hata yolunda da, en geç 5 s sonra da. Ayrılan değer yoksa `height: auto`. Kod: `src/lib/layout/hold.ts` |
| Betiğin açtığı düğmeler | Formül vurgu düğmeleri, "Simülasyonda gör" satırı ve "Simülasyonda göster" düğmeleri yerlerinde ve `disabled` çizilir, `hidden` kullanılmaz. JavaScript yoksa `@media (scripting: none)` gizler |
| Yumuşak kaydırma | Yalnızca `html[data-loaded]` üzerinde (yüklemeden bir kare sonra) ve hareket azaltılmamışsa |
| Telefon | Görünüşü değişmez. DOM sırası değişir: açıklama ve uyarılar bölmede, kontrollerden öncedir; CSS `order` onları ekranda eski yerlerine koyar |

## Kararların gerekçeleri

**Eşik rem iledir ve iki koşuldur.** 60rem, 1280 px'lik pencerede yazı iki katına çıkınca tek sütuna dönmek içindir. Ama medya sorgusundaki rem tarayıcının varsayılan yazı boyutuna bakar, kök öğeye yazılan `font-size: 200%`e bakmaz; uçtan uca testler %200 yazıyı böyle taklit eder. Kap sorgusundaki rem kök yazı boyutuyla büyür: 56rem'lik ikinci koşul yazı büyüyünce de tek sütuna döndürür. Betik kararı CSS'ten okur (`--lab-wide`); ilk değeri `matchMedia` verir ve ilk boyamadan önce düzeltilir, CSS ile betik ayrışmaz.

**Sözleşme öznitelikle yazılır.** 170 sayfaya giderken yeni bir görünüm düzeni bedavaya almalıdır. Yapısal seçiciler (`.view > :nth-child`) görünümün içini bilirdi; öznitelikler görünümün neyi nereye koyacağını söyler, laboratuvar yalnızca onlara bakar. Sağ sütun yalnızca sözleşmenin parçalarını alır; sözleşme dışı bir çocuk (ekran okuyucu iletisi) yer kaplamaz.

**Okuma tabloları kutusuna bakar.** Tablonun dar düzeni ekrana değil kutusuna bağlıdır (`@container`): geniş ekranda 19-22rem'lik sütunda dar, telefonda eski genişliklerde dar düzene geçer. Eşikler (29,875rem ve 20,375rem) eski 34rem ve 24rem'lik ekran eşiklerinin telefonda tabloya bıraktığı genişliktir.

**Yalnızca sığarsa yapışır, sonra yerinden oynamaz.** Sığmayan yapışık bölmenin alt kısmı bölüm bitene dek görünmezdi; kısa ekranda bölme sayfayla kayar. İlk sürümde karar uyarıları da sayıyordu: Bernoulli'de 1280x800'de "Hızlı hava" iki uyarı açınca bölme yapışkanlığını yitiriyor, çizim [123, 562]'den [-127, 312]'ye, yarısı çubukların altına sıçrıyordu; 1366x657'de iki sayfada da bölme hiç yapışmıyordu. Uyarılar öğrencinin yaptığıyla çıkar; karara girselerdi sebep ile sonuç tam o anda ekrandan çıkardı. Şimdi yapışık bölme uyarıyla ekrandan uzarsa çizim yerinde kalır, uyarı kutusunun sığmayan alt kısmı ekranın altına taşar. Sürükleme sürerken karar değişmez, işaretçi bırakılınca yeniden ölçülür.

**Tut ve bırak, sayfa genelinde bekçi değil.** Ada canlanırken içinde olan biten (yedek içerik, yer tutucu, ayrı inen çizim, ölçülen tuval) yuvanın içinde kalır; yuvanın altındaki sayfa oynamaz. Bırakmada yuvanın alt kenarı önce ve sonra ölçülür; yuva okurun gördüğü alanın üstünde bitiyorsa sayfa farkı kadar kaydırılır (`releaseShift`). Kaydırma sabitlemesi olan tarayıcıda ölçülen fark sıfırdır; olmayanda düzeltmeyi bu kaydırma yapar. Yuva görünür alandaysa (ilk ziyaret) kaydırılmaz. Yuva tutulurken makalenin sonunda bir ekranlık (`100lvh`) boş alan durur: tutulan sayfa bırakılmış hâlinden kısa olabilir, sayfanın sonuna yakın yenileyen okur ilk karelerde sayfanın başını görüyordu.

**Chrome'un ikinci geri yüklemesi kapatılır, konum tutulmaz.** Chrome yenilemede eski konumu önce okunan öğeye göre, ilk boyamadan önce geri yükler; yuvalar tutulurken bu doğrudur. Ardından yükleme biterken kayıtlı piksel konumunu bir kez daha uygulayabilir; o piksel bırakılmış yerleşime göredir ve okunan satırı yüzlerce piksel kaydırıyordu. İlk çözüm sayfa genelinde, en çok 5 s süren bir kaydırma bekçisiydi; kararla dışarıda bırakılmış olduğu için kaldırıldı. Şimdi sayfa betiği, ilk geri yükleme olmuşsa ve bir yuva tutuluyorsa yalnızca bu yükleme için `history.scrollRestoration = 'manual'` yazar ve yükleme bitince `auto`ya döndürür (`skipLateRestore`). Sonraki yenileme ve geri-ileri gezinme yine geri yüklenir.

**Geç gelen ada izlenir.** Ada 5 s içinde gelmezse yuva bırakılır (öğrenci kırpılmış bir laboratuvarla kalmaz). Ada sonra gelince yuvanın boy farkı aynı kuralla kapatılır: DOM değiştiği görevde (`MutationObserver`) ve her boy değişiminde (`ResizeObserver`), ada yerleşene dek, ada hiç gelmezse 60 s. O süre boyunca tarayıcının kaydırma sabitlemesi kapalıdır (`overflow-anchor: none`); açık kalsaydı kimi zaman kapattığı farkı betik ikinci kez kaydırırdı. Bu düzeltmeden önce adanın parçaları 3 s geciktirilince quizdeki okunan satır +276 ile +877 px, 8 s geciktirilince +719 ile +837 px sıçrıyordu; Chrome'un sabitlemesi kapatmıyordu.

**Düğmeler yer tutar.** `[hidden] { display: none !important }` (global.css) yüzünden gizli başlayan düğmeler betik çalışınca araya giriyor, formül bölümünü yaklaşık 130 px itiyordu. Yerinde ve kapalı çizilen düğme yer tutar; ilk ziyarette "Simülasyonda gör" satırı görünmez ama yerindedir. Bu, sahibin kabul ettiği yaklaşık 50 px'lik satırdır; telefonda ilk ziyarette formül bölümünden aşağısı 65 px aşağıda başlar.

**Ayrılan yüksekliğe 960 px kademesi.** İki sütunlu tezgâh tek sütunludan çok kısadır; 768 px kademesi 960 ile 1279 px arasına tek sütunun değerini veriyordu (oran 1,19 ile 1,31). Merdivene 960 px (60rem) kademesi eklendi, merdiven 12 kademedir (ADR-0002'de 11). Ölçüm betiği 320 ile 800 px arasını 8 px, 880 ile 1440 px arasını 80 px aralıkla ve her kademeyi süpürür. Ölçülen laboratuvar değerleri 960 ve 1280 px'te Bernoulli 66 ve 65 rem, Hidrostatik 92 ve 92 rem. Tutma sayesinde yanlış bir değer yenilemede kayma yapmaz; parça bağlantısıyla gelen yeni ziyarette ise yine görünür, bu yüzden `pnpm reserve --check` kalır.

## Reddedilen seçenekler

- **Sayfa genelinde kaydırma bekçisi.** Okunan öğeyi not edip her kaydırmada yerine koyan betik ölçüde işe yarıyordu, ama tarayıcının işini her sayfada üstlenir, kullanıcının erken kaydırmasıyla yarışır ve gözlenen Chrome davranışına dayanır. Kaldırıldı; yerine yalnızca tarayıcının ikinci geri yüklemesi bu yükleme için kapatılır.
- **`localStorage`'da baş bayrağı** ("bu öğrenci cevapladı, cevaplanmış düzeni ayır"). Ziyaretler arası bir durum eklerdi ve sayfa HTML'i daha betik çalışmadan iki ayrı düzene bölünürdü.
- **İkinci, "cevaplanmış" ayrılan yükseklik merdiveni.** Her kavram için iki kat ölçüm; tutma kaymayı merdivenin doğruluğundan bağımsız kıldığı için gerekmedi.
- **Görünüm başına piksel kesin çizim formülleri.** Çizimin boyu CSS'te oranla ve sınırlarla verilir; birim testi CSS boyunun eski formüllerle 240 ile 1400 px arasında 0,5 px içinde uyuştuğunu denetler (`tests/unit/stage.test.ts`).
- **Uyarılar çıkınca bölmeyi yapışkanlıktan düşürmek ya da yukarı kaydırmak.** Düşürmek çizimi sıçratıyordu (yukarıda). Yukarı kaydırmak çizimi, öğrencinin değiştirdiğinin sonucunu gösterdiği anda çubukların altına sokardı.
- **Açıklamayı sağ sütuna almak.** Açıklama çizimin okunuşunun parçasıdır; çizimin yanında kalır ve bütçeye girer.

## Açık riskler

- **Safari denenmedi.** Safari'de kaydırma sabitlemesi yoktur; bırakmadaki ve geç gelen adadaki boy farkını orada betiğin kaydırması kapatır, ama bu hiç ölçülmedi. Telefon düzeninde bölmenin `display: contents` olduğu ızgarada yapışkanlık da Safari'de denenmedi. Ölçümlerin hepsi Chromium'dadır.
- **Telefonda DOM sırası değişti.** Açıklama ve uyarılar DOM'da kontrollerden öncedir; ekranda eskisi gibi altlarındadır. Odaklanabilen öğe taşımadıkları için sekme sırası aynıdır, ama telefondaki ekran okuyucu artık açıklamayı ve uyarıları kaydırıcılardan önce okur. Görev listesinin DOM'daki yeri de 60rem'in altında ve üstünde farklıdır.
- **Gerçek tarayıcı yazı yakınlaştırması.** Testler %200 yazıyı kök öğeye `font-size: 200%` yazarak taklit eder; ikinci koşul (kap sorgusu) bunun içindir. Tarayıcının varsayılan yazı boyutunu büyütmek 60rem'lik medya sorgusunu da tetikler; ama gerçek ayarla (Chrome ayarları, iOS Dinamik Yazı) iki sütun ile tek sütun arasındaki geçiş elle denenmedi.
- **Yapışık çizim görev satırıyla boy değiştirir.** Geniş ekranda çizimin en çok yüksekliği `--pane-rest`i izler. Gösteriden sonra 6 s görünen "N görev seni bekliyor" satırı sürerken çizim 1280x720'de 52 px (370'ten 318'e), 1280x800'de 38 px (436'dan 398'e) kısalır, sonra eski boyuna döner; üst kenarı oynamaz.
- **Uyarı ekranın altına taşabilir.** Bernoulli 1280x800'de "Hızlı hava" ile uyarı kutusu 800 px'lik pencerede [694, 848]'dedir: alt 48 px'i ekran dışındadır, öğrenci kaydırınca görünür. Hidrostatik 1366x657'de gösterinin vardığı durumun uyarısıyla bölmenin altı 657 px'lik pencerede 679 px'tedir.
- **Kısa ekranda Hidrostatik yapışmaz.** 1280x600 ve 1024x600'de bölme sayfayla kayar; son görev ekrandayken çizim [-250, 72]'dedir. Sağ sütunun odaklanabilen 13 öğesinin her biri bölmeyle örtüşmeden ekrana getirilebilir; sayfa kilitlenmez.
- **Geç gelen ada en çok 60 s izlenir.** Adası bundan da geç gelen yuvanın boy farkını tarayıcının sabitlemesi kapatır ya da kapatmaz.
- **Yer tutucu metni.** Ada hiç gelmezse 5 s sonra yer tutucu "Etkileşimli simülasyon yükleniyor…" demeye devam eder; bu değişiklikten öncesine aittir.

## Sonuçlar

Ölçümler Chromium'da (chrome-headless-shell), derlenmiş sitede, piksel oranı 1 ile yapıldı. Kayma, geç gelen ada, yapışkanlık ve pencere boyları bu kayıttaki son sürümde ölçüldü; çizim alanı ve telefon ölçümleri ilk sürümün (uyarı ve geç ada düzeltmelerinden önce) bağımsız incelemesindendir ve son sürümde bu kayıt için yeniden yapılmadı.

- **Yenilemede kayma.** Kayıtlı ilerleme (tahmin ve bir görev), hareket açık; okunan öğenin üst kenarı ilk kareden 4 s'ye dek her karede ölçüldü, kayma = en büyük |konum − son konum|. Üç durum: quiz başlığı ekranın 270 px'inde, "Gerçek dünya" kapısı açık ve son kartı ekranın altında, konu sayfasından geri gelme. İki sayfa, 1280x800 ve 390x844, durum başına 10 koşu.
  - Önce (iki sütunlu düzen yapılmış, tutma yokken): durum başına ortanca 95 ile 6339 px, en çok 7110 px.
  - Sonra (bu kayıttaki sürüm, 120 koşu): her durumda 0,1 ile 0,5 px; son konum ile yenilemeden önceki konum her koşuda aynı (0 px).
- **Geç gelen ada.** Adanın parçaları 3 s ve 8 s geciktirilip quizde yenilendi, iki sayfa, iki boyut, 10'ar koşu (80 koşu): en çok 1,9 px, son konum yenilemeden öncekinden en çok 2 px farklı. Önce: +276 ile +877 px.
- **Yapışkanlık.** 1280x800'de bölme yapışıkken uyarı açan hazır ayar (Bernoulli "Hızlı hava", Hidrostatik "Geniş hazne"), tıklamayla ve klavyeyle, iki kaydırma derinliğinde 10'ar koşu (80 koşu): çizimin üst kenarı 0 px oynadı, bölme her koşuda yapışık kaldı.
- **Pencere boyları.** Bölme 1366x657, 1536x730, 1280x800, 1440x900, 1024x768 ve 1920x960'ta iki sayfada da yapışıktır; son görev ekrandayken çizim tamamen görünür. Bernoulli 1280x600 ve 1024x600'de de yapışır; Hidrostatik orada yapışmaz (yukarıda).
- **Çizim alanı (ilk sürüm).** Tuvalin arka belleği 1280, 1024 ve 390 px'te, piksel oranı 1, 2 ve 3'te, iki sayfada CSS boyu çarpı en çok 2'dir (36 durumda 36). 1280 px'te Bernoulli 840x436, Hidrostatik 840x420 CSS pikseli.
- **Telefon (ilk sürüm).** 390x844 ve 360x740'ta, kayıtlı ilerlemeyle, değişiklikten önceki ve ilk sürümün derlemesinin ekran görüntüleri 28 karşılaştırmada 0 piksel farklıdır. İlk ziyarette fark yalnızca "Simülasyonda gör" satırıdır (yukarıda).
- **Testler.** Listelenen uçtan uca test sayısı 247'den 251'e çıktı (masaüstünde 213, telefonda 38). Yeni bir simülasyonu taşıyan ilk sayfa artık 10 test ekler (ADR-0004'teki 9 ve `lab-wide.spec.ts`); var olan simülasyonu kullanan yeni sayfa yine 8. Geç gelen adanın düzeltmesi birim testindedir (`tests/unit/hold-late.test.ts`), düğmelerin kapalı ve yerinde gelişi derleme testindedir (`tests/build/dist.test.ts`), quizde yenileme kayması bir uçtan uca testtedir (şablonda, `@mobil`).
