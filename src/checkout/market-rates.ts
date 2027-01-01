// Direct multipliers: one unit of the source buys this many target units.
// Initial snapshot from https://bank.gov.ua/NBUStatService/v1/statdirectory/exchange?date=20270101&json
// Replace the complete snapshot in MARKET_RATES_JSON on Render to update all
// storefronts, quotes and XML feeds in one deployment. No automatic refresh.
const defaults = {
  UAH: { USD: '0.022044397416', EUR: '0.020816116670', PLN: '0.092472720547' },
  USD: { EUR: '0.944281500509', PLN: '4.194840022193' },
  EUR: { USD: '1.059006238564', PLN: '4.442361753283' },
  PLN: { USD: '0.238388113661', EUR: '0.225105485671' },
};

export type SourceCurrency = keyof typeof defaults;
export type SaleCurrency = keyof typeof defaults.UAH;
type Snapshot = Record<SourceCurrency, Partial<Record<SaleCurrency, string>>>;

export function readMarketRates(json?: string): Snapshot {
  if (json === undefined) return defaults;
  const input = JSON.parse(json);
  for (const [source, pairs] of Object.entries(defaults)) {
    for (const target of Object.keys(pairs)) {
      const value = input?.[source]?.[target];
      if (
        typeof value !== 'string' ||
        !/^\d{1,6}(\.\d{1,12})?$/.test(value) ||
        Number(value) <= 0
      )
        throw new Error(
          'Invalid or missing MARKET_RATES_JSON pair ' + source + '/' + target,
        );
    }
  }
  return Object.fromEntries(
    Object.keys(defaults).map((key) => [key, input[key]]),
  ) as Snapshot;
}

export const rates = readMarketRates(process.env.MARKET_RATES_JSON);
