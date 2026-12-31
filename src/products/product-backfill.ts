import { resolveDimensions, selectedDimensions } from './product-dimensions';
import { BadRequestException, ConflictException } from '@nestjs/common';
import type { Prisma } from 'generated/prisma';
import type { PrismaService } from '../prisma/prisma.service';
import { detailLines, extractDetails } from './product-details';
import { horoshopTranslations } from './product-import.parser';

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
function empty(value: unknown) {
  return (
    value == null || value === '' || (Array.isArray(value) && !value.length)
  );
}
const seoFields = [
  'shortDescription',
  'metaTitle',
  'metaDescription',
  'metaKeywords',
];
const quotes = [
  'primaryMaterial',
  'woodTreatment',
  'finish',
  'originOfMaterial',
  'style',
  'texture',
  'pattern',
  'storageCapacity',
  'careInstructions',
  'warranty',
  'designInspiration',
  'designer',
  'story',
  'features',
  'craftsmanshipDetails',
  'secondaryMaterials',
];
export function missingDetails(
  product: Record<string, unknown>,
  source: Record<string, unknown>,
  suggestions: unknown,
  choice?: unknown,
  apply = false,
) {
  const title = String(product.title);
  const html = String(product.description ?? '');
  const locale = String(product.locale || 'en');
  const fields = extractDetails(title, html, source, locale);
  const sizeOptions = resolveDimensions(fields, source, title, html);
  if (sizeOptions && (apply || choice !== undefined))
    Object.assign(fields, selectedDimensions(sizeOptions, choice));
  const evidence = [title, ...detailLines(html)].join(' ').replace(/\s+/g, ' ');
  for (const [key, value] of Object.entries(object(suggestions))) {
    if (!quotes.includes(key) || !empty(fields[key])) continue;
    const list = [
      'features',
      'craftsmanshipDetails',
      'secondaryMaterials',
    ].includes(key);
    const parts = list && Array.isArray(value) ? value : [value];
    if (
      parts.length &&
      parts.length <= 10 &&
      parts.every(
        (v: unknown) =>
          typeof v === 'string' &&
          v.trim().length >= 2 &&
          v.length <= 400 &&
          evidence.includes(v),
      )
    ) {
      fields[key] = list ? parts : parts[0];
    }
  }
  const color = source['Цвет'] ?? source['Колір'];
  if (typeof color === 'string' && color.trim()) fields.color = color.trim();
  const dimensions = ['width', 'depth', 'height'];
  if (
    dimensions.some(
      (k) =>
        !empty(product[k]) &&
        fields[k] != null &&
        Number(product[k]) !== fields[k],
    ) ||
    (product.unitOfMeasure
      ? product.unitOfMeasure !== fields.unitOfMeasure
      : dimensions.some((k) => !empty(product[k])))
  ) {
    for (const key of [...dimensions, 'unitOfMeasure']) delete fields[key];
  }
  if (
    !empty(product.weight) ||
    (product.weightUnit && product.weightUnit !== fields.weightUnit)
  ) {
    delete fields.weight;
    delete fields.weightUnit;
  }
  for (const key of Object.keys(fields))
    if (!empty(product[key])) delete fields[key];
  const saved = object(product.translations);
  const seo: Record<string, Record<string, string>> = {};
  for (const [lang, translation] of Object.entries(
    horoshopTranslations(source),
  )) {
    for (const key of seoFields) {
      if (translation[key] && empty(object(saved[lang])[key]))
        (seo[lang] ??= {})[key] = translation[key];
    }
  }
  return { fields, seo, sizeOptions };
}

export async function backfill(db: PrismaService, body: unknown) {
  const { items, apply } = object(body);
  if (
    !Array.isArray(items) ||
    !items.length ||
    items.length > 25 ||
    typeof apply !== 'boolean'
  )
    throw new BadRequestException(
      'Expected 1–25 items and an explicit apply flag',
    );
  const requests = items.map(object);
  const ids = requests.map((item) => String(item.id));
  if (
    new Set(ids).size !== ids.length ||
    ids.some((id) => !/^[a-f0-9-]{36}$/i.test(id))
  )
    throw new BadRequestException('Invalid product IDs');
  const products = await db.product.findMany({
    where: { id: { in: ids } },
    include: {
      importSources: { where: { format: 'horoshop' }, select: { data: true } },
    },
  });
  if (products.length !== ids.length)
    throw new ConflictException('Refresh products before continuing');
  const changes = products.map((product) => {
    const request = requests[ids.indexOf(product.id)];
    const { fields, seo, sizeOptions } = missingDetails(
      product,
      object(product.importSources[0]?.data),
      request.suggestions,
      request.sizeChoice,
      apply,
    );
    const translations = { ...object(product.translations) };
    for (const [lang, values] of Object.entries(seo))
      translations[lang] = { ...object(translations[lang]), ...values };
    const preview = {
      id: product.id,
      title: product.title,
      sku: product.sku,
      updatedAt: product.updatedAt.toISOString(),
      fields,
      sizeOptions,
      seo,
    };
    if (apply && request.updatedAt !== preview.updatedAt)
      throw new ConflictException('Product changed. Preview again.');
    const data: Prisma.ProductUpdateManyMutationInput = { ...fields };
    if (Object.keys(seo).length)
      data.translations = translations as Prisma.InputJsonObject;
    return { preview, data };
  });
  if (apply)
    await db.$transaction(async (tx) => {
      for (const { preview, data } of changes) {
        if (!Object.keys(data).length) continue;
        const result = await tx.product.updateMany({
          where: { id: preview.id, updatedAt: new Date(preview.updatedAt) },
          data,
        });
        if (result.count !== 1)
          throw new ConflictException('Product changed. Preview again.');
      }
    });
  return changes.map(({ preview }) => preview);
}
