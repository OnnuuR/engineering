import type { Box } from '@/components/sims/shared/canvas';

/** Çizilmeden, kaynaktaki yazımıyla kalmış alt simge: `F_c`, `v₁`. */
export const RAW_SUB = /[_₀-₉ₐ-ₜᵢ-ᵥ]/u;

/** Tuvale ham alt simge yazan çizimi durdurur: öğrenci orada alt çizgiyi ya da minik rakamı görürdü. */
export function refuseRawSub(text: string): void {
  if (RAW_SUB.test(text)) throw new Error(`tuvale olduğu gibi "${text}" yazıldı: alt simgeli etiketi writeLabel yazar, measureIn ölçer`);
}

/** Alt simgenin kaynaktaki yazımı (src/lib/symbols.ts): rakam `₁₀`, sözcük `_akma`, gerisi `_{x′}`. */
export function writtenSub(sub: string): string {
  if (/^\d+(?:[/,]\d+)*$/.test(sub)) return sub.replace(/\d/g, (digit) => String.fromCharCode(0x2080 + Number(digit)));
  return /^(?:[∞⊥]|[\p{L}\d]+)$/u.test(sub) ? `_${sub}` : `_{${sub}}`;
}

/**
 * Yazı çağrılarını `texts` dizisine toplar. `writeLabel` alt simgeli etiketi parça parça yazar: `F`, bittiği yerden küçük
 * boyla ve aşağıda `c`, sonra yine tam boyla ` = 5 N`. Kayıtta tek yazıdır, kaynaktaki yazımıyla (`F_c = 5 N`): metni arayan
 * test onu bulur, çakışma denetimi de taban ile alt simgesini iki ayrı yazı saymaz. Alt simge satırın altına taşar
 * (12 px yazıda 1,4 px); kaydın alt kenarı onunla büyür.
 *
 * Sahte tuval (`recording-canvas.ts`) ve tarayıcıdaki kaydedici (`tests/e2e/support/canvas.ts`) aynı kuralı kullanır.
 */
export function runCollector<T extends Box & { text: string; color: string }>(texts: T[]): (run: T, size: number) => void {
  /** Son kaydın ilk parçası ve son parçasının alt simge olup olmadığı */
  let last: { entry: T; size: number; top: number; bottom: number; sub: boolean } | undefined;
  return (run, size) => {
    refuseRawSub(run.text);
    if (last && last.entry === texts.at(-1) && last.entry.color === run.color && Math.abs(last.entry.right - run.left) < 0.01) {
      const sub = !last.sub && size < last.size && run.top > last.top && run.bottom > last.bottom;
      if (sub || (last.sub && size === last.size && Math.abs(run.top - last.top) < 0.01)) {
        last.entry.text += sub ? writtenSub(run.text) : run.text;
        last.entry.right = run.right;
        last.entry.bottom = Math.max(last.entry.bottom, run.bottom);
        last.sub = sub;
        return;
      }
    }
    texts.push(run);
    last = { entry: run, size, top: run.top, bottom: run.bottom, sub: false };
  };
}
