# Simülasyon notu: `boiling` (kaynama eğrisi)

Kaynama Eğrisi sayfasının simülasyonu (2026-12-23): ısıtılan yüzey ile üstündeki su ve log-log kaynama eğrisi.

**Neden yeni simülasyon.** Var olanların hiçbirinde faz değişimiyle ısı geçişi, tepesi ve dibi olan bir eğri ya da geçmişe bağlı bir durum yoktur. `thermal-resistance` ısı akısını sıcaklık farkıyla orantılı alır; buradaki konu tam olarak bunun bozulmasıdır.

**Karar.** Fizik `src/lib/physics/boiling.ts`, tanım `src/lib/sim/boiling.sim.ts`, görünüm `src/components/sims/boiling/`. Kontroller: neyin ayarlandığı (yüzeyin sıcaklığı ya da ısıtıcının gücü), sıcaklık fazlası ΔTe (1-250 °C, adım 1), ısıtıcının verdiği akı (10-1500 kW/m², adım 10).

**Tek kaydırıcı görünür.** Bir kipte öbür kaydırıcının etkisi yoktur. Kontroller bileşeni ortaktır ve koşullu gizleme bilmez; görünüm, etkisiz kaydırıcıyı kendi stiliyle gizler.

**Histerezis.** `film` gizli bir parametredir: güç kipinde yüzeyin film kolunda olup olmadığını `normalize`, önceki duruma bakarak belirler. Akı kritik değeri aşınca açılır, en düşük akının altına inince kapanır. Kip değişince ısıtıcı 100 kW/m² ile, film olmadan yeniden başlar: ikinci görev yalnızca tepe aşılarak tamamlanır. `film` kontrol olmadığı için hazır ayarlar onu açıkça verir.

**Bağıntılar.** Doğal taşınım (Nu = 0,15·Ra^(1/3)), çekirdekli kaynamada Rohsenow (C = 0,013), tepe ve dip için Zuber (0,149 ve 0,09), film kolunda Berenson (0,425) ve ışınımın dörtte üçü (yayma oranı 0,8). Geçiş bölümü tepe ile dibi birleştiren log-log doğrudur; kesikli çizilir. Modelde tepe ΔTe ≈ 21 °C ve 1261 kW/m²'de, dip 77 °C ve 19 kW/m²'dedir. Ders kitaplarının şematik eğrisi bu noktaları 30 ve 120 °C dolayında gösterir; sayfa modelin değerlerini yazar.

**Su ve buhar özellikleri.** `src/data/boiling-water.json`, IAPWS-IF97'den PyPI'daki `iapws` 1.5.5 paketiyle `scripts/generate-boiling-water.py` tarafından üretilir: 100 °C'de doymuş sıvı ve 1 atm'de 100-950 °C buhar. Film sıcaklığı 950 °C'yi aşınca (yüzey yaklaşık 1800 °C) tablonun son satırı kullanılır; orada sayılar kabadır, sayfa yalnızca "bin dereceden çok" ve yuvarlanmış değerler yazar.

**Aralıkların gerekçesi.** ΔTe 250 °C'de kesilir: kapının iki yüzeyi (150 ve 300 °C) içeride kalır, tepenin bulunduğu 16-27 °C de fareyle seçilebilir. Film kolunun sıcak ucuna yalnızca güç kipinde varılır.

**Çizim.** Sahne durağandır, sürekli animasyon yoktur. Kabarcıkların sayısı ve filmin kalınlığı ölçekli değildir. Güç kipinde iki yatay ok sıçramaları gösterir: tepeden sağa, dipten sola. Kilitliyken eğri, kabarcık, nokta ve değer çizilmez.

**Telefonda ana etki.** 390 px'te gösteri noktayı 40 pikselden çok sağa taşır; tepe ile dip arası 60 pikselden çoktur.

**Renklerin anlamı.** Turuncu (`--c-dynamic`) yüzeyin noktası ve akısı, mavi (`--c-static`) su, açık mavi buhar, kırmızı (`--bad`) sıçrama. Yüzey 1085 °C'yi (bakırın erimesi) aşınca geçerlilik uyarısı çıkar.

**Bilinen sınırlar.** Doyma sıcaklığından soğuk su, akan su, başka basınç ve yüzey pürüzü modelde yoktur; sayfada yalnızca anılır.
