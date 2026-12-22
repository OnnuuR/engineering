# ADR-0004: Test bütçesi, üç test katmanı ve cihaz kuralı

Tarih: 2026-12-18. Durum: kabul edildi.

## Bağlam

İki kavram sayfasıyla uçtan uca koşu 806 testti (`playwright test --list`; ADR-0003, "Sonuçlar"). CI'da üç parçada toplam 657 s test süresi tutuyordu; tek makinede, bölünmeden, iki işçiyle koşu 814 s sürdü ve testlerin toplam süresi 1606 s'ydi. Plan 170 sayfa öngörüyor. Testlerin çoğu her kavram sayfası için ve iki projede (masaüstü ve telefon) yeniden koşuyordu; yeni bir sayfa yaklaşık 90 test ekliyordu. Bu hızla üçüncü sayfadan sonra parça sayısı, onuncu sayfadan sonra işin sınırı (10 dakika) yetmezdi.

Testlerin çoğu tarayıcı gerektirmeyen bir şeyi tarayıcıda sınıyordu: derlenmiş HTML'deki bir metni, bir özniteliği, içerikteki bir sayının modelle uyuşmasını. Bir kısmı telefonda ikinci kez koşup başka hiçbir şeyi sınamıyordu: klavye, ARIA, depo, saat ya da görünüm alanını kendisi ayarlayan yerleşim testleri. Bir kısmı da şablonun aynı dalını her sayfada yeniden yürüyordu. Bu kayıt, testleri katmanlara ayıran, telefonda koşmayı istisnaya çeviren, şablon testlerini iki sabit sayfaya bağlayan ve listelenen test sayısına bir bütçe koyan kararı toplar. README'de "Testler" başlığı yazarın bilmesi gerekeni anlatır.

## Karar

| Konu | Karar |
| --- | --- |
| Katmanlar | Saf mantık ve sahte tuvale kaydedilen çizim birim testindedir (`tests/unit`, `pnpm test`). Derlenmiş HTML'den ya da içerik koleksiyonundan okunabilen her şey derleme testindedir (`tests/build`, `pnpm test:dist`). Tarayıcı gerektiren her şey (yerleşim ve gerçek yazı tipi, renk, odak, etkileşim, servis çalışanı, axe) uçtan uca testtedir (`tests/e2e`, `pnpm test:e2e`) |
| Cihaz kuralı | Etiketsiz test yalnızca `masaustu` projesinde koşar. Sonucu telefona bağlı olan test `@mobil` ile iki projede, yalnızca telefonda anlamlı olan test `@yalniz-mobil` ile yalnızca `mobil` projesinde koşar (`tests/e2e/support/test.ts`) |
| Fikstürler | Şablonu süren testler `FIXTURES` (Hidrostatik ve Bernoulli, dondurulmuş) ya da `TEMPLATE_FIXTURE` (Bernoulli) üzerinde döner; yalnızca girdisi sayfanın kendi içeriği olan testler `CONCEPTS` üzerinde, görünüm sözleşmesi testleri `SIMS` üzerinde döner (`tests/e2e/support/concepts.ts`) |
| Bütçe | Listelenen uçtan uca test sayısının üst sınırı 270'tir ve yalnızca `scripts/test-budget.mjs` içinde (`BUDGET`) yazılır. CI'ın denetim işinde derlemeden sonra koşan `pnpm test:budget` adımı listeyi proje ve dosya başına yazar, bütçeyi aşan ya da üç test klasöründen birinde `test.skip(`, `test.fixme(`, `.only(` ya da başka bir atlama biçimi (`it.skip(`, `testInfo.skip(`, …; liste betikte) taşıyan değişikliği kırar. Sonradan: düz sınırın yerini sayfa başına formül aldı, `TABAN + SIM_BASINA × simülasyon + SAYFA_BASINA × sayfa`; sayılar `dist/`ten okunur ([ADR-0006](0006-sayfa-basina-test-butcesi.md)) |
| Atlama yok | Hiçbir test atlanmaz, kapatılmaz ya da karantinaya alınmaz. Telefonda anlamsız olan test atlanmaz, `@yalniz-mobil` ya da etiketsiz olur |
| CI | Uçtan uca testler üç parçada koşar (başta iki; aşağıda, "Parça sayısı"). Kural `.github/workflows/ci.yml` içinde, matrisin yanında yazılıdır: bir parçanın test adımı yaklaşık 240 s'yi geçince parça eklenir. Derleme testleri denetim işinde, derlemeden hemen sonra koşar; işin sınırı 10 dakika kalır |

