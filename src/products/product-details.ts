// eslint-disable-next-line @typescript-eslint/no-require-imports
import sanitizeHtml = require('sanitize-html');

type Row = Record<string, unknown>;
export type Details = Record<string, string | string[] | number | boolean>;

const labels: Record<string, string[]> = {
  primaryMaterial: [
    'матеріал',
    'материал',
    'основний матеріал',
    'основной материал',
    'material',
    'primary material',
    'матеріал стільниці',
    'материал столешницы',
    'матеріал чаші',
  ],
  secondaryMaterials: [
    'додаткові матеріали',
    'дополнительные материалы',
    'secondary materials',
  ],
  woodTreatment: [
    'обробка деревини',
    'обработка древесины',
    'захисна обробка',
    'вологостійка обробка',
    'обробка поверхні',
    'wood treatment',
  ],
  finish: [
    'покриття',
    'покриття дерева',
    'фінішне покриття',
    'надійне епоксидне покриття',
    'покрытие',
    'захисне покриття',
    'вологостійке покриття',
    'защитное покрытие',
    'finish',
  ],
  originOfMaterial: [
    'походження матеріалу',
    'происхождение материала',
    'origin of material',
  ],
  craftsmanshipDetails: [
    'техніка виготовлення',
    'техника изготовления',
    'craftsmanship details',
  ],
  style: ['стиль', 'style'],
  texture: ['текстура', 'фактура', 'texture'],
  pattern: ['візерунок', 'узор', 'pattern'],
  designInspiration: ['натхнення', 'вдохновение', 'design inspiration'],
  storageCapacity: ['місткість', 'вместимость', 'storage capacity'],
  careInstructions: [
    'догляд',
    'простий догляд',
    'гігієнічність та простий догляд',
    'уход',
    'рекомендації з догляду',
    'инструкции по уходу',
    'care instructions',
    'care',
  ],
  warranty: ['гарантія', 'гарантия', 'warranty'],
  designer: ['дизайнер', 'designer'],
  story: ['історія', 'история', 'story'],
  features: ['особливості', 'особенности', 'features'],
  width: ['ширина', 'width'],
  height: ['висота', 'высота', 'height'],
  depth: ['глибина', 'глубина', 'depth'],
  weight: ['вага', 'вес', 'weight'],
  seatingCapacity: ['кількість місць', 'количество мест', 'seating capacity'],
  assemblyRequired: [
    'потрібна збірка',
    'требуется сборка',
    'assembly required',
  ],
  handmade: ['ручна робота', 'ручная работа', 'handmade'],
};
const aliases = new Map(
  Object.entries(labels).flatMap(([field, names]) =>
    [...names, field.replace(/[A-Z]/g, (c) => '_' + c.toLowerCase())].map(
      (name) => [name, field] as const,
    ),
  ),
);
const listFields = new Set([
  'features',
  'secondaryMaterials',
  'craftsmanshipDetails',
]);
function clean(s: string) {
  return s.replace(/\s+/g, ' ').trim().replace(/\.$/, '');
}
export function detailLines(html: string) {
  const safe = sanitizeHtml(html, {
    allowedTags: ['li', 'p', 'br', 'div', 'td', 'tr', 'h2', 'h3', 'h4'],
    allowedAttributes: {},
  });
  return safe
    .replace(/<li>/g, '\n• ')
    .replace(/<td>/g, ' ')
    .replace(/<\/?(?:p|div|tr|h[234])>|<\/li>|<br\s*\/?>/g, '\n')
    .replace(/<\/td>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/•\s+/g, '• ')
    .split(/\n+/)
    .map(clean)
    .filter(Boolean);
}

