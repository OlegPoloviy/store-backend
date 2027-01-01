import { Prisma } from 'generated/prisma';
import { readMarketRates } from './market-rates';
import { marketCurrency, marketPrices } from './market';

describe('fixed market prices', () => {
  it('converts each unit once and keeps the original currency at par', () => {
    expect(
      marketPrices({ price: new Prisma.Decimal('108.14'), currency: 'UAH' })
        ?.PLN,
    ).toBe('10.00');
    expect(
      marketPrices({ price: new Prisma.Decimal('10'), currency: 'USD' }),
    ).toEqual({ USD: '10.00', EUR: '9.00', PLN: '42.00' });
    expect(
      marketPrices({ price: new Prisma.Decimal('48.25'), currency: 'EUR' })
        ?.EUR,
    ).toBe('48.00');
  });
  it('rounds native amounts directly without an FX round trip', () => {
    for (const currency of ['USD', 'EUR', 'PLN'] as const) {
      expect(
        marketPrices({ price: new Prisma.Decimal('899.99'), currency })?.[
          currency
        ],
      ).toBe('900.00');
      expect(
        marketPrices({ price: new Prisma.Decimal('10.50'), currency })?.[
          currency
        ],
      ).toBe('11.00');
    }
  });

  it('accepts only a complete, positive manual snapshot', () => {
    const snapshot = structuredClone(readMarketRates());
    snapshot.USD.EUR = '0.92';
    expect(readMarketRates(JSON.stringify(snapshot)).USD.EUR).toBe('0.92');
    expect(() => readMarketRates('{}')).toThrow();
    snapshot.USD.EUR = '0';
    expect(() => readMarketRates(JSON.stringify(snapshot))).toThrow();
  });

  it('rejects unknown market codes', () => {
    expect(marketCurrency('pl')).toBe('PLN');
    expect(() => marketCurrency('constructor')).toThrow();
  });
});