## Kararların gerekçeleri

**Katman kuralı: ucuz olan katman kazanır.** Bir denetim tarayıcı olmadan yapılabiliyorsa tarayıcıda yapılmaz. Derleme testleri bütün kavram sayfalarını bir saniyenin altında okur (53 test, yaklaşık 0,8 s); aynı denetimler uçtan uca testte sayfa başına birkaç saniye ve iki proje sürüyordu, üstelik çoğu yalnızca bir iki sayfada koşuyordu. Bölüm ve içindekiler sırası, değer ile birimin bağı, canlı değer işaretleri, vurgu düğmeleri, okuma süreleri, kart dosyası önekleri, düğme adları, robots ve `noindex`, metindeki sayıların modelle uyuşması artık her sayfada derleme testindedir. Derleme testleri `dist/` yoksa ya da kaynaktan eskiyse hiçbir test koşmadan düşer: boş geçemezler (`tests/build/support/require-dist.ts`). Yalnızca istemcideki betiğin ürettiği metin (boş tekrar kuyruğunun cümlesi, laboratuvar kontrollerinin bağlantıları) `dist/` içinde yoktur; uçtan uca testte kalır.

**Cihaz kuralı tersine döndü.** Önceden her test iki projede koşar, cihazdan bağımsız olanlar `@cihazdan-bagimsiz` etiketiyle telefondan çıkarılırdı. 170 sayfaya giderken yeni bir testin güvenli varsayılanı "tek proje" olmalıdır: etiketi unutulan test biraz kapsam yitirir, koşu süresini ikiye katlamaz. Telefon, sonucu telefona bağlı olan testlere ayrılır: piksel oranı (tuvalin arka belleği), dokunma, telefonun varsayılan görünüm alanı, telefondaki site başlığı, mobil kullanıcı aracısı. Görünüm alanını kendisi 360 px'e ayarlayan bir yerleşim testi telefonda ikinci kez koştuğunda yeni bir şey sınamaz; dar ekranda telefon düzenini sınayan ya da dokunma olayı üreten test bu yüzden `@yalniz-mobil` olur. Her adanın telefon profilinde (Pixel 7, sayfa hatası testi düşürür) yüklendiğini `concept-smoke.spec.ts` iki fikstür sayfasında sınar.

**FIXTURES: şablonun her dalı iki sayfada yürür.** Şablonun dalları sayfadan sayfaya değişmez; her sayfada yeniden yürümek aynı kodu yeniden sınar. Hidrostatik, kapı figürü ve cümle uzunluğunda kapı seçenekleri taşıyan tek sayfadır; Bernoulli, geçerlilik işaretleri ve Derinleş içindeki formüller taşıyan tek sayfadır. İkisi birlikte şablonun bütün dallarını kapsar ve liste dondurulmuştur. Yeni bir sayfa `FIXTURES`e girmez; şablona yalnızca o sayfanın aldığı bir dal eklenirse sayfa oraya fikstür olarak yazılır. Bir dalı tek sayfada olan testler (geçerlilik, Derinleş formülleri, "Sıra sende", formül vurgusu) `TEMPLATE_FIXTURE` üzerinde koşar.

**CONCEPTS: girdisi sayfanın içeriği olan testler.** Yalnızca sonucu sayfanın kendi metnine, laboratuvarına ya da quizine bağlı olan testler her sayfada koşar: %200 yazıda 320 ve 360 px'te yana taşma (360 px, 320 px'in istisna saydığı sözcükleri yakalar), tezgâhta klavye odağı (1024x768 ve 1280x800), ayrılan yüksekliğin bütün kademelerde süpürülmesi, telefon genişliğinde geniş metin aralığıyla simülasyon açıkken taşma, kavram başına axe yürüyüşü (masaüstünde her sayfa, telefonda yalnızca `FIXTURES`) ve fikstürün derlenmiş sayfayı tarif ettiği denetimi.

