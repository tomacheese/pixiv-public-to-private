import config from '@book000/eslint-config'

export default [
  ...config,
  {
    // The shared config only looks at the root tsconfig.json, which excludes these files.
    files: ['test/**/*.ts', 'vitest.config.mts'],
    languageOptions: {
      parserOptions: { project: ['test/tsconfig.json'] },
    },
  },
]
