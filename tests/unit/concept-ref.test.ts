import { describe, expect, it } from 'vitest';
import { conceptRef } from '@/lib/content/paths';

/**
 * Yazılmamış kavram dalı burada sınanır: taksonomide öyle bir kavram kalmayabilir. Yazılmış olanların çizimini her sayfada
 * `tests/build/dist.test.ts` okur.
 */
describe('başka bir kavramın anılışı', () => {
  it('sayfası yazılmış kavram bağlantıdır, yazılmamış olan "(yakında)" diye anılır', () => {
    expect(conceptRef({ url: '/makine/statik/', title: 'Moment' })).toEqual({ href: '/makine/statik/', text: 'Moment' });
    expect(conceptRef({ url: '/makine/statik/', title: 'Moment' }, 'Ayrıntısı: ')).toEqual({ href: '/makine/statik/', text: 'Ayrıntısı: Moment' });
    expect(conceptRef({ url: null, title: 'Moment' })).toEqual({ href: null, text: 'Moment (yakında)' });
    expect(conceptRef({ url: null, title: 'Moment' }, 'Ayrıntısı: ')).toEqual({ href: null, text: 'Ayrıntısı: Moment (yakında)' });
  });
});