**Birleştirilen testler adım adım yürür.** Aynı kurulumu yineleyen testler tek teste toplandı: ayrılan yükseklik süpürmesi kavram başına tek test (her genişlik `expect.soft`, ileti genişlikle başlar), kabuk sayfalarının taşma testleri sayfa türü başına tek test, axe taraması sayfa başına bir yürüyüş (her durumun ihlalleri durumun adıyla toplanır, sonda denetlenir; simülasyon durumları arasında sayfa yenilenir). Birleştirmede iddialar olduğu gibi taşındı, hiçbiri gevşetilmedi.

**Bütçe sayıyı görünür kılar.** Sınır bir hedef değil, büyümenin incelemede görünmesi içindir. Yeni bir sayfa kendiliğinden 8 test ekler; sınırı aşan PR ya bir denetimi var olan teste ya da daha ucuz bir katmana taşır ya da `BUDGET`ı gerekçesiyle yükseltir. Sayı tek yerde yazılır ki README, ADR ve betik ayrışmasın; belgelerdeki sayılar örnektir. Bekçi tarayıcı istemez, yalnızca Playwright'ın listesini okur; bir saniyeden kısa sürer. Derleme ister: `a11y-axe.spec.ts` taranacak sayfaları liste sırasında `dist/` altından okur, `dist/` yokken liste kurulamaz ve bekçi hata verir. Bu yüzden CI'da derlemeden sonra koşar. Sonradan: tek sayı yerine üç sabit yazılır (`TABAN`, `SIM_BASINA`, `SAYFA_BASINA`); bekçi sayfa ve simülasyon sayısını da `dist/`ten okur (ADR-0006).

**Parça sayısı.** Karar iki parçaydı. Her parça kurulum, bağımlılıklar, derleme ve tarayıcı kurulumu için yaklaşık bir dakikalık sabit bedel öder. Kesintilerden sonra üç parçada her parçanın test adımı bu sabit bedelden pek uzun olmazdı. Üçten ikiye inmek duvar saatine birkaç on saniye ekler ve bir parçanın sabit bedelini kazandırır. Parçalar testleri sayıca dağıtır; uzun birleşik testler (süpürme, axe yürüyüşü) dengeyi bozabilir, bu yüzden kural parça süresine bakar, test sayısına değil. Sonradan: 12 sayfada bir parça 7 dk 31 s sürdü ve 10 dakikalık sınıra yaklaştı; parça sayısı üçe çıktı.

## Reddedilen ve ertelenen seçenekler

- **Her testi cihazdan bağımsız diye etiketlemek.** Üç yüz teste etiket yazmak, unutulan etiketi iki projede koşan test yapardı; varsayılan yanlış yöne düşerdi.
- **`CONCEPTS`i içerik koleksiyonundan üretmek.** Fikstürün testlerin bilmesi gereken yanları (kapının cevabı, kaydırıcı adları, quizin çözümü) içerikten çıkarılabilir, ama iki sayfayla ortak biçim belli değildir. Üçüncü sayfa yazılana dek ertelendi.
- **Kalan tuval testlerini birim testine çevirmek.** Hayır: tuvaldeki yazıların çakışmadığını ve sığdığını gerçek yazı tipinin ölçüleriyle sınarlar; sahte tuval bunu ölçemez.
- **CI'da Playwright tarayıcısını önbelleğe almak.** Hayır: kazanç parça başına 5 ile 10 s'dir ve `--with-deps` yine apt ister.
- **PR'da yalnızca değişen sayfanın testlerini seçmek.** Şimdilik hayır; bir sonraki kaldıraçtır. Sayfa başına testler doğrusal büyür (sayfa başına 8 test, yaklaşık bir dakikalık test süresi); 60 sayfa civarında iki parça ve 10 dakikalık sınır bu büyümeyi taşımaz. O noktaya varmadan önce sayfa başına testler, PR'da yalnızca farkın dokunduğu sayfalar için, ana dalda hepsi için koşacak biçimde seçilmelidir. Sonradan: son CI ölçümüyle ve parça başına 240 s kuralıyla eşik 19. sayfadır; 60 sayfa iş sınırının ölçütüydü (ADR-0006, "Analiz").
- **Derlemeyi parçalar arasında paylaşmak.** Derleme saniyeler sürer; çıktıyı yükleyip indirmek aynı süreyi alır ve parçaları denetim işinin ardına bağlardı.

## Kabul edilen kayıplar

