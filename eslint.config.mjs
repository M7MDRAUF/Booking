import js from '@eslint/js'
import typed from './tools/lint/base.mjs'
export default [
  {
    ignores: [
      'node_modules/**',
      'out/**',
      '.next/**',
      'coverage/**',
      'tools/**',
      'test-results/**',
      '.venv/**',
    ],
  },
  js.configs.recommended,
  ...typed,
]
