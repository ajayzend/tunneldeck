import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import jsxA11y from 'eslint-plugin-jsx-a11y'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {ignores: ['dist', 'wailsjs', 'coverage', 'playwright-report', 'test-results']},
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended, jsxA11y.flatConfigs.recommended],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', {allowConstantExport: true}],
      '@typescript-eslint/no-unused-vars': ['error', {argsIgnorePattern: '^_'}],
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-non-null-assertion': 'error',
      'no-console': ['warn', {allow: ['warn', 'error']}],
      // Legitimate "sync to an external system" effects (fetch-on-mount,
      // reset form state when a dialog's `open`/`editing` props change,
      // a delayed-flag timer) all set state synchronously in the first
      // effect tick by design — that's not the footgun this rule targets.
      'react-hooks/set-state-in-effect': 'off',
    },
  },
  {
    // Type-aware rules (e.g. no-floating-promises) need real type
    // information, so they're scoped to app source under tsconfig.json's
    // project (root-level *.config.ts files aren't part of that project).
    extends: [...tseslint.configs.recommendedTypeChecked],
    files: ['src/**/*.{ts,tsx}'],
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
    rules: {
      '@typescript-eslint/no-floating-promises': 'error',
      // Implementing an async interface (e.g. BackendAdapter) legitimately
      // yields methods with no internal `await` — that's not a bug.
      '@typescript-eslint/require-await': 'off',
    },
  },
  {
    files: ['**/*.test.{ts,tsx}', 'src/test/**/*.{ts,tsx}', 'tests-e2e/**/*.ts'],
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
    },
  },
)
