const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { enterSafariZone, enableSafariBotAndReopen, setSafariOptNone } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

test.describe('Safari bot movement health-check', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSafariZone(page);
        // The shared save has 100%-completed the safari shiny dex, so the default
        // 'safariOptSC' stop condition fires within one bot tick of being enabled
        // (before the 3s poll window in enableSafariBotAndReopen closes). Switch
        // to 'safariOptN' first so the bot stays active once enabled.
        await setSafariOptNone(page);
        await enableSafariBotAndReopen(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('player walks (Safari.steps increases) over several ticks with no console errors', async () => {
        errors.length = 0;
        const stepsBefore = await page.evaluate(() => Safari.steps);

        await page.waitForTimeout(3000); // ~12 ticks of the bot's own 250ms interval

        const stepsAfter = await page.evaluate(() => Safari.steps);
        expect(stepsAfter).toBeGreaterThan(stepsBefore);
        expect(errors).toEqual([]);
    });
});
