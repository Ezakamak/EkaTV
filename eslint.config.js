'use strict';
const es5Globals = {};
['window', 'document', 'navigator', 'location', 'screen', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval',
  'XMLHttpRequest', 'Image', 'localStorage', 'EKA'].forEach((k) => { es5Globals[k] = 'readonly'; });
const nodeGlobals = {};
['require', 'module', 'process', 'console', '__dirname', 'Buffer', 'URL', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'window', 'document']
  .forEach((k) => { nodeGlobals[k] = 'readonly'; });

const rules = {
  'no-undef': 'error', 'no-unused-vars': ['error', { args: 'none', caughtErrors: 'none' }], 'no-redeclare': ['error', { builtinGlobals: false }],
  'no-dupe-keys': 'error', 'no-unreachable': 'error', 'no-fallthrough': 'error', eqeqeq: ['error', 'smart'],
  'no-implicit-globals': 'off', 'no-eval': 'error', 'no-new-func': 'error', 'no-shadow': 'error'
};

module.exports = [
  { ignores: ['dist/**', 'node_modules/**', 'test-results/**'] },
  { files: ['packages/**/*.js', 'apps/**/*.js'], languageOptions: { ecmaVersion: 5, sourceType: 'script', globals: es5Globals }, rules },
  { files: ['tools/**/*.js', 'tests/**/*.js', 'eslint.config.js'], languageOptions: { ecmaVersion: 2022, sourceType: 'commonjs', globals: nodeGlobals }, rules }
];
