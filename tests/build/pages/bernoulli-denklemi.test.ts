import { describe, expect, it } from 'vitest';
import { conceptOf, squash } from '../support/page';

const BERNOULLI = 'me.fluid-mechanics.bernoulli.bernoulli-equation';

describe('sayfaya özgü iddialar', () => {
  it('Bernoulli: alıntılanan tam cümle büyük harfle başlar, noktası tırnağın içindedir; hızlanan sudur', () => {
    const artar = conceptOf(BERNOULLI).data.predict.options.find((option) => option.id === 'artar');
    expect(squash(artar?.feedback ?? '')).toContain(
      'Sezgi böyle der: "Sıkışan akışkanın basıncı artar." Oysa su pratikte sıkışmaz; dar yerden aynı debiyle geçebilmek için hızlanmak zorundadır.',
    );
  });

  it('Bernoulli: kendi cümlenle açıklama sorusu çizimde görülen büyüklüğü adıyla sorar', () => {
    expect(conceptOf(BERNOULLI).cards.selfExplainPrompt).toMatch(/^Boğazda statik basınç neden düştü\?/);
  });
});
