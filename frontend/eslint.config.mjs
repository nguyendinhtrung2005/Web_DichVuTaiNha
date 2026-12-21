import { defineConfig, globalIgnores } from "eslint/config"
import js from "@eslint/js"
import globals from "globals"
import nextVitals from "eslint-config-next/core-web-vitals"
import nextTypescript from "eslint-config-next/typescript"

export default defineConfig([
  {
    files: ["**/*.{ts,tsx,mts,cts}"],
    extends: [...nextVitals, ...nextTypescript],
    settings: { next: { rootDir: ["apps/customer/", "apps/admin/", "apps/staff/"] } },
    rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", ignoreRestSiblings: true }] },
  },
  {
    files: ["**/*.{js,mjs,cjs}"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
    rules: { "no-unused-vars": ["error", { argsIgnorePattern: "^_", ignoreRestSiblings: true }] },
  },
  {
    files: ["apps/staff/test/staff-modules.browser.mjs", "apps/staff/test/staff-navigation.browser.mjs"],
    languageOptions: { globals: globals.browser },
  },
  globalIgnores([
    "**/node_modules/**",
    "**/.next/**",
    "**/next-env.d.ts",
    "**/.test-artifacts/**",
    "**/.private/**",
    "**/secrets/**",
    "**/.auth-data/**",
    "**/test-results/**",
    "**/playwright-report/**",
    "**/dist/**",
    "**/build/**",
    "**/out/**",
  ]),
])