Aşağıdakiler bilerek bırakılan kapsamdır; liste kapalıdır. Başka bir denetim kaldırılacaksa ya birebir bir teste taşınır ya da bir birim veya derleme testiyle değiştirilir.

1. **Telefonda ikinci koşular.** Mantık, klavye, ARIA, depo, saat ve görünüm alanını kendisi ayarlayan yaklaşık 330 testin telefondaki tekrarları. Bu testlerin sonucu cihaza bağlı değildir.
2. **%130 ve %150 yazıda taşma.** %200 yazıda 320 px testi bunları kapsar: site tek bir kırılma noktasıyla (48rem) düzen değiştirir. Yapışkan çubukların %130 yazıdaki denetimi de bu kayba girer.
3. **Şablon özellikleri yalnızca fikstürlerde.** Şablonun dalları her sayfada değil `FIXTURES` üzerinde, bir dalı yalnızca bir sayfada olanlar `TEMPLATE_FIXTURE` (Bernoulli) üzerinde yürür: yapışkan çubuklar, zorlanmış renkler, site düzeni, KaTeX'in hesaplanan stili, kapıların davranışı, "Simülasyonda göster" düğmeleri, vurgu düğmesi renkleri (`FIXTURES`), axe taramasında "Sıra sende", formül vurgusu, quizin ara durumu ve kart ekleme; "Sıra sende" alanlarının cevap akışı da yalnızca Bernoulli'de yürür (`concept.spec.ts`). Hidrostatik'te bu durumlar artık axe ile taranmaz.
4. **Sayfadaki elle seçilmiş sabit sayılar.** Uçtan uca test sayfada belli birkaç sayıyı arıyordu; derleme testi artık her sayfada metindeki sayıların modelin o durumda verdiği sayılarla uyuştuğunu denetler.
5. **Tuval gerçeklerinin tarayıcı ikizleri.** Birim testinde kaydeden tuvalle zaten sınanan çizim gerçeklerinin tarayıcıdaki kopyaları.
6. **Hidrostatik etiket çakışmaları 360, 412 ve 600 px'te gerçek harf aralığıyla.** Etiketlerin yerleri sabittir; çakışma 320 px'te ve birim testinde sınanır.
7. **Kabuk sayfalarında 360 px taşması ve fikstürün dışındaki konu ve ders sayfaları.** Kabuk sayfaları sayfa türü başına, 320 px'te %200 yazı ve geniş metin aralığı birlikte uygulanarak sınanır; yalnızca geniş metin ya da yalnızca %200 yazı koşuları bu birleşik koşunun kapsadığı varsayılır (tek kırılma noktası).
8. **Birleşik yürüyüşlerde hatanın yalıtılması.** Bir yürüyüşün ilk kırılan adımı sonrakileri gölgeleyebilir; her durumun iletisi durumun adını taşır, süpürme ve axe yürüyüşü ihlalleri sonda toplar.
9. **Telefon düzeni testlerinin masaüstünde piksel oranı 1 ile koşusu.** Dar ekranda telefon düzenini sınayan testler yalnızca telefon profilinde koşar.

Bu kesintilerde eksen daraltmaları da yapıldı. Liste dışı bir kayıp değildirler; her biri yukarıdaki bir kaybın örneğidir ya da onun gerekçesine dayanır, adıyla:

