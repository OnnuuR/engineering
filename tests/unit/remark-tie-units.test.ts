import { describe, expect, it } from 'vitest';
import { remarkTieUnits } from '@/lib/content/remark-tie-units';

const text = (value: string) => ({ type: 'text', value });
const tied = (...children: { type: string; value?: string }[]) => {
  const tree = { type: 'root', children: [{ type: 'paragraph', children }] };
  remarkTieUnits()(tree);
  return children.map((child) => child.value);
};

describe('MDX gövdesinin değer-birim bağı', () => {
  it('sıradan boşlukla yazılan birimi, katsayıyı ve karşılaştırmayı bağlar', () => {
    expect(tied(text('basınç 5 kPa, kuvvet 4 katına çıkar; Re > 4000'))).toEqual([
      'basınç 5\u202fkPa, kuvvet 4\u00a0katına çıkar; Re\u00a0>\u00a04000',
    ]);
  });

  it('kaynakta satır sonuna düşen birimi de bağlar', () => {
    expect(tied(text('hız 12\nm/s olur,\nsonra düşer'))).toEqual(['hız 12\u202fm/s olur,\nsonra düşer']);
  });

  it('formüle ve koda dokunmaz', () => {
    expect(tied({ type: 'inlineMath', value: 'F = 5 kPa' }, { type: 'inlineCode', value: '5 kPa' })).toEqual(['F = 5 kPa', '5 kPa']);
  });
});
