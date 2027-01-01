import { BadRequestException } from '@nestjs/common';
import { Prisma } from 'generated/prisma';

import { rates, type SourceCurrency } from './market-rates';

const currencies = {
  en: 'USD',
  pl: 'PLN',
  it: 'EUR',
  de: 'EUR',
  fr: 'EUR',
} as const;
export type Market = keyof typeof currencies;

export function marketCurrency(market: string) {
  if (!Object.prototype.hasOwnProperty.call(currencies, market))
    throw new BadRequestException('Invalid market');
  return currencies[market as Market];
}

type Priced = { price: Prisma.Decimal; currency: string };

export function marketPrice(
  product: Priced,
  target: (typeof currencies)[Market],
) {
  if (!Object.prototype.hasOwnProperty.call(rates, product.currency))
    throw new BadRequestException('Unsupported source currency');
  const source = product.currency as SourceCurrency;
  const amount = new Prisma.Decimal(product.price);
  const converted =
    source === target ? amount : amount.mul(rates[source][target]!);
  // Round a single sale unit before multiplying by quantity, including native prices.
  return converted.toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toFixed(2);
}

export function marketPrices(product: Priced) {
  if (
    !product.price ||
    !Object.prototype.hasOwnProperty.call(rates, product.currency)
  )
    return undefined;
  return {
    USD: marketPrice(product, 'USD'),
    PLN: marketPrice(product, 'PLN'),
    EUR: marketPrice(product, 'EUR'),
  };
}