export function extractDetails(
  title: string,
  html: string,
  row: Row = {},
  locale = 'uk',
) {
  const out: Details = {};
  const lines = detailLines(html);
  const values = new Map<string, Set<string>>();
  const add = (key: string, text: string) => {
    if (!text || text.length > 2000) return;
    if (!values.has(key)) values.set(key, new Set());
    values.get(key).add(text);
  };
  const dimensions = new Set<string>();
  const columns = new Map<string, string>();
  for (const [name, value] of Object.entries(row)) {
    if (typeof value !== 'string' && typeof value !== 'number') continue;
    const key = name.trim().toLowerCase();
    const localized = key.match(/^(.+?)\((ua|uk|ru|en)\)$/);
    if (
      localized &&
      localized[2].replace(/^ua$/, 'uk') !== locale.split('-')[0]
    )
      continue;
    const label = localized?.[1] ?? key;
    const field = aliases.get(label.replace(/[, ]+(см|мм|кг|cm|mm|kg)$/, ''));
    const unit = label.match(/[, ]+(см|мм|кг|cm|mm|kg)$/)?.[1];
    const text = clean(String(value));
    if (field && text) columns.set(field, text + (unit ? ' ' + unit : ''));
  }
  for (const raw of lines) {
    const line = raw.replace(/^• /, '');
    const pair = line.match(/^([^:]{1,65}):\s*(.+)$/);
    const label = pair?.[1].trim().toLowerCase();
    const field = aliases.get(label);
    if (field) add(field, pair[2]);
    if (label && /^(колір|цвет|color)$/.test(label)) add('color', pair[2]);
    if (label && /^(розміри|размеры|габарити|габариты|dimensions)$/.test(label))
      dimensions.add(pair[2]);
    if (
      (raw.startsWith('• ') || pair) &&
      !field &&
      !line.endsWith(':') &&
      !/доставк|оплат[аи]|замовляйте|https?:|гарант.*ціна/iu.test(line)
    )
      add('features', line);
  }
  for (const [field, text] of columns) values.set(field, new Set([text]));
  for (const [field, choices] of values) {
    const [text] = choices;
    if (field === 'features') continue;
    if (listFields.has(field)) {
      const items = [...choices]
        .flatMap((item) => (item.startsWith('[') ? parseList(item) : [item]))
        .filter((item) => item.length <= 2000);
      if (items.length) out[field] = items.slice(0, 30);
    } else if (choices.size > 1) {
      for (const item of choices)
        add('features', (labels[field]?.[0] ?? field) + ': ' + item);
    } else if (['width', 'height', 'depth', 'weight'].includes(field)) {
      const unit = field === 'weight' ? row.weight_unit : row.unit_of_measure;
      const match = text
        .toLowerCase()
        .match(/^(\d{1,6}(?:[.,]\d{1,2})?)\s*(см|мм|cm|mm|кг|kg|г|g)?$/);
      const u = match?.[2] || unit;
      if (match && +match[1].replace(',', '.') > 0) {
        const n = Number(match[1].replace(',', '.'));
        if (field === 'weight' && ['кг', 'kg', 'г', 'g'].includes(String(u))) {
          out.weight = n;
          out.weightUnit = ['г', 'g'].includes(String(u)) ? 'g' : 'kg';
          continue;
        }
        if (
          field !== 'weight' &&
          ['см', 'cm', 'мм', 'mm'].includes(String(u))
        ) {
          const cm = ['мм', 'mm'].includes(String(u)) ? n / 10 : n;
          if (Number(cm.toFixed(2)) === cm) {
            out[field] = cm;
            out.unitOfMeasure = 'cm';
            continue;
          }
        }
      }
      add('features', (labels[field]?.[0] ?? field) + ': ' + text);
    } else if (field === 'seatingCapacity') {
      if (/^[1-9]\d{0,2}$/.test(text)) out[field] = Number(text);
    } else if (field === 'assemblyRequired' || field === 'handmade') {
      if (/^(так|да|yes|true|ні|нет|no|false)$/i.test(text))
        out[field] = /^(так|да|yes|true)$/i.test(text);
    } else if (text.length <= 2000) out[field] = text;
  }
  const body = [title, ...lines].join(' ');
  const sink =
    !/тумб|стільниц|vanity|cabinet/iu.test(title) &&
    /раковин|умивальник|умывальник|washbasin|\bsink\b/iu.test(title);
  if (sink && !dimensions.size) {
    const size = title.match(
      /(?:^|\s)(\d{1,3}(?:[.,]\d+)?(?:\s*[хx×*]\s*\d{1,3}(?:[.,]\d+)?){1,2}\s*(?:см|cm))/iu,
    );
    if (size) dimensions.add(size[1]);
  }
  if (
    sink &&
    dimensions.size === 1 &&
    !values.has('width') &&
    !values.has('depth')
  ) {
    const size = [...dimensions][0].match(
      /^(\d{1,3}(?:[.,]\d{1,2})?)\s*[хx×*]\s*(\d{1,3}(?:[.,]\d{1,2})?)(?:\s*[хx×*]\s*(\d{1,3}(?:[.,]\d{1,2})?))?\s*(?:см|cm)$/iu,
    );
    if (size) {
      const [w, d, h] = size.slice(1).map((n) => Number(n?.replace(',', '.')));
      if (w > 0 && d > 0 && !out.width && !out.depth) {
        out.width = w;
        out.depth = d;
        out.unitOfMeasure = 'cm';
        if (h > 0 && !values.has('height')) out.height = h;
      }
    }
  }
  if (!out.primaryMaterial && !values.has('primaryMaterial')) {
    const material = title.match(
      /(?:натурального |дикого |річкового |речного |природного ){0,3}кам[еі]н[юяь]|масиву? (?:натурального |темного )?(?:дерева|деревини|дуба|ясена|горіха)|массива дерева|solid (?:oak|wood|walnut)|river stone/iu,
    );
    if (material) out.primaryMaterial = material[0];
    else if (
      /(?:з |из )(?:натурального )?дерева|дерев[’'‘]?ян[аеиі]|деревянн|wooden/iu.test(
        title,
      )
    )
      out.primaryMaterial = /wooden/i.test(title)
        ? 'Wood'
        : locale.startsWith('ru')
          ? 'Дерево'
          : 'Деревина';
    else if (sink && /кам[’']ян|річкового каменю/iu.test(body))
      out.primaryMaterial = 'Камінь';
    else if (/з натуральної деревини/iu.test(body))
      out.primaryMaterial = 'Натуральна деревина';
    else if (/з (?:цільного |суцільного )?масиву дерев/iu.test(body))
      out.primaryMaterial = 'Масив дерева';
  }
  if (!out.secondaryMaterials) {
    const metal = body.match(
      /металев(?:ими|і|ий|ого|им) (?:ніжк[аи]ми|ніжки|каркас(?:ом|а)?|опори|основи)(?:-шпильками)?/iu,
    );
    if (metal) out.secondaryMaterials = [metal[0]];
  }
  if (!values.has('woodTreatment')) {
    const treatment = body.match(
      /(?:оброблен[аіо]|просочен[аіо]|вкрит[аіо]) (?:захисним покриттям|натуральною олією|олією|воском|маслом)/iu,
    );
    if (treatment) out.woodTreatment = treatment[0];
  }
  if (!out.style) {
    const style =
      title.match(/сканді-лофт|лофт|loft|мінімалізм|скандинавський/iu) ??
      body.match(
        /(?:у|в) стилі (сканді-лофт|лофт|loft|мінімалізм|скандинавський)/iu,
      );
    if (style) out.style = style[1] ?? style[0];
  }
  if (!out.texture) {
    const texture = body.match(
      /(?:унікальн|природн|гладк|шорстк|рельєфн)(?:а|у|ою) текстур(?:а|у|ою)|живий край|дикий край/iu,
    );
    if (texture) out.texture = texture[0];
  }
  if (!values.has('finish')) {
    const finish = body.match(
      /епоксидн(?:им покриттям|ою смолою|а смола|е покриття)|эпоксидной смолой|epoxy resin/iu,
    );
    if (finish) out.finish = finish[0];
  }
  if (!out.craftsmanshipDetails) {
    const craft = body.match(
      /ручна робота|ручная работа|виготовляється вручну|ручної роботи|handcrafted|handmade/iu,
    );
    if (craft) out.craftsmanshipDetails = [craft[0]];
  }
  if (!values.has('features')) {
    for (const sentence of lines.flatMap((line) =>
      line.split(/(?<=[.!?])\s+/),
    )) {
      if (
        sentence.length < 350 &&
        /вирізана|ручна робота|комплекті|епоксид|річкового каменю|текстур|форм[аиу]|накладн|гладк|вологостій|асиметр|поліров|міцніст|прожилк|покритт|шухляд|стільниц/iu.test(
          sentence,
        ) &&
        !/:|доставк|замовляйте|https?:/iu.test(sentence)
      )
        add('features', sentence);
    }
  }
  if (values.has('features')) {
    const features = [...values.get('features')]
      .flatMap(parseList)
      .slice(0, 30);
    if (features.length) out.features = features;
  }
  return out;
}

function parseList(text: string): string[] {
  if (text.startsWith('[')) {
    try {
      const items: unknown = JSON.parse(text);
      if (Array.isArray(items))
        return items.filter(
          (v): v is string =>
            typeof v === 'string' && v.length > 0 && v.length <= 2000,
        );
    } catch {
      return [];
    }
  }
  return [text];
}
