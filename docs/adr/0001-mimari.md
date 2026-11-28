# ADR-0001: Mimari ve plandan bilinçli sapmalar

Tarih: 2026-11-28. Durum: kabul edildi.

## Bağlam

Hedef, tek kişinin sürdürebileceği, içerik ağırlıklı ve animasyonlu bir mühendislik öğrenme sitesi ile ona bağlı bir Android uygulaması. Dört bağımsız mimari önerisi (web-öncelikli, Flutter, video-öncelikli, kendi simülasyon motoru) üç farklı bakış açısından puanlandı; üçü de web-öncelikli tek kod tabanını seçti. Karşılaştırma ve gerekçeler [docs/PLAN.md](../PLAN.md) içinde.

## Karar

| Konu | Karar |
| --- | --- |
| Çatı | Astro 7 (statik çıktı, içerik koleksiyonları) + Svelte 5 adaları |
| Fizik | Saf TypeScript, DOM'dan bağımsız, birim testli |
| Çizim | Canvas 2D (parçacık ve sütunlar) + DOM (okumalar, kontroller) |
| Adalar arası durum | nanostores: çerçeveden bağımsız, düz betikler de abone olabilir |
| Matematik | KaTeX, derleme anında |
| Android | Aşama A: PWA + Trusted Web Activity. Aşama B: Capacitor |
| Tekrar | ts-fsrs 6, FSRS-7 sürümü sabitlenmiş, sadece-ekle günlük |
| Kalıcılık | Cihazda: küçük arayüz durumu localStorage, tekrar günlüğü IndexedDB (Dexie) |

## Plandan sapmalar

Plan bir öneriydi; uygulama sırasında şu noktalarda bilinçli olarak ayrıldık.

**Servis çalışanı `@vite-pwa/astro` ile değil, doğrudan `workbox-build` ile üretiliyor.** Eklentinin 2.x sürümü 31 Ekim 2026'da çıktı ve ilk yayımı 3 Ekim 2026 olan, 0.0.10 sürümlü `@unplugin-pwa` çekirdeğine dayanıyor; bir ayda beş yama aldı. Servis çalışanı hataları kullanıcıyı bayat içeriğe kilitleyebildiği için en pahalı hata sınıfıdır. `workbox-build` 7 olgun ve `integrations/service-worker.ts` 60 satırdır. Eklenti olgunlaşınca geri dönmek kolaydır.

**TypeScript 6, 7 değil.** TypeScript 7 yayımlandı ama `@astrojs/svelte` 9.1 eş bağımlılığı `^5.3.3 || ^6.0.0` ile sınırlı.

**Node 24.** ts-fsrs 6 ve Capacitor 9 (sürüm adayı) Node 24 istiyor. Astro 7 için 22.23 yeterdi.

**GSAP henüz yok.** Tahmin kapısından sonraki gösteri, bir parametrenin hedefe yumuşakça kaydırılmasıdır ve 15 satırla çözülür. GSAP, ilk çok adımlı (sıralı) anlatım sahnesi ve kısa video dışa aktarımı ile birlikte gelecek.

**Tailwind yok.** Site az sayıda düzenden oluşuyor; tasarım belirteçleri `src/styles/global.css` içinde, bileşen stilleri kapsamlı (scoped). Bir bağımlılık ve bir yükseltme yükü eksik.

**Yükseklik (dz) arayüzde yok.** Model destekliyor ve testli; ama yatay boruda sıfır olduğu için ilk sayfada üçüncü terimi göstermek dikkati dağıtırdı. Torricelli ve sifon kavramlarında açılacak.

**Tüm sayfalar ön-önbellekte.** Plan kabuk + ders bazlı indirme öneriyor. On sayfada tümünü ön-önbelleğe almak daha basit ve tutarlı. Yaklaşık 300 sayfada plana dönülmeli.

**Ertelenenler:** Pagefind araması, site haritası, paylaşım görselleri, `/c/<short_id>` kısa bağlantıları, İngilizce, kısa video dışa aktarımı, Katman C sayfa şablonu. Şema bunların alanlarını (`short_id`, `canonical_id`, yerel ayar dizini) şimdiden taşıyor.

## Uygulamada öğrenilenler

**Arayüz sıkıştırması ile fizik hesabı ayrı yollar olmalı.** İlk sürümde tek bir `normalize` hem kullanıcı girdisini kaydırıcı aralığına sıkıştırıyor hem de içerikteki değerleri çözüyordu. "Sıra sende" örneği 10 m/s veriyordu, kaydırıcı 6 m/s'de bitiyordu; model sessizce 6 ile hesaplayıp yanlış "doğru cevap" üretti. Uçtan uca test yakaladı. Şimdi `normalize` yalnızca etkileşim, `solve` yalnızca hesap içindir; içerik doğrulayıcı da arayüze yüklenen her değerin aralıkta olduğunu denetler.

**Hazır ayarda açıkça verilen değer ezilmemeli.** Akışkan değişince giriş basıncı yeni akışkanın varsayılanına dönüyor (su 50 kPa, hava 200 Pa: ölçekler farklı). Karbüratör ayarı ise basıncı açıkça 0 veriyordu ve eziliyordu. `normalize` artık değişikliği (`patch`) ve önceki durumu ayrı alıyor.

**Çizim, çürüttüğü yanılgıyı üretmemeli.** Parçacıklar "hacim koordinatında" sabit hızla ilerliyor; böylece süreklilik denklemi yapı gereği tam sağlanıyor ve dar kesitte parçacıklar sıkışmış görünmüyor. Sayfanın ana mesajı zaten "sebep sıkışma değildir".

**Grafik ölçeği kademeli.** Boğazdaki dinamik basınç, girişteki toplam basıncın yüzlerce katına çıkabiliyor. Sabit ölçek taşıyor, sürekli otomatik ölçek ise değişmeyen sütunları oynatıyor. Ölçek 1, 1/2, 1/4… kademeleriyle ve histerezisle uzaklaşıyor; her kademede oranlar doğru.

**Ekrana girince canlanan adalarda form tuzağı.** Canlanmadan önce Enter'a basılırsa form yerel olarak gönderilip sayfa yenileniyordu. Girdiler ada hazır olana dek kapalı.

## Sonuçlar

- Kavram başına istemciye giden kod küçük: sayfa HTML'i ve KaTeX CSS'i statik, simülasyon görünümü ayrı ve tembel yüklenen bir parça.
- Yeni simülasyon eklemek üç dosya ve iki kayıt satırıdır.
- Astro yılda bir iki ana sürüm çıkarıyor. Fizik, içerik ve durum katmanı ondan bağımsız olduğu için yükseltme maliyeti rotalar ve yapılandırmayla sınırlı.
