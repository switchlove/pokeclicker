// Shared Playwright configuration for all ACSRQ test suites.
// Each suite's playwright.config.js spreads this and adds testDir:
//
//   const { defineConfig } = require('@playwright/test');
//   const base = require('../../acsrq-shared/playwright.config.base');
//   module.exports = defineConfig({ ...base, testDir: './tests' });
//
// Prerequisite: run `npm start` in the pokeclicker repo
// (c:\Users\Switch\Documents\GitHub\pokeclicker) and wait for it to be serving
// on http://localhost:3000/ before running any suite. `npm start` runs a
// long-running gulp/webpack dev build with no fast "ready" signal, so it is
// intentionally NOT auto-started here via `webServer`.
module.exports = {
    fullyParallel: false,
    workers: 1,
    // 1 retry lets Playwright recover from transient Chrome crashes (the
    // browser sometimes dies between spec files, failing the next beforeAll
    // with "Target page, context or browser has been closed"). A genuine test
    // failure will fail on the retry too, so no flakiness is hidden.
    retries: 1,
    timeout: 120000,
    reporter: [['html', { open: 'never' }], ['list']],
    outputDir: 'test-results',
    use: {
        baseURL: 'http://localhost:3000',
        headless: true,
        screenshot: 'only-on-failure',
        trace: 'retain-on-failure',
    },
};
