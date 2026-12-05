# Tinex prototype

UI/UX prototype of the Tinex rework on [coss ui](https://coss.com/ui). The screens are agreed and edited here, not in the product. Once signed off, the prototype is the reference for the rework (Kaneo epic TNX-26).

- Separate app: Next.js 15, React 19, Tailwind CSS v4, coss ui (Base UI).
- **No Firebase, no network.** Data is mock data seeded on first load and kept in `localStorage`.
- No imports from the product code (`lib/firebase.ts`, `core/`, `modules/`, `shared/`).

## Run

```bash
cd prototype
npm install
npm run dev        # http://localhost:3100
```

To open it on your phone over Wi-Fi:

```bash
npm run dev:lan    # then open http://<your-mac-ip>:3100 on the phone
```

To find the Mac's IP, run `ipconfig getifaddr en0`.

Other scripts: `npm run build`, `npm run lint`, `npm run type-check`.

## Structure

```
src/
  app/                  one folder per section (dashboard, transactions, accounts, …)
  components/ui/        coss ui components (added with the shadcn CLI, keep them unmodified)
  components/shell/     app shell: desktop sidebar, mobile bottom bar, "More" sheet
  components/…          prototype components
  lib/mock/             types, deterministic seed, store (CRUD + localStorage)
  lib/prefs.tsx         theme, base currency, number format, money/date formatter
  lib/rates.ts          fixed mock exchange rates
  lib/i18n.ts           all UI strings (English)
```

## Mock data

- 5 accounts (UAH, USD, EUR), about 135 transactions over 3 months, transfers with an exchange rate and fees, budgets, wishlists and scheduled payments.
- The seed is deterministic, and dates are relative to the day of the first load.
- One transaction is dated in the future. It must not count in the current balance.
- **Settings → Reset to demo data** restores the seed.
- Storage keys: `tinex-proto:data` (mock data) and `tinex-proto:prefs` (theme, base currency, number format).

## Adding coss components

```bash
npx shadcn@latest add @coss/<component>
```
