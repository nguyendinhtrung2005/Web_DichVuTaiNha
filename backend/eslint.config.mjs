import { defineConfig, globalIgnores } from "eslint/config"
import js from "@eslint/js"
import globals from "globals"

export default defineConfig([
  {
    files: ["**/*.{js,mjs,cjs}"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
    // Express error handlers retain four arguments; rest siblings redact fields.
    rules: { "no-unused-vars": ["error", { argsIgnorePattern: "^_", ignoreRestSiblings: true }] },
  },
  globalIgnores(["**/node_modules/**", "**/.test-artifacts/**", "**/coverage/**", "**/.private/**", "**/secrets/**", "**/.auth-data/**"]),
])
