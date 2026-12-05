import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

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
