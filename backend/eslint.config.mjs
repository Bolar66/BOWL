import js from '@eslint/js';
import globals from 'globals';
import security from 'eslint-plugin-security';
import tseslint from 'typescript-eslint';

// Same base as in the frontend (typescript-eslint) plus security rules (eslint-plugin-security)
export default tseslint.config(
  { ignores: ['dist', 'migrations', 'coverage'] },
  {
    files: ['**/*.ts'],
    extends: [js.configs.recommended, ...tseslint.configs.recommended, security.configs.recommended],
    languageOptions: { globals: globals.node },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      // Warns about every obj[key] lookup. The keys in this code are numbers (user id, index) or constants
      // checked beforehand (e.g. the feedback type against a Set), so the rule is only noise.
      'security/detect-object-injection': 'off',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }],
    },
  },
  {
    // Tests read socket messages whose shape is checked with expect; in production code any is not allowed
    files: ['tests/**/*.ts'],
    rules: { '@typescript-eslint/no-explicit-any': 'off' },
  },
);
