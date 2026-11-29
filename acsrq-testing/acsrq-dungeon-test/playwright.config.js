const { defineConfig } = require('@playwright/test');
const base = require('../acsrq-shared/playwright.config.base');
module.exports = defineConfig({
    ...base,
    testDir: './tests',
    // pokeclicker has its own real-world-date "new day" rollover check that
    // can destabilize an in-flight page.evaluate() ("Execution context was
    // destroyed, most likely because of a navigation") if a run happens to
    // be active exactly when the system clock crosses midnight - observed
    // directly via the page snapshot showing an "It's a new day!" toast at
    // the moment of the failure. One retry absorbs that without masking real
    // failures (a genuine logic bug fails identically on retry too).
    retries: 1,
});
