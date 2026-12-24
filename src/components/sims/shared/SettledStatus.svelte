<script lang="ts">
  import { symbolText } from '@/lib/symbols';

  /**
   * Görünümün ekran okuyucu özeti (`.view > [role=status]`): görünüm kökünün doğrudan çocuğu
   * olarak yazılır.
   *
   * Ekran okuyucuya her kare değil, değerler durulunca tek bir özet okunur. Uyarı kutuları bu
   * yüzden canlı bölge değildir: içlerindeki sayı her adımda değiştiği için bütün cümle her
   * adımda yeniden okunurdu. Uyarının söylemesi gerekeni görünüm özete kendisi ekler.
   *
   * Sayfa açılışındaki durum duyurulmaz: canlı bölgenin ilk içeriği de okunur ve geri gelen
   * ziyaretçi (kapı açık) hiçbir şeye dokunmadan bir simülasyon özeti dinlerdi. İlk çalışma
   * yalnızca başlangıç metnini kaydeder; duyuru, o metnin değişmesini bekler.
   *
   * Özet kaynak yazımıyla verilir (`T_H`); alt simgenin işaretini burası kaldırır, kimse "alt çizgi" duymaz.
   */
  interface Props {
    /** Özetin o anki metni. */
    text: string;
  }

  let { text }: Props = $props();

  /** Metin bu kadar süre değişmeden kalınca duyurulur [ms]. */
  const SETTLE_MS = 900;

  let announcement = $state('');
  let settled: string | null = null;

  $effect(() => {
    const current = symbolText(text);
    if (settled === null) {
      settled = current;
      return;
    }
    const timer = setTimeout(() => {
      if (current !== settled) announcement = current;
      settled = current;
    }, SETTLE_MS);
    return () => clearTimeout(timer);
  });
</script>

<p class="sr-only" role="status">{announcement}</p>
