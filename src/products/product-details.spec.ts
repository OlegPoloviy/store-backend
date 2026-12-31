import { extractDetails } from './product-details';
import { missingDetails } from './product-backfill';
import { parseProductImport } from './product-import.parser';

jest.mock('sanitize-html', () =>
  process.getBuiltinModule('node:module').createRequire(__filename)(
    'sanitize-html',
  ),
);

const html =
  '<ul><li>Матеріал: <b>Річковий камінь.</b></li><li>Розміри:&nbsp;47 &times; 43 см.</li><li>Висота: 105 мм.</li><li>Тип монтажу: Накладна.</li></ul>';
const source = {
  'Название(UA)': 'Раковина',
  'Описание товара(UA)': html,
  'HTML title(UA)': 'Камінь',
  'META description(UA)': 'Опис',
  'Короткое описание(UA)': 'Коротко',
  'META keywords(UA)': 'Раковина, камінь',
  Артикул: 'KR-011',
  Цена: '100',
  Валюта: 'UAH',
  Фото: 'https://example.org/image.jpg',
  Раздел: 'Раковини',
};
it.each(['auto', 'uk-UA', 'uk'])(
  'extracts Horoshop fields and localized metadata for %s',
  (locale) => {
    const result = parseProductImport({
      format: 'horoshop',
      locale,
      products: [source],
    });
    expect(result.errors).toEqual([]);
    expect(result.products[0].data).toMatchObject({
      locale: 'uk',
      primaryMaterial: 'Річковий камінь',
      width: 47,
      depth: 43,
      height: 10.5,
      unitOfMeasure: 'cm',
      features: expect.arrayContaining(['Тип монтажу: Накладна']),
      translations: {
        uk: {
          metaTitle: 'Камінь',
          metaDescription: 'Опис',
          shortDescription: 'Коротко',
          metaKeywords: 'Раковина, камінь',
        },
      },
    });
  },
);
it('prefers explicit columns and skips ambiguous measurements', () => {
  const fields = extractDetails('Тумба під раковину 100x45 см', html, {
    Матеріал: 'Дуб',
    Висота: '80–90 см',
    'Вага, кг': '4,2',
    features: '["Shelf"]',
  });
  expect(fields).toMatchObject({
    primaryMaterial: 'Дуб',
    weight: 4.2,
    weightUnit: 'kg',
  });
  expect(fields.features).toContain('Shelf');
  for (const k of ['width', 'depth', 'height'])
    expect(fields[k]).toBeUndefined();
});
it('only fills gaps and checks suggestions against the source', () => {
  const product = {
    title: 'Раковина',
    description: html,
    unitOfMeasure: 'in',
    primaryMaterial: 'Manual',
    features: ['Manual'],
    translations: { uk: { metaTitle: 'Manual' } },
  };
  const { fields, seo } = missingDetails(product, source, {
    style: 'Invented',
    texture: 'Річковий камінь',
    price: '47',
  });
  expect(fields).toEqual({ texture: 'Річковий камінь' });
  expect(seo.uk.metaTitle).toBeUndefined();
  expect(seo.uk.metaDescription).toBe('Опис');
});
it('does not infer an unknown dimension from unlabelled text or hidden HTML', () => {
  const fields = extractDetails(
    'Раковина',
    '<script>Матеріал: Дуб</script><p>Розміри: 47 х 43</p><p>Висота: за запитом</p>',
  );
  expect(fields.primaryMaterial).toBeUndefined();
  expect(fields.width).toBeUndefined();
  expect(fields.height).toBeUndefined();
});

const conflict = {
  ...source,
  'Название(UA)': 'Раковина 43*31*12 см',
  'Описание товара(UA)': 'Ручна робота',
  'Короткое описание(RU)': '43 х 31 х 12 см',
  'META description(UA)': '60×30×15 см',
  'HTML title(RU)': '600x300x150 мм',
};
it('checks all languages, groups equivalent measurements and does not preselect conflicts', () => {
  const parsed = parseProductImport({
    format: 'horoshop',
    locale: 'uk',
    products: [conflict],
  });
  expect(parsed.errors).toEqual([]);
  expect(parsed.products[0].data.width).toBeUndefined();
  expect(parsed.products[0].sizeOptions).toEqual([
    {
      key: '43x31x12',
      values: { width: 43, depth: 31, height: 12 },
      sources: ['Название(UA)', 'Короткое описание(RU)'],
    },
    {
      key: '60x30x15',
      values: { width: 60, depth: 30, height: 15 },
      sources: ['META description(UA)', 'HTML title(RU)'],
    },
  ]);
  expect(parsed.warnings).toHaveLength(1);
});
it('matches saved Basin titles, validates choices and protects manual fields', () => {
  const p = { title: 'Stone Basin 43 × 31 × 12 cm' };
  expect(missingDetails(p, {}, {}).fields).toMatchObject({
    width: 43,
    height: 12,
    depth: 31,
  });
  expect(
    missingDetails(p, conflict, {}, '60x30x15', true).fields,
  ).toMatchObject({ width: 60, height: 15, depth: 30 });
  expect(
    missingDetails(p, conflict, {}, 'skip', true).fields.width,
  ).toBeUndefined();
  expect(
    missingDetails(
      { ...p, width: 12, unitOfMeasure: 'cm' },
      conflict,
      {},
      '60x30x15',
      true,
    ).fields.depth,
  ).toBeUndefined();
  expect(() => missingDetails(p, conflict, {}, 'fake', true)).toThrow();
});
it('accepts a compatible partial size and ignores image URLs', () => {
  const r = missingDetails(
    { title: 'Basin 33 × 29 cm' },
    { 'Примітка(RU)': '33*29*11 см', Фото: 'https://example.org/50x60cm.jpg' },
    {},
  );
  expect(r.sizeOptions).toBeUndefined();
  expect(r.fields).toMatchObject({ width: 33, depth: 29, height: 11 });
});
