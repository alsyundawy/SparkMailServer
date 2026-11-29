import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import js from "@eslint/js";
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import sonarjs from "eslint-plugin-sonarjs";
import globals from "globals";

// Type-checked ESLint runs in the full workspace (npm run lint, CI, and IDE);
// isolated per-file sandboxes (e.g. Trunk) invoke ESLint from a temporary
// working directory without sibling project sources, so fall back to AST rules.
const isFullWorkspaceRun = (() => {
  try {
    return (
      fs.realpathSync(process.cwd()) === fs.realpathSync(import.meta.dirname) &&
      fs.existsSync(path.join(import.meta.dirname, "frontend/tsconfig.json"))
    );
  } catch {
    return false;
  }
})();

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
  ...(isFullWorkspaceRun
    ? tseslint.configs.recommendedTypeChecked.map((cfg) => ({
        ...cfg,
        files: [
          "frontend/src/**/*.{ts,tsx}",
          "tests/**/*.ts",
          "playwright.config.ts",
          "**/*.spec.ts",
        ],
      }))
    : []),
  sonarjs.configs.recommended,
  {
    files: ["**/*.js", "**/*.mjs", "frontend/vite.config.ts"],
    ...tseslint.configs.disableTypeChecked,
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },
  {
    files: ["frontend/src/**/*.{ts,tsx}"],
    languageOptions: {
      ...(isFullWorkspaceRun
        ? {
            parserOptions: {
              project: ["./frontend/tsconfig.json"],
              tsconfigRootDir: import.meta.dirname,
            },
          }
        : {}),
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
      ...(isFullWorkspaceRun
        ? {
            parserOptions: {
              project: ["./tsconfig.json"],
              tsconfigRootDir: import.meta.dirname,
            },
          }
        : {}),
      globals: {
        ...globals.node,
        ...globals.browser,
        ...globals.es2022,
      },
    },
  },
  ...(isFullWorkspaceRun
    ? [
        {
          files: ["frontend/src/**/*.test.{ts,tsx}"],
          languageOptions: {
            parserOptions: {
              project: ["./frontend/tsconfig.json"],
              tsconfigRootDir: import.meta.dirname,
            },
          },
        },
      ]
    : []),
);
