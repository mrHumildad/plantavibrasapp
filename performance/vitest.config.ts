import { defineConfig } from 'vitest/config'

// The performance web app's pure modules (shower code, signup), in Node.
export default defineConfig({
  test: {
    environment: 'node',
    include: ['performance/src/**/*.test.ts'],
  },
})
