# ADR-0008: Sayfa yalnızca kendi simülasyonunun tanımını indirir

Tarih: 2026-12-23. Durum: kabul edildi. ADR-0002'nin "tanımların da tembel yüklenmesi ayrı bir iştir" sözünü kapatır.

## Bağlam

Kayıt defteri (`src/lib/sim/registry.ts`) klasördeki bütün `<anahtar>.sim.ts` dosyalarını hevesle toplar. Paylaşılan durum deposu (`store.ts`) onu içe aktardığı için ortak parça her kavram sayfasında bütün simülasyonların tanımını ve fiziğini taşıyordu: 17 simülasyonda 91,5 KB (gzip 33,5 KB). Her yeni simülasyon, onu hiç göstermeyen sayfaları da ağırlaştırıyordu; sırada 48 başlık daha vardı. Görünümler (`views.ts`) zaten yalnızca kendi sayfasında iniyordu.

## Karar

- **Hevesli kayıt derlemenindir.** `registry.ts` şablonda, içerik doğrulamada ve testlerde kalır. Tarayıcıya giden kod onu içe aktarmaz, `await import()` ile de: istenen parça bütün tanımları birden getirirdi.
- **Tarayıcıda tanımı `src/lib/sim/page-sim.ts` indirir.** Anahtarı sayfanın kökünden (`data-sim`) okur, tanımı bir kez ister, sözü saklar. Dışa aktarım kuralı ve anahtar denetimi iki yolda aynı işlevdir (`sim-module.ts`, `simOf`).
- **Depo tanımı çağırandan alır:** `initSim(tanım, varsayılanlar, seçenekler)`. Hiçbir tanımı içe aktarmaz.
- **Ada tanım inmeden kurulmaz.** Tanımı eşzamanlı isteyen iki ada (laboratuvar, quiz) modülünden `then` dışa aktarır (`afterPageSim`). Astro adayı `import(adres)` sözü bitince kurar; söz modülün ad alanıyla biter ve ad alanında `then` varsa önce onu bekler. O ana dek şablonun durağan yedeği yerinde durur.
- **İstekler erken başlar.** Tanımı şablonun ayrı bir betiği ister (`[concept].astro`); o yalnızca yükleyiciyi içe aktarır. Sayfa betiği isteseydi geç kalırdı: modül betiği, durağan içe aktardıklarının hepsi inmeden çalışmaz, onunkiler de art arda iki istekte iner (depo, ardından biçimlendirici). Bant genişliği dar ağda bunun bedeli yoktur, adaların büyük parçaları o sırada daha inmektedir; gecikmesi yüksek ağda istek laboratuvarın parçasıyla aynı ana kalır, tahmin kapısı ve quiz bir gidiş dönüş geç kurulurdu (Ölçüm). Görünümün parçası, laboratuvarın parçası çalışır çalışmaz istenir, tanımı beklemez.
- **Tanım inemezse** ada kendi parçası inememiş gibi davranır (ADR-0005, "Adası inemeyen yuva bunu söyler"): Astro bir kez daha dener, yedek içerik kalır, iletisi değişir, yuva bırakılır. Sayfa betiği tanımı beklemez; kapılar, vurgu düğmeleri ve yuvalar çalışır, canlı metin derleme anındaki hâliyle kalır.

Yeni simülasyonun tarifi değişmez: `<anahtar>.sim.ts` klasöre konur, kayıt satırı yoktur.

## Neden `then`, neden üst düzey `await` değil

Adanın `<script module>` bloğuna `await` yazmak daha kısa olurdu. Denendi ve üç nedenle bırakıldı:

- **Önizleme paketi üretilemiyor.** `scripts/preview-bundle.mjs` bütün modülleri tek klasik betikte toplar; o biçim üst düzey `await` taşıyamaz, paketleyici hata verir.
- **Bütün sitenin parçaları değişiyor.** Paketleyici tek bir üst düzey `await` görünce parça birleştirmeyi istemci derlemesinin tamamında kapatır: her tanım iki parçaya bölündü, tekrar kuyruğunun ilgisiz veritabanı parçası da (70 yerine 89 parça).
- **WebKit.** Üst düzey `await` taşıyan bir modülü iki yer aynı anda içe aktarınca ikinci yer, modül bitmeden çalışabiliyor. Paketleyici bir gün ortak kodu ada parçasına koyarsa bu koşul kendiliğinden oluşurdu. WebKit burada denenemedi; `then` yalnızca sözlerin tanımına dayanır ve böyle bir koşulu yoktur.

