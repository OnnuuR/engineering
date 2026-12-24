import { describe, expect, it } from 'vitest';
import { isWithinTolerance } from '@/lib/format';
import { CONCEPTS, quantityOf, simOf } from './support/page';

/**
 * "Sıra sende" cevabının kabul payı, sık yapılan yanlış çözümü eler, doğru yoldan giderek yuvarlayanı elemez. Pay ikisini
 * ayıramıyorsa sorunun verisi değişir. `wrong`: yanlış yol ve vardığı sayı; `rounded`: doğru yolun kabaca yuvarlanmışı.
 */
interface Row {
  page: string;
  field: string;
  wrong: Record<string, number>;
  rounded: number[];
}

const ROWS: Row[] = [
  {
    page: 'hidrostatik-basinc',
    field: 'f',
    wrong: { 'derinlik yalnız borudaki 9 m sayılır': 132.4, 'gövde derinliğe eklenir, 11 m': 161.9 },
    rounded: [150],
  },
];

describe('"Sıra sende" kabul payı', () => {
  it.each(ROWS)('$page, $field: bilinen yanlış çözüm kabul edilmez, yuvarlayan elenmez', ({ page, field: id, wrong, rounded }) => {
    const concept = CONCEPTS.find((entry) => entry.id.endsWith(`/${page}`))!;
    const { given, fields } = concept.data.worked.faded;
    const field = fields.find((entry) => entry.id === id)!;
    const expected = simOf(concept).solve(given)[quantityOf(field)] as number;
    const accepted = (value: number) => isWithinTolerance(value, expected, field.tolerance);
    expect(Object.entries(wrong).filter(([, value]) => accepted(value)), `beklenen ${expected}`).toEqual([]);
    expect(rounded.filter((value) => !accepted(value)), `beklenen ${expected}`).toEqual([]);
  });
});
