import { BadRequestException } from '@nestjs/common';
import { Prisma } from 'generated/prisma';

// Fixed retail conversion, NBU 2027-01-01, UAH per unit. No markup.
// https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?date=20270101&json
const rates = { UAH: '1', PLN: '10.814', USD: '45.363', EUR: '48.0397' };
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
  return new Prisma.Decimal(product.price)
    .mul(rates[product.currency as keyof typeof rates])
    .div(rates[target])
    .toFixed(2, Prisma.Decimal.ROUND_HALF_UP);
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
