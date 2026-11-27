import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import sonarjs from "eslint-plugin-sonarjs";
import globals from "globals";

export default tseslint.config(
  {
    ignores: [
      "dist/**",
      "backend/**",
      "frontend/dist/**",
      "frontend/node_modules/**",
      "node_modules/**",
      ".trunk/**",
      "playwright-report/**",
      "test-results/**",
      "**/*.d.ts",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  sonarjs.configs.recommended,
  {
    files: ["frontend/src/**/*.{ts,tsx}"],
    languageOptions: {
      globals: {
        ...globals.browser,
        ...globals.es2022,
      },
    },
    plugins: {
      "react-hooks": reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "sonarjs/cognitive-complexity": ["error", 15],
      "sonarjs/no-duplicate-string": ["error", { threshold: 3 }],
      "sonarjs/prefer-read-only-props": "error",
      "sonarjs/no-nested-conditional": "error",
      "sonarjs/nested-control-flow": ["error", { maximumNestingLevel: 3 }],
      "sonarjs/no-inconsistent-returns": "error",
      "sonarjs/elseif-without-else": "error",
      "sonarjs/no-wildcard-import": "error",
    },
  },
  {
    files: [
      "frontend/src/**/*.test.{ts,tsx}",
      "tests/**/*.ts",
      "playwright.config.ts",
      "**/*.spec.ts",
    ],
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
        ...globals.es2022,
      },
    },
  },
);
