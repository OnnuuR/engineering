# Simülasyon notu: `phasechange` (P-v ve T-v diyagramları)

P-v ve T-v Diyagramları sayfasının simülasyonu (2026-12-23): sabit basınçta ısıtılan 1 kg su, T-v ya da P-v diyagramı, tam altında v eksenini paylaşan yatay silindir, en altta kütle ve hacim şeritleri.

**Neden yeni simülasyon.** `rankine` T-s diyagramı çizer ve tablosunda doymuş buharın özgül hacmi yoktur; `boiling` ısı akısını anlatır, orada su hep 100 °C'dedir. Buradaki konu, aynı durumun hacimdeki ve kütledeki payıdır; hiçbirinde piston ya da v ekseni yoktur.

**Karar.** Fizik `src/lib/physics/phasechange.ts`, tanım `src/lib/sim/phasechange.sim.ts`, görünüm `src/components/sims/phasechange/`. Kontroller: verilen ısı q (0-2800 kJ/kg, adım 20; 20 °C sıvıdan başlar), basınç P (100-1000 kPa, adım 100), diyagram (T-v ya da P-v). Diyagram yalnızca çizimi değiştirir; hazır ayarlar ona dokunmaz.

**Durum entalpiden okunur.** Sabit basınçta verilen ısı entalpi artışıdır: h = h(P, 20 °C) + q. h, h_f ile h_g arasındaysa x = (h − h_f)/(h_g − h_f) ve v = v_f + x·(v_g − v_f). Kubbenin dışında x tanımsızdır: büyüklük NaN'dır, tabloda "—" yazar, koşullar sağlanmaz. "En az 0,90" görevi bu yüzden kızgın buharda tamamlanmaz.

**Tablo.** `src/data/water-isobars.json`, IAPWS-IF97'den PyPI'daki `iapws` 1.5.5 paketiyle `scripts/generate-water-isobars.py` tarafından üretilir: kritik noktaya uzanan doyma çizgisi ve basınç kaydırıcısının her adımı için bir eşbasınç eğrisi. Düğümler arasında entalpiye göre doğrusal ara değer bulunur; ızgarada paketin doğrudan hesabından en büyük sapma 0,07 °C'dir. Basınçlar arasında ara değer yoktur: tabloda olmayan basınç hata verir. Birim testi doyma değerlerini yayımlanmış tablolarla ve Clapeyron bağıntısıyla da denetler.

**Aralıkların gerekçesi.** 100 kPa'da q 2800 kJ/kg iken v 2,19 m³/kg'dır; v ekseni 2,2'de biter ve hiçbir durumda değişmez. Izgaranın en yüksek sıcaklığı 224 °C'dir, T ekseni 240 °C'de biter.

**Çizim.** Sahne durağandır. Durum noktası, düşey kılavuz ve pistonun yüzü aynı düşey çizgidedir; soldaki termometrenin tepesi noktanın yüksekliğindedir (P-v'de termometrenin yerini basınç sütunu alır). Şeritler tuvalin bütün genişliğini kaplar: v ekseniyle hizalı değildirler, payı gösterirler. Doymuş sıvı gerçek ölçekte sol kenara telefonda 0,2, geniş ekranda yarım pikselden yakındır; su filmi ve şeritteki su payı görünsün diye en az 1,5 piksel çizilir ve sayfanın varsayımlarında yazar. Kilitliyken kubbe, yol, silindirin içi, şeritlerin bölünmesi ve değerler çizilmez.

**Hacim payının yazımı.** 100 kPa'da kuruluk derecesi 0,55'i geçince pay %100,0'a yuvarlanır. Silindirde su varken "%100,0" yazılmaz, "> %99,9" yazılır.

**Telefonda ana etki.** 390 px'te (çizim 330 px) gösteri sonunda buhar, 318 piksellik kütle şeridinin 32, aynı boydaki hacim şeridinin 316 pikselini kaplar. Piston gösteride yaklaşık 18 piksel ilerler.

**Renklerin anlamı.** Turuncu (`--c-dynamic`) ısınan suyun yolu, noktası ve göstergesi; koyu mavi (`--c-static-deep`) sıvı su; açık mavi (`--c-static-pale`) buhar; gri (`--c-loss`) doyma kubbesi.

**Bilinen sınırlar.** Yalnızca su ve denge durumları. Kritik nokta (22,06 MPa, 374 °C) bu ölçeğin dışındadır; sayfa onu sayıyla anlatır. Çok dar tuvalde "karışım", "kızgın buhar", "← sıvı" ve T-v'de "v_f" adları yer bulamazsa yazılmaz; "v_g" her durumda yazılır.
