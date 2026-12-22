# Simülasyon notu: `coriolis` (dönen tabla)

Coriolis İvmesi sayfasının simülasyonu (2026-12-22): dönen tablanın oluğunda kayan blok ya da serbest disk.

**Neden yeni simülasyon.** Dönen eksen takımı ve onun üstünde yer değiştiren cisim var olan simülasyonların hiçbirinde yoktur.

**Karar.** Fizik `src/lib/physics/coriolis.ts`, tanım `src/lib/sim/coriolis.sim.ts`, görünüm `src/components/sims/coriolis/`. Birincil kontroller uzaklık r (0,10-0,90 m), merkez doğrusundaki hız v (−0,8 ile 0,8 m/s) ve açısal hız ω (0,50-2,25 rad/s); oluk ya da serbest disk seçimi ve kütle "Gelişmiş" altındadır.

**Zaman kontrol değildir.** Sahne kendiliğinden oynamaz: hareketi uzaklık kaydırıcısı ilerletir, geçen süre ve tablanın açısı r ile v'den bulunur. Gösteri bloğu dışa yürütür ve kapının sorduğu değişikliği gösterir. Bu yüzden duraklatma düğmesi yoktur ve her durumun tek bir karesi vardır.

**Gözlemci düğmesi yok.** Sabit gözlemcinin gördüğü iz ile tablanın üstünde kalan iz aynı çizimdedir: olukta biri sarmal, öbürü düzdür; serbest diskte tersi.

**Model varsayımları.** Hareket yatay düzlemdedir, açısal hız ve merkez doğrusundaki hız sabittir, sürtünme yoktur. Oluğun duvarı bloğu yalnızca yandan iter; serbest diske yatay kuvvet etkimez.

**Renklerin anlamı.** Coriolis oku iki eşit yarıdan oluşur: turuncu (`--c-dynamic`) bağıl hızın dönmesi, pembe (`--c-mark`) çevresel hızın değişmesi. Mavi (`--c-static`) merkezcil ivmedir. Sabit gözlemcinin izi `--c-elevation` rengiyle sürekli, tablanın üstündeki iz soluk ve kesikli çizilir.

**Bilinen sınırlar.** Açısal ivme ve merkez doğrusunda ivmelenen blok modelde yoktur; tabla hep saat yönünün tersine döner. Serbest diskin sabit eksenlerdeki ivmesi sıfırdır; tablanın dönen eksenlerinde görünen ivmesi yazılmaz.
