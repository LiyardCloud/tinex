import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

// v2 bans (TNX-85, CLAUDE.md «Component catalog»). Screens build on components/ui and components/tinex only.
const RAW_ELEMENTS = [
  {
    selector: "JSXOpeningElement[name.name=/^(button|select|textarea)$/]",
    message: "Use Button / Select / Textarea from components/ui instead of a raw element.",
  },
  {
    selector: "JSXOpeningElement[name.name='input']:not(:has(JSXAttribute[name.name='type'][value.value='hidden']))",
    message: "Use Input / NumberField / Checkbox from components/ui instead of a raw <input>.",
  },
];
const INTL_FORMATTERS = [
  {
    selector: "MemberExpression[object.name='Intl'][property.name=/^(NumberFormat|DateTimeFormat)$/]",
    message: "Format money and numbers with useFormat() (lib/prefs.tsx) and dates with dateFmt (lib/date-format.ts).",
  },
];
const NATIVE_DIALOGS = ["alert", "confirm", "prompt"];

// Screens not yet ported to v2: raw elements only warn there. Each port epic removes its
// screen from this list; TNX-101 deletes the list. New files are never added to it.
const LEGACY_SCREENS = [
  "app/accounts/[[]id]/page.tsx",
  "app/accounts/page.tsx",
  "app/analytics/page.tsx",
  "app/auth/page.tsx",
  "app/budgets/page.tsx",
  "app/categories/page.tsx",
  "app/import/page.tsx",
  "app/import/preview/page.tsx",
  "app/import/qif/page.tsx",
  "app/import/qif/preview/page.tsx",
  "app/scheduled/page.tsx",
  "app/settings/page.tsx",
  "app/tags/page.tsx",
  "app/transactions/[[]id]/page.tsx",
  "app/transactions/category/[[]id]/page.tsx",
  "app/analytics/transfers/page.tsx",
  "app/wishlists/[[]id]/page.tsx",
  "app/wishlists/page.tsx",
];

// Data goes through hooks/data (TanStack Query) only: no repository imports in screens and components.
const REPOSITORY_IMPORTS = {
  patterns: [
    {
      group: ["@/core/repositories/*", "**/core/repositories/*"],
      message: "Read and write data through the query / mutation hooks in hooks/data, not repositories.",
    },
  ],
};

// Screens that still import repositories directly (before TNX-88). Each port epic moves its screen to
// hooks/data and removes it from this list; new files are never added to it.
const LEGACY_REPOSITORY_IMPORTS = [
  "app/accounts/[[]id]/page.tsx",
  "app/accounts/page.tsx",
  "app/analytics/page.tsx",
  "app/analytics/transfers/page.tsx",
  "app/budgets/page.tsx",
  "app/categories/page.tsx",
  "app/dashboard/page.tsx",
  "app/import/preview/page.tsx",
  "app/import/qif/page.tsx",
  "app/import/qif/preview/page.tsx",
  "app/scheduled/page.tsx",
  "app/settings/page.tsx",
  "app/tags/page.tsx",
  "app/transactions/[[]id]/page.tsx",
  "app/transactions/category/[[]id]/page.tsx",
  "app/transactions/page.tsx",
  "app/wishlists/[[]id]/page.tsx",
  "app/wishlists/page.tsx",
];

const eslintConfig = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    rules: {
      "react/no-unescaped-entities": "off",
      "no-console": ["warn", { allow: ["warn", "error", "info"] }],
    },
  },
  {
    // Legacy layers were never linted by `next lint` (it only covered app/ and components/).
    // They are rewritten by the port epics (TNX-88 data layer, TNX-101 cleanup); until then
    // `any` only warns here instead of failing the lint.
    files: ["core/**", "modules/**", "shared/**"],
    rules: {
      "@typescript-eslint/no-explicit-any": "warn",
    },
  },
  {
    // pdf-parse is CommonJS and must be loaded with require() (see CLAUDE.md, Common Pitfalls).
    files: ["shared/services/trusteeParser.ts", "shared/services/privatParser.ts", "jest.config.js"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
  {
    rules: {
      "no-restricted-globals": ["error", ...NATIVE_DIALOGS.map((name) => ({ name, message: "Use useConfirm() or a toast (components/tinex/confirm-dialog.tsx, components/ui/toast.tsx)." }))],
      "no-restricted-properties": [
        "error",
        ...NATIVE_DIALOGS.map((property) => ({ object: "window", property, message: "Use useConfirm() or a toast instead of a native dialog." })),
      ],
    },
  },
  {
    files: ["app/**", "components/**", "lib/**", "hooks/**"],
    rules: {
      "no-restricted-syntax": ["error", ...RAW_ELEMENTS, ...INTL_FORMATTERS],
      "no-restricted-imports": [
        "warn",
        { patterns: [{ group: ["@/shared/components/*"], message: "Legacy UI (removed in TNX-101): use components/ui or components/tinex." }] },
      ],
    },
  },
  {
    files: ["app/**", "components/**", "lib/**"],
    ignores: ["app/_providers/**"],
    rules: { "@typescript-eslint/no-restricted-imports": ["error", REPOSITORY_IMPORTS] },
  },
  {
    files: LEGACY_REPOSITORY_IMPORTS,
    rules: { "@typescript-eslint/no-restricted-imports": ["warn", REPOSITORY_IMPORTS] },
  },
  {
    // The kit and the Tinex parts are where raw elements live.
    files: ["components/ui/**", "components/tinex/**"],
    rules: { "no-restricted-syntax": ["error", ...INTL_FORMATTERS] },
  },
  {
    // The only places that create Intl formatters.
    files: ["lib/prefs.tsx", "lib/date-format.ts"],
    rules: { "no-restricted-syntax": ["error", ...RAW_ELEMENTS] },
  },
  {
    files: LEGACY_SCREENS,
    rules: {
      "no-restricted-syntax": ["warn", ...RAW_ELEMENTS, ...INTL_FORMATTERS],
    },
  },
  {
    // Legacy layers (modules/, shared/) are replaced by the port epics; the bans only warn there.
    files: ["modules/**", "shared/**"],
    rules: {
      "no-restricted-syntax": ["warn", ...RAW_ELEMENTS, ...INTL_FORMATTERS],
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "coverage/**",
      "next-env.d.ts",
      "prototype/**",
      "tmp/**",
      "public/sw.js",
      "test-*.js",
    ],
  },
];

export default eslintConfig;
