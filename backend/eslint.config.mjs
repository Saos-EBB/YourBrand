// @ts-check
import eslint from '@eslint/js';
import eslintPluginPrettierRecommended from 'eslint-plugin-prettier/recommended';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  {
    ignores: ['eslint.config.mjs'],
  },
  eslint.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  eslintPluginPrettierRecommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.jest,
      },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      // Echte Fehlerquellen: bleiben aktiv (derzeit 0 Treffer).
      '@typescript-eslint/no-floating-promises': 'warn',
      // no-unsafe-*: fast alle Treffer stammen aus untypisierten Ergebnissen von
      // dataSource.query()/Roh-SQL, Redis- und JSON-Antworten (alles `any`). Das
      // Projekt validiert diese Daten an den Raendern (DTOs/class-validator), die
      // Regeln erzeugen hier fast nur Rauschen und verdecken echte Warnungen.
      // Als Warnung sichtbar, aber ohne Build/CI zu blockieren.
      '@typescript-eslint/no-unsafe-argument': 'warn',
      '@typescript-eslint/no-unsafe-assignment': 'warn',
      '@typescript-eslint/no-unsafe-call': 'warn',
      '@typescript-eslint/no-unsafe-member-access': 'warn',
      '@typescript-eslint/no-unsafe-return': 'warn',
      // Vergleich Enum-Spalte <-> String-Literal (TypeORM/Roh-SQL liefert Strings);
      // reine Typ-Hygiene, kein Laufzeitrisiko.
      '@typescript-eslint/no-unsafe-enum-comparison': 'warn',
      // Konvention "_name" = bewusst unbenutzt (Interface-Signaturen, Handler);
      // ignoreRestSiblings fuer das Muster `const { secret, ...rest } = obj`
      // (Felder gezielt aus der Antwort entfernen).
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
          ignoreRestSiblings: true,
        },
      ],
      "prettier/prettier": ["error", { endOfLine: "auto" }],
    },
  },
  {
    // Tests: Mocks (jest.fn(), as-any-Stubs) sind absichtlich untypisiert,
    // jest-Mocks sind oft `async` ohne await, und expect(obj.method) ist das
    // uebliche Muster. Typ-Strenge bringt hier nur Rauschen.
    files: ['**/*.spec.ts', 'test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-unsafe-argument': 'off',
      '@typescript-eslint/no-unsafe-assignment': 'off',
      '@typescript-eslint/no-unsafe-call': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
      '@typescript-eslint/no-unsafe-return': 'off',
      '@typescript-eslint/require-await': 'off',
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/no-require-imports': 'off',
    },
  },
);
