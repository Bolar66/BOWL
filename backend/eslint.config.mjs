import js from '@eslint/js';
import globals from 'globals';
import security from 'eslint-plugin-security';
import tseslint from 'typescript-eslint';

// Sama perusta kuin frontendissä (typescript-eslint) sekä tietoturvasäännöt (eslint-plugin-security)
export default tseslint.config(
  { ignores: ['dist', 'migrations', 'coverage'] },
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended, security.configs.recommended],
    languageOptions: { globals: globals.node },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // Hälyttää jokaisesta obj[key]-hausta. Koodissa avaimet ovat numeroita (käyttäjä-id, indeksi) tai
      // ennalta tarkistettuja vakioita (esim. palautteen tyyppi Set-listasta), joten sääntö on pelkkää kohinaa.
      'security/detect-object-injection': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
  {
    // Testit lukevat socket-viestejä, joiden rakenne tarkistetaan expect-väitteillä; tuotantokoodissa any on kielletty
    files: ['tests/**/*.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
);
