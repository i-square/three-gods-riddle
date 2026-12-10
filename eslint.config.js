import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import { defineConfig, globalIgnores } from 'eslint/config'
import tseslint from 'typescript-eslint'

export default defineConfig([
  globalIgnores([
    '**/dist/**',
    '**/node_modules/**',
    '**/coverage/**',
    // 旧实现，切换完成后删除
    'app/**',
    'frontend/**',
    'tests/**',
  ]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    files: ['apps/server/src/**/*.ts', 'apps/server/test/**/*.ts', 'scripts/**/*.ts'],
    languageOptions: {
      globals: { ...globals.node, ...globals.es2023 },
    },
  },
  {
    files: ['packages/*/src/**/*.ts'],
    languageOptions: {
      globals: { ...globals.es2023 },
    },
  },
  {
    files: ['apps/web/src/**/*.{ts,tsx}'],
    extends: [reactHooks.configs.flat['recommended-latest'], reactRefresh.configs.vite],
    languageOptions: {
      globals: { ...globals.browser, ...globals.es2023 },
    },
    rules: {
      // 依赖方向：客户端不得依赖服务端代码或 Node 内建模块
      'no-restricted-imports': [
        'error',
        {
          patterns: [
            {
              group: ['node:*', '**/apps/server/**'],
              message: 'Web 客户端只能依赖 @three-gods/* 包，不得引入服务端代码或 Node 内建模块。',
            },
          ],
        },
      ],
    },
  },
  {
    // React Three Fiber 靠在 useFrame 里逐帧改写 Three.js 对象来驱动动画，
    // 这与 React Compiler 的"不可变"假设天然冲突。3D 层不经过编译器，只关掉这一条。
    files: ['apps/web/src/three/**/*.{ts,tsx}'],
    rules: {
      'react-hooks/immutability': 'off',
    },
  },
  {
    files: ['**/*.test.{ts,tsx}', '**/test/**/*.ts'],
    rules: {
      '@typescript-eslint/no-non-null-assertion': 'off',
    },
  },
  {
    files: ['**/*.{js,mjs}'],
    languageOptions: {
      globals: { ...globals.node, ...globals.browser },
    },
  },
  {
    ignores: ['**/*.js', '**/*.mjs'],
    rules: {},
  },
])
