const { defineConfig } = require('@playwright/test');
const base = require('../acsrq-shared/playwright.config.base');
module.exports = defineConfig({
    ...base,
    testDir: './tests',
    // Several specs in this suite reload the page (reloadAndContinue) to
    // verify localStorage round-trips, which races the same live-reload /
    // new-day-rollover hazards as acsrq-dungeon-test. One retry absorbs that
    // without masking real failures (a genuine logic bug fails identically
    // on retry too).
    retries: 1,
});