## Reddedilen yollar

- **Adayı tanımsız kurup içini sonradan doldurmak.** Kapı biraz erken gelirdi, ama kontroller, canlı quiz maddesi ve kayıtlı tahminin açılış durumu tanıma bağlıdır: yuvanın içi üç adımda dolardı ve her birinin "tanım yok" hâli ayrıca sınanmalıydı.
- **HTML'e `<link rel="modulepreload">` yazmak.** Derlenmiş sayfaların kopyasında denendi (ağ başına 15 eşleşme, koşullar aşağıdaki gibi). Yalnızca tanım ve içe aktardıkları: kapı da çizim de ölçülebilir biçimde değişmez. Görünümün parçalarıyla birlikte: çizim 1,6 Mbit/s'te 322 ms, 300 ms gecikmeli ağda 264 ms erken gelir, ama ilk boyama 190 ve 59 ms gecikir, çünkü satırlar stil ve sayfayla aynı bant genişliğini paylaşır. Metin ilk boyamada okunur, çizim ise tahmin yapılana dek kilitlidir; öncelik metnindir. Üstelik şablon istemci parçasının adresini bilmez; derlenmiş HTML'i yeniden yazan bir adım gerekirdi.
- **Sayfa betiğinin zincirini kısaltmak.** Biçimlendirici, paketleyici ayarıyla (`codeSplitting`) deponun parçasına konunca sayfa betiği bir istek erken çalışır; sonuç ayrı betiğinkiyle aynıdır (ağ başına 12 eşleşme). Hangi modülün hangi parçada duracağı yapılandırmada elle yazılan bir liste olurdu; ayrı betik ise sayfa betiğinin zincirine hiç bağlı değildir.

## Ölçüm

**Boyut (17 simülasyon, 21 kavram sayfası).** Ortak `store` parçası 91,5 KB'tı (gzip 33,5 KB). Onun yerini alan üç parça (depo, yükleyici, gösterim) birlikte 7,2 KB'tır (gzip 3,3 KB). Bir kavram sayfasının indirdiği JavaScript ortalama 237,6 KB'tan 160,5 KB'a indi (gzip 93,5'ten 66,0 KB'a). Kazanç simülasyonla büyür: ana dalın 42 simülasyonuyla yapılan deneme birleştirmesinde bu ortalama 328,3 KB yerine 165,8 KB'tır (gzip 123,4 yerine 66,7 KB). Öbür simülasyonlardan kalan, yükleyicinin ve görünüm kaydının birer satırıdır.

**İlk ziyaret.** HTTP/2 ve gzip, servis çalışanı kapalı, 1280x800, Chromium; Bernoulli, PID ve Rankine sayfaları, sürümler dönüşümlü. Makine yüklüydü (dört çekirdekte yük ortalaması 15-30); ağ bu yüzden on kat yavaşlatıldı, süreler ona bölündü: gecikme ile aktarım süresinin oranı aynı kalır, işlemcinin payı onda bire iner. Süreler bu yüzden gerçek ziyaretten kısadır; iki sürümün farkı ağın farkıdır. En yavaş ağ ölçeksizdir. Hücreler: önce / sonra, ortanca; parantezde eş farkların ortancası ve yeni sürümün önde olduğu eşleşmeler.

| Ağ | Tahmin kapısı | Çizim |
| --- | --- | --- |
| 1,6 Mbit/s, 150 ms | 1604 / 1296 ms (−326; 64/66) | 1849 / 1555 ms (−306; 64/66) |
| 10 Mbit/s, 300 ms | 1373 / 1323 ms (−50; 55/66) | 1696 / 1626 ms (−84; 65/66) |
| 12 Mbit/s, 70 ms | 522 / 484 ms (−46; 37/51) | 637 / 541 ms (−79; 43/51) |
| 400 kbit/s, 2 s | 11,4 / 10,1 s (−1,4; 13/13) | 13,9 / 12,9 s (−1,1; 13/13) |

