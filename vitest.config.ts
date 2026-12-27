import { availableParallelism } from 'node:os';
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import { availableParallelism } from 'node:os';
import path from 'path';

export default defineConfig({
  envDir: false,
  optimizeDeps: { noDiscovery: true },
  plugins: [react()],
  test: {
    globals: true,
    maxWorkers: availableParallelism() > 12 ? 12 : undefined,
    environment: 'node',
    pool: 'threads',
    maxWorkers: Math.min(8, Math.max(1, availableParallelism() - 1)),
    setupFiles: ['./src/test/setup.ts'],
    projects: [
      {
        extends: true,
        test: {
          name: 'node',
          include: ['{src,lib,server}/**/*.{test,spec}.ts'],
          globalSetup: ['./src/test/pgliteSetup.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: 'tsx',
          include: ['{src,lib}/**/*.{test,spec}.tsx'],
          pool: 'vmForks',
          sequence: { groupOrder: 1 },
        },
      },
    ],
    exclude: ['node_modules', 'dist', 'dist-inline', 'scripts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov', 'html'],
      include: [
        'src/data/builders/**',
        'src/data/schema/**',
        'src/utils/**',
        'src/schema/**',
        'src/hooks/**',
        'src/features/dev/forms/rhf/**',
      ],
      exclude: [
        '**/*.d.ts',
        '**/index.ts',
        '**/*.test.{ts,tsx}',
        '**/types.ts',
      ],
    },
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
      '@data': path.resolve(__dirname, './data'),
      '@content': path.resolve(__dirname, './content'),
      '@auth': path.resolve(__dirname, './lib/auth/authOptions.ts'),
      '@server': path.resolve(__dirname, './lib'),
      'server-only': path.resolve(__dirname, './src/test/server-only.ts'),
    },
  },
});
