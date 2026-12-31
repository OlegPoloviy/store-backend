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