- Quiz kapıyla birlikte kurulur. İlk boyama hiçbir ağda ayrışmaz.
- 1,6 Mbit/s'te yalnızca bayt azalmadı: önceki ortak parça ancak indikten sonra bir parça daha istiyordu; o gidiş dönüş de kalktı.
- Tanımı sayfa betiği isteseydi 300 ms gecikmeli ağda kapı önceki sürümden 219 ms geç kurulurdu (21 eşleşmenin 21'i); 1,6 Mbit/s'te fark yoktur.

**Tekrar ziyaret (servis çalışanıyla).** Kapı önceki sürümden 59 ms geç kurulur (450 eşleşme, %95 güven aralığı 33-80 ms); quiz ve çizim ayrışmaz. Parçalar ön-önbellekten geldiği için azalan baytın kazancı yoktur, ada ise parçalarından sonra bir de tanımı bekler; bu yüklü makinede servis çalışanının tek bir yanıtı 50 ms sürüyordu. Ayrı betik bunu değiştirmez, tanımı sayfanın başında ön yüklemek de değiştirmedi (89 eşleşme).

**İşlemci ve çevrim dışı.** Ana iş parçacığının işlemci süresi (makinenin yükü onu şişirmez; sıcak önbellek, sayfa başına 14 eşleşme) ayrışmaz: 170 / 172, 158 / 159 ve 155 / 160 ms. Çevrim dışı 21 sayfanın 21'inde laboratuvar, çizim ve quiz ön-önbellekten kurulur. Ön-önbellek 118 dosyadan 140'a çıktı, boyu 3229 KiB'tan 3238 KiB'a.

## Bekçiler

- `tests/build/sim-chunks.test.ts`: derlenmiş parçaların içe aktarma grafiğini okur. Hiçbir sayfanın kendiliğinden indirdiği parçalarda tanım yoktur; bir tanım ve görünümü başka tanım getirmez; hiçbir parça birden çok tanım getirmez ve tanımları yalnızca yükleyicinin parçası ister (`await import('…/registry')` tembel görünür, hepsini indirir); tanımı isteyen betik, kendisi indikten sonra en çok bir ardışık istek bekler; laboratuvarın ve quizin parçası `then` dışa aktarır; hiçbir parçada üst düzey `await` yoktur.
- `tests/unit/page-sim.test.ts`: yükleyici yalnızca sayfanın kendi tanımını ister (kaç tanım istediği grafikte görünmez); tek istek, simülasyonsuz sayfa, düşen istek, `then` ile bekleme ve reddedilme.
- `tests/e2e/site-layout.spec.ts`: tanım, depo ve adalar bekletilirken istenir ve sayfa yerleşene dek başka tanım istenmez; tanım bekletilince ada kurulmaz ve yedek içerik yerinde kalır; tanım düşürülünce iletiler değişir, yuvalar bırakılır, sayfanın geri kalanı çalışır.

## Bedeller

- **Tekrar ziyarette tahmin kapısı bir yanıt kadar geç kurulur** (Ölçüm). Ada, parçalarından sonra tanımı bekler. Ağdan inen sayfada azalan bayt bunu fazlasıyla karşılar, ön-önbellekten gelen sayfada karşılayan bir şey yoktur. Sorunun metni baştan ekrandadır; geciken, seçenek düğmeleridir.
- **`then` alışılmadık bir dışa aktarımdır.** Yanlış yerde kalırsa modülü `import()` ile isteyen her kod beklemeye başlar. Yalnızca iki ada bileşenindedir ve gerekçesi `afterPageSim`in belgesindedir.
- **Bir görünüm başka simülasyonun `.sim.ts` dosyasını içe aktaramaz:** o tanım da sayfaya inerdi. Ortak olan fizik `src/lib/physics/` altındadır.
- **İnemeyen tanım sayfa yenilenene dek inemez.** Chromium düşen modülü hatırlar, Astro'nun yeniden denemesi ağa çıkmaz. Adanın durağan parçaları için önce de böyleydi.
- Sayfa başına en çok altı küçük istek daha çıkar: tanım, simülasyonların paylaştığı sabitler, ayrı betik, yükleyici ve yükleyici ayrılınca depodan kopan gösterim parçası.
