import { ratesSource } from '../src/rates';
import { getFallbackRates } from '@/shared/services/currencyService';

describe('ratesSource', () => {
  it('reads the app endpoint and caches it', async () => {
    const fetcher = jest.fn(async () => new Response(JSON.stringify({ success: true, rates: { USD: 1, UAH: 41 } })));
    const rates = ratesSource({ TINEX_RATES_URL: 'https://app.test/api/currency' }, fetcher as unknown as typeof fetch);
    expect(await rates()).toMatchObject({ rates: { USD: 1, UAH: 41 }, source: 'live' });
    await rates();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it('gives up on a hanging endpoint and answers with the fallback table', async () => {
    const hang = ((_url: string, init?: RequestInit) =>
      new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(init.signal?.reason)))) as typeof fetch;
    const rates = ratesSource({ TINEX_RATES_URL: 'https://app.test/api/currency' }, hang, 50);
    expect(await rates()).toMatchObject({ rates: getFallbackRates(), source: 'fallback' });
  });
});
