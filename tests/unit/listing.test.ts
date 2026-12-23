import { describe, expect, it } from 'vitest';
import { placeInList } from '@/lib/content/listing';

const row = (canonical_id: string) => ({ canonical_id });
const after = (canonical_id: string, target: string) => ({ canonical_id, after: target });
const order = (listed: string[], placed: ReturnType<typeof after>[]) =>
  placeInList(listed.map(row), placed).map((item) => item.canonical_id);

describe('konunun kavram sırası', () => {
  it('yerini bildiren sayfa yoksa liste yaml sırasıyla kalır', () => {
    expect(order(['c', 'a', 'b'], [])).toEqual(['c', 'a', 'b']);
  });

  it('yerini bildiren kavram andığı kavramın ardına girer; aynı yere girenler dosya sırasından bağımsız dizilir', () => {
    const placed = [after('y', 'a'), after('x', 'a'), after('z', 'x')];
    expect(order(['a', 'b'], placed)).toEqual(['a', 'x', 'z', 'y', 'b']);
    expect(order(['a', 'b'], [...placed].reverse())).toEqual(['a', 'x', 'z', 'y', 'b']);
  });

  it('yeri bulunamayan, döngüye giren ya da zaten listede olan kavram sırayı bozmaz ve iki kez girmez', () => {
    expect(order(['a', 'b'], [after('x', 'yok'), after('p', 'q'), after('q', 'p'), after('r', 'r')])).toEqual(['a', 'b']);
    expect(order(['a', 'b'], [after('a', 'b'), after('b', 'b')])).toEqual(['a', 'b']);
    expect(order(['a'], [after('x', 'a'), after('x', 'a'), after('x', 'x')])).toEqual(['a', 'x']);
  });
});
