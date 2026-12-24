// Smoke tests for the desktop shell: npm run test:desktop from the repository root.
// They launch the real Electron app on the staged build (made once, in tests/stage.cjs).
const {defineConfig} = require('@playwright/test');
module.exports = defineConfig({
  testDir: './tests',
  testMatch: '*.spec.cjs',
  globalSetup: require.resolve('./tests/stage.cjs'),
  timeout: 90000,
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['list']] : 'list',
  use: {trace: 'retain-on-failure'},
});
