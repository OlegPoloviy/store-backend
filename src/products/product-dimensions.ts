import { BadRequestException } from '@nestjs/common';
import { detailLines, type Details } from './product-details';

const axes = ['width', 'depth', 'height'] as const;
type Axis = (typeof axes)[number];
type Size = Partial<Record<Axis, number>>;
export type SizeOption = { key: string; values: Size; sources: string[] };

function cm(raw: string, unit: string) {
  const n = Number(raw.replace(',', '.')) / (/^(мм|mm)$/iu.test(unit) ? 10 : 1);
  return n > 0 && n < 1000000 && Number(n.toFixed(2)) === n ? n : undefined;
}
function axis(name: string): Axis {
  if (/ширин|width/iu.test(name)) return 'width';
  if (/глибин|глубин|depth/iu.test(name)) return 'depth';
  return 'height';
}
function signature(values: Size) {
  return axes.map((k) => values[k] ?? '_').join('x');
}
function compatible(a: Size, b: Size) {
  return axes.every((k) => a[k] == null || b[k] == null || a[k] === b[k]);
}

// Group evidence by column. Never manufacture a combination across conflicting variants.
export function resolveDimensions(
  fields: Details,
  source: Record<string, unknown>,
  title: string,
  description: string,
) {
  const options = new Map<string, SizeOption>();
  const add = (values: Size, label: string) => {
    if (!Object.keys(values).length) return;
    const key = signature(values);
    const item = options.get(key) ?? { key, values, sources: [] };
    if (!item.sources.includes(label)) item.sources.push(label);
    options.set(key, item);
  };
  const cells: [string, unknown][] = Object.entries(source);
  if (!cells.some(([, v]) => v === title)) cells.push(['Title', title]);
  if (!cells.some(([, v]) => v === description))
    cells.push(['Description', description]);
  for (const [label, cell] of cells) {
    if (typeof cell !== 'string' && typeof cell !== 'number') continue;
    const text = detailLines(String(cell))
      .join('\n')
      .replace(/https?:\/\/\S+/giu, '');
    const sizes: Size[] = [];
    const single: Size = {};
    const named = (key: Axis, value: number) => {
      if (!value) return;
      if (single[key] && single[key] !== value) add({ [key]: value }, label);
      else single[key] = value;
    };
    const header = label.match(
      /^(ширина|глибина|глубина|висота|высота|width|depth|height)(?:\((?:ua|uk|ru|en)\))?(?:[\s,(]+(см|мм|cm|mm)\)?)?$/iu,
    );
    const number = text.match(/^(\d{1,6}(?:[.,]\d{1,2})?)\s*(см|мм|cm|mm)?$/iu);
    if (header && number) {
      const unit =
        number[2] || header[2] || String(source.unit_of_measure ?? '');
      if (/^(см|мм|cm|mm)$/iu.test(unit))
        named(axis(header[1]), cm(number[1], unit));
    }
    for (const m of text.matchAll(
      /(?:^|[^\p{L}])(ширина|глибина|глубина|висота|высота|width|depth|height)\s*[:=–—-]?\s*(\d{1,6}(?:[.,]\d{1,2})?)\s*(см|мм|cm|mm)(?!\p{L})/giu,
    )) {
      named(axis(m[1]), cm(m[2], m[3]));
    }
    for (const m of text.matchAll(
      /(?<![\d.,хx×*])(\d{1,5}(?:[.,]\d{1,2})?)\s*[хx×*]\s*(\d{1,5}(?:[.,]\d{1,2})?)(?:\s*[хx×*]\s*(\d{1,5}(?:[.,]\d{1,2})?))?\s*(см|мм|cm|mm)(?!\p{L})/giu,
    )) {
      const [width, depth, height] = m.slice(1, 4).map((n) => n && cm(n, m[4]));
      if (width && depth && (!m[3] || height))
        sizes.push({ width, depth, ...(height ? { height } : {}) });
    }
    if (!sizes.length) add(single, label);
    for (const size of sizes) {
      if (compatible(size, single)) add({ ...size, ...single }, label);
      else {
        add(size, label);
        add(single, label);
      }
    }
  }
  const existing: Size = {};
  for (const key of axes)
    if (typeof fields[key] === 'number') existing[key] = Number(fields[key]);
  if (
    Object.keys(existing).length &&
    !Array.from(options.values()).some(
      (o) =>
        compatible(o.values, existing) &&
        axes.every((k) => !existing[k] || o.values[k] === existing[k]),
    )
  )
    add(existing, 'Details');
  if (!options.size) return;
  for (const key of [...axes, 'unitOfMeasure']) delete fields[key];
  const all = [...options.values()];
  const merged: Size = {};
  for (const key of axes) {
    const distinct = new Set(all.map((o) => o.values[key]).filter(Boolean));
    if (distinct.size === 1) merged[key] = [...distinct][0];
  }
  if (
    all.every((o) =>
      axes.every((k) => !o.values[k] || o.values[k] === merged[k]),
    )
  ) {
    Object.assign(fields, merged, { unitOfMeasure: 'cm' });
    return;
  }
  // A two-axis repeat of a single complete size is supporting evidence, not a third option.
  const complete = all.filter(
    (a) =>
      !all.some(
        (b) =>
          a !== b &&
          axes.every((k) => !a.values[k] || a.values[k] === b.values[k]),
      ),
  );
  for (const option of all) {
    const matches = complete.filter((o) => compatible(o.values, option.values));
    if (matches.length === 1)
      matches[0].sources = [
        ...new Set([...matches[0].sources, ...option.sources]),
      ];
  }
  return complete;
}

export function selectedDimensions(options: SizeOption[], key: unknown) {
  if (key === 'skip') return {};
  const choice = options.find((o) => o.key === key);
  if (!choice)
    throw new BadRequestException(
      'Select a listed size or explicitly skip the measurements.',
    );
  return { ...choice.values, unitOfMeasure: 'cm' };
}
