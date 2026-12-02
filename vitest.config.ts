import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    // The DSP, session, baseline and persistence layers are pure modules, so
    // they run in Node. Anything that needs Web Audio is measured by the browser
    // harness instead; jsdom does not implement AudioWorklet either.
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
})