- Hidrostatik etiketlerinin 1280 px'te daha geniş bir yazı tipiyle çakışmaması: kayıp 6 (etiket yerleri sabittir; çakışma 320 px'te ve birim testinde sınanır).
- Venturi tuvalindeki etiket çakışmaları 360 px'te sıradan metinle: yalnızca 320 px'te sınanır (çıkış etiketi ayrıca 360 px'te, yalnızca geniş metinle). Kayıp 2'nin gerekçesi: tek kırılma noktasında 320 px aynı düzenin en dar hâlidir.
- Hidrostatik okuma tabloları 360 px'te: yalnızca 320 px'te sınanır. Kayıp 2'nin gerekçesi.
- Kapı düzeni ve Hidrostatik'in formül sığması 360 px'te: yalnızca 320 ve 1280 px'te sınanır. Kayıp 2'nin gerekçesi.
- Tezgâhın telefonda tek ekrana sığdığını söyleyen testlerin sıradan metin koşuları: iki yazı aralığı yerine birinde koşar (Hidrostatik laboratuvarında geniş metin aralığıyla). Kayıp 7'nin gerekçesi: geniş aralıklı koşu sıradan koşuyu kapsar.
- Şablon durumlarının yalnızca `TEMPLATE_FIXTURE` üzerinde yürümesi: kayıp 3 (bir dalı yalnızca bir sayfada olan özellikler).

Bu daraltmaların hepsi kesintinin planında baştan yazılıydı; sessiz bir kayıp yoktur.

Derleme testinin bilerek bakmadığı yerler testin kendisinde yazılıdır: kapı figürünün SVG yazıları, sözcükle yazılmış kesirler ve birimsiz çarpımlar (`tests/build/content.test.ts`). MDX gövdesi `tieUnits`ten geçmez; gövdedeki sıradan boşluklu değer-birim çiftini derleme testi içerik dosyasından tarar. Hidrostatik'in "Ne oluyor?" bölümündeki atmosfer cümlesi ("1 atm = 101,325 kPa, yaklaşık 10,3 m su") bağsızdır; bu bir içerik bulgusudur ve testte açık istisna olarak durur, yeni bir satır eklenemez. Sonradan: cümledeki değer-birim çiftleri ve eşittir işareti bağlandı, istisna testten kalktı; gövdede bağsız çift yoktur.

## Sonuçlar

- Listelenen uçtan uca test sayısı 806'dan 247'ye indi: masaüstünde 210, telefonda 37 (`pnpm test:budget`). Bütçeye 23 test pay kaldı. Derleme testleri 54, birim testleri 440 testtir.
- Yeni bir kavram sayfası, var olan bir simülasyonu kullanıyorsa, kendiliğinden 8 test ekler, hepsi masaüstünde: ayrılan yükseklik süpürmesi, %200 yazıda 320 ve 360 px taşması, tezgâhta klavye odağı iki ekran boyunda, simülasyon açıkken geniş metin aralığı, axe yürüyüşü ve fikstür denetimi. Bu, listeye üçüncü bir fikstür yazılarak sayıldı. Tek makinede iki işçiyle bu sekiz test bir sayfa için 54 ile 60 s arası test süresi tutar. Derleme testlerine yeni test eklenmez; bütün kuralları yeni sayfada da koşar. Sayfanın yalnızca kendine özgü metin iddiaları elle yazılır, tercihen `tests/build` içinde.
- Yeni bir simülasyonu taşıyan ilk sayfa kendiliğinden 9 test ekler: yukarıdaki 8 ve görünüm sözleşmesi (`concepts-cross.spec.ts`, `SIMS` üzerinde). Görünümün kendi spec dosyaları (laboratuvar sözleşmesi, çizim, etiket çakışması) elle yazılır ve bütçeye girer. Bugünkü iki simülasyonda bu dosyalar Hidrostatik için 23 (`hidrostatik-lab` 15, `hidrostatik-canvas` 5, `hidrostatik-labels` 3), Venturi için 35 testtir (`islands-venturi-controls` 14, `canvas-labels` 14, `islands-venturi-canvas` 7); ikisi de bütçeden önce yazıldı. Hedef simülasyon başına yaklaşık 19 testtir, yani görünümün kendi dosyalarına 10 civarı kalır. Yeni simülasyon bugünkü paya sığmazsa `BUDGET` aynı PR'da gerekçesiyle yükseltilir. Sonradan: ölçülen pay `SIM_BASINA`dır, yeni simülasyon başına 5 test (`SIMS` üzerinde 2, görünümün kendi dosyalarına 3; Süreklilik böyle ekledi); yaklaşık 19'luk hedefin yerini aldı (ADR-0006).
- Uçtan uca testler bu kararla iki parçada koştu (bugün üç). Bu işin sonunda tek makinede, CI ayarlarıyla (`CI=1`, iki işçi, bir yeniden deneme) ve başka işlerle paylaşılan dört çekirdekte iki parça sırayla 197 s ve 172 s sürdü; testlerin toplam süresi 713 s'ydi. CI makinesi bu makineden hızlıdır (aynı koşu başta CI'da 657 s, burada 1606 s toplam test süresi tutmuştu); CI'daki parça süresi ilk koşularda yeniden ölçülmeli ve 240 s kuralı oradaki sayıyla uygulanmalıdır.
- Testlerin nasıl yazılacağı README'de, "Testler" başlığındadır.
