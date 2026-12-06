/// <reference types="vitest" />
import path from 'path'
import { defineConfig } from 'vitest/config'
import type { TestModule } from 'vitest/node'
import type { Reporter } from 'vitest/reporters'

const root = import.meta.dirname
const APP_NAME = path.basename(root)

function pickReporter(): Reporter | 'dot' | 'verbose' {
  if (process.env.MINIMAL === '1') {
    return new CompactReporter()
  }
  if (process.env.VERBOSE === '1') {
    return 'verbose'
  }
  return 'dot'
}

export default defineConfig({
  cacheDir: `/tmp/${APP_NAME}`,
  resolve: {
    alias: {
      src: path.resolve(root, 'src'),
    },
  },
  test: {
    passWithNoTests: true,
    environment: 'node',
    // E2E=1 runs the slow render suites (`npm run test:e2e`) instead of the unit tests.
    include: process.env.E2E === '1' ? ['src/**/*.e2e.ts'] : ['src/**/*.test.ts', 'bin/**/*.test.ts', 'test/**/*.test.ts'],
    // Typecheck-heavy unit tests (fix/plan, lint) can exceed 5s when vitest threads contend (CI).
    testTimeout: process.env.E2E === '1' ? 120_000 : 15_000,
    maxConcurrency: process.env.E2E === '1' ? 8 : undefined,
    globalSetup: process.env.E2E === '1' ? ['src/test/e2eGlobalSetup.ts'] : undefined,
    exclude: ['node_modules', 'dist', 'src/test/**'],
    setupFiles: ['src/test/setup.test.ts'],
    reporters: [pickReporter()],
    logHeapUsage: false,
    disableConsoleIntercept: true,
    onStackTrace: () => false,
    pool: 'threads',
    coverage: { enabled: false },
    typecheck: { enabled: false },
  },
})

class CompactReporter implements Reporter {
  onTestRunEnd(testModules: ReadonlyArray<TestModule>) {
    let totalTests = 0
    let failedTests = 0
    for (const module of testModules) {
      for (const test of module.children.allTests()) {
        totalTests++
        const result = test.result()
        if (result.state === 'failed') {
          failedTests++
          console.log(`❌ ${test.name}`)
          const err = result.errors?.[0]
          if (err) {
            console.log(`  ${err.message.split('\n')[0]}`)
          }
        }
      }
    }
    console.log(`\n${failedTests > 0 ? '❌' : '✅'} ${totalTests - failedTests} passed, ${failedTests} failed`)
  }
}
