import { Prisma } from 'generated/prisma';
import { marketCurrency, marketPrices } from './market';

describe('fixed market prices', () => {
  it('converts each unit once and keeps the original currency at par', () => {
    expect(
      marketPrices({ price: new Prisma.Decimal('108.14'), currency: 'UAH' })
        ?.PLN,
    ).toBe('10.00');
    expect(
      marketPrices({ price: new Prisma.Decimal('10'), currency: 'USD' }),
    ).toEqual({ USD: '10.00', EUR: '9.44', PLN: '41.95' });
    expect(
      marketPrices({ price: new Prisma.Decimal('48.25'), currency: 'EUR' })
        ?.EUR,
    ).toBe('48.25');
  });
  it('rejects unknown market codes', () => {
    expect(marketCurrency('pl')).toBe('PLN');
    expect(() => marketCurrency('constructor')).toThrow();
  });
});
