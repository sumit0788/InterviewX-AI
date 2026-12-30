import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";

const eslintConfig = defineConfig([
  ...nextVitals,
  // Catches misspelled and leftover names, which a type checker would otherwise find.
  { rules: { "no-undef": "error", "no-unused-vars": ["warn", { args: "none", caughtErrors: "none" }] } },
  // Reference solutions run where these two classes already exist.
  { files: ["content/coding/**"], languageOptions: { globals: { ListNode: "readonly", TreeNode: "readonly" } } },
  globalIgnores([
    ".next/**",
    "out/**",
    "build/**",
    // Vendored browser assets:
    "public/**",
  ]),
]);

export default eslintConfig;
