# ADR-0008: Sayfa yalnızca kendi simülasyonunun tanımını indirir

Tarih: 2026-12-23. Durum: kabul edildi. ADR-0002'nin "tanımların da tembel yüklenmesi ayrı bir iştir" sözünü kapatır.

## Bağlam

Kayıt defteri (`src/lib/sim/registry.ts`) klasördeki bütün `<anahtar>.sim.ts` dosyalarını hevesle toplar. Paylaşılan durum deposu (`store.ts`) onu içe aktardığı için ortak parça her kavram sayfasında bütün simülasyonların tanımını ve fiziğini taşıyordu: 17 simülasyonda 91,5 KB (gzip 33,5 KB). Her yeni simülasyon, onu hiç göstermeyen sayfaları da ağırlaştırıyordu; sırada 48 başlık daha vardı. Görünümler (`views.ts`) zaten yalnızca kendi sayfasında iniyordu.

## Karar

- **Hevesli kayıt derlemenindir.** `registry.ts` şablonda, içerik doğrulamada ve testlerde kalır. Tarayıcıya giden kod onu içe aktarmaz.
- **Tarayıcıda tanımı `src/lib/sim/page-sim.ts` indirir.** Anahtarı sayfanın kökünden (`data-sim`) okur, tanımı bir kez ister, sözü saklar. Dışa aktarım kuralı ve anahtar denetimi iki yolda aynı işlevdir (`sim-module.ts`, `simOf`).
- **Depo tanımı çağırandan alır:** `initSim(tanım, varsayılanlar, seçenekler)`. Hiçbir tanımı içe aktarmaz.
- **Ada tanım inmeden kurulmaz.** Tanımı eşzamanlı isteyen iki ada (laboratuvar, quiz) modülünden `then` dışa aktarır (`afterPageSim`). Astro adayı `import(adres)` sözü bitince kurar; söz modülün ad alanıyla biter ve ad alanında `then` varsa önce onu bekler. O ana dek şablonun durağan yedeği yerinde durur.
- **İstekler erken başlar.** Tanımı sayfa betiği ister: küçüktür, yavaş ağda adaların parçaları daha inerken çalışır. Görünümün parçası, laboratuvarın parçası çalışır çalışmaz istenir, tanımı beklemez.
- **Tanım inemezse** ada kendi parçası inememiş gibi davranır (ADR-0005, "Adası inemeyen yuva bunu söyler"): Astro bir kez daha dener, yedek içerik kalır, iletisi değişir, yuva bırakılır. Sayfa betiği tanımı beklemez; kapılar, vurgu düğmeleri ve yuvalar çalışır, canlı metin derleme anındaki hâliyle kalır.

Yeni simülasyonun tarifi değişmez: `<anahtar>.sim.ts` klasöre konur, kayıt satırı yoktur.

## Neden `then`, neden üst düzey `await` değil

Adanın `<script module>` bloğuna `await` yazmak daha kısa olurdu. Denendi ve üç nedenle bırakıldı:

- **Önizleme paketi üretilemiyor.** `scripts/preview-bundle.mjs` bütün modülleri tek klasik betikte toplar; o biçim üst düzey `await` taşıyamaz, paketleyici hata verir.
- **Bütün sitenin parçaları değişiyor.** Paketleyici tek bir üst düzey `await` görünce parça birleştirmeyi istemci derlemesinin tamamında kapatır: her tanım iki parçaya bölündü, tekrar kuyruğunun ilgisiz veritabanı parçası da (70 yerine 89 parça).
- **WebKit.** Üst düzey `await` taşıyan bir modülü iki yer aynı anda içe aktarınca ikinci yer, modül bitmeden çalışabiliyor. Paketleyici bir gün ortak kodu ada parçasına koyarsa bu koşul kendiliğinden oluşurdu. WebKit burada denenemedi; `then` yalnızca sözlerin tanımına dayanır ve böyle bir koşulu yoktur.

## Reddedilen yollar

- **Adayı tanımsız kurup içini sonradan doldurmak.** Kapı biraz erken gelirdi, ama kontroller, canlı quiz maddesi ve kayıtlı tahminin açılış durumu tanıma bağlıdır: yuvanın içi üç adımda dolardı ve her birinin "tanım yok" hâli ayrıca sınanmalıydı.
- **HTML'e `<link rel="modulepreload">` yazmak.** Derlenmiş sayfaların kopyasında denendi (aşağıdaki koşullar, sayfa başına 9 eşleşme). Yalnızca tanım: soğuk önbellekte kapı ve çizim yaklaşık 80-110 ms daha erken gelir, ilk boyama 56 ms gecikir. Tanım ve görünüm: ilk boyama 260 ms gecikir, çünkü satırlar stil ve sayfayla aynı bant genişliğini paylaşır. Sıcak önbellekte ikisi de bir şey kazandırmaz. Üstelik şablon istemci parçasının adresini bilmez; derlenmiş HTML'i yeniden yazan bir adım gerekirdi.

## Ölçüm

**Boyut (17 simülasyon, 21 kavram sayfası).** Ortak `store` parçası 91,5 KB'tan 7,1 KB'a indi (gzip 33,5'ten 3,0 KB'a). Bir kavram sayfasının indirdiği JavaScript ortalama 234,8 KB'tan 159,0 KB'a (gzip 93,5'ten 65,5 KB'a). Üç simülasyon daha eklenince Bernoulli sayfası 1,3 KB büyür (gzip 0,3 KB): öbür simülasyonlardan kalan yalnızca yükleyicinin ve görünüm kaydının birer satırıdır.

**Çizimin ekrana gelmesi.** İlk ziyaret, 1,6 Mbit/s ve 150 ms gecikme, HTTP/2 ve gzip, servis çalışanı kapalı, 1280x800, Chromium. İki sürüm dönüşümlü, üç ayrı koşuda durum başına 35'er ölçümün ortancası; makine yüklüydü (dört çekirdekte yük ortalaması 16-37).

| Sayfa | Soğuk önbellek: önce / sonra | Sıcak önbellek: önce / sonra |
| --- | --- | --- |
| Bernoulli Denklemi | 2196 / 1884 ms | 1077 / 1017 ms |
| PID Kontrol | 2172 / 1872 ms | 1251 / 1168 ms |
| Rankine Çevrimi | 2333 / 1941 ms | 1338 / 1221 ms |

- Soğuk önbellekte yeni sürüm 105 eşleşmenin 92'sinde öndedir, eş farkların ortancası 295 ms'dir. Yalnızca bayt azalmadı: önceki ortak parça ancak indikten sonra bir parça daha istiyordu, görünümün isteği de onun ardından çıkıyordu; o gidiş dönüş kalktı.
- Sıcak önbellekte 105 eşleşmenin 65'inde öndedir, eş farkların ortancası 84 ms'dir; koşudan koşuya çok oynar. Ana iş parçacığının işlemci süresi (makinenin yükü onu şişirmez) ayrışmaz: 207 / 201, 185 / 188 ve 186 / 177 ms.
- Tahmin kapısı soğuk önbellekte 214 ms erken kurulur (89 / 105). Sıcak önbellekte fark yoktur (53 / 105): modüller önbellekten daha çabuk gelir, ama ada bir de tanımı bekler. İlk boyama değişmez.
- Çevrim dışı: 21 sayfanın 21'inde laboratuvar, çizim ve quiz ön-önbellekten kurulur. Ön-önbellek 118 dosyadan 137'ye çıktı, boyu 3229 KiB'tan 3235 KiB'a.

## Bekçiler

- `tests/build/sim-chunks.test.ts`: derlenmiş parçaların içe aktarma grafiğini okur. Hiçbir sayfanın kendiliğinden indirdiği parçalarda tanım yoktur; bir tanım ve görünümü başka tanım getirmez; laboratuvarın ve quizin parçası `then` dışa aktarır; hiçbir parçada üst düzey `await` yoktur.
- `tests/unit/page-sim.test.ts`: tek istek, simülasyonsuz sayfa, düşen istek, `then` ile bekleme ve reddedilme.
- `tests/e2e/site-layout.spec.ts`: tanım bekletilince ada kurulmaz ve yedek içerik yerinde kalır; tanım düşürülünce iletiler değişir, yuvalar bırakılır, sayfanın geri kalanı çalışır.

## Bedeller

- **`then` alışılmadık bir dışa aktarımdır.** Yanlış yerde kalırsa modülü `import()` ile isteyen her kod beklemeye başlar. Yalnızca iki ada bileşenindedir ve gerekçesi `afterPageSim`in belgesindedir.
- **Bir görünüm başka simülasyonun `.sim.ts` dosyasını içe aktaramaz:** o tanım da sayfaya inerdi. Ortak olan fizik `src/lib/physics/` altındadır.
- **İnemeyen tanım sayfa yenilenene dek inemez.** Chromium düşen modülü hatırlar, Astro'nun yeniden denemesi ağa çıkmaz. Adanın durağan parçaları için önce de böyleydi.
- Sayfa başına en çok üç küçük istek daha çıkar (tanım ve simülasyonların paylaştığı sabitler); hepsi aynı anda istenir.
