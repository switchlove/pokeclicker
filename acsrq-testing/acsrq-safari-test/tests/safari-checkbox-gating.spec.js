const { test, expect } = require('../../acsrq-shared/test');
const { enterSafariZone, setSafariBotEnabled, setSafariOptNone } = require('./_helpers');

const CHECKBOX = '[id="checkbox-botstate.safari"]';

test.describe.configure({ mode: 'serial' });

test.describe('Safari bot enable/disable checkbox gating', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await enterSafariZone(page);
        // The shared save has 100%-completed the safari shiny dex. With the
        // default 'safariOptSC' the bot stops itself within one tick of being
        // enabled (before the 3s wait in the tests below). Pre-set the opt to
        // 'safariOptN' so the bot stays active when tests check the box.
        await setSafariOptNone(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('checking the box sets clickEngagedS to true within ~3s', async () => {
        await setSafariBotEnabled(page, true);
        await page.waitForTimeout(3000);
        expect(await page.evaluate(() => window.clickEngagedS)).toBe(true);
    });

    test('unchecking the box sets clickEngagedS back to false within ~3s', async () => {
        await setSafariBotEnabled(page, false);
        await page.waitForTimeout(3000);
        expect(await page.evaluate(() => window.clickEngagedS)).toBe(false);
    });

    test('a checked box stays enabled when the run ends, so the bot keeps going and can pay for the next run', async () => {
        await setSafariBotEnabled(page, true);
        await page.waitForTimeout(3000);
        expect(await page.evaluate(() => window.clickEngagedS)).toBe(true);

        await page.evaluate(() => {
            // Stop the bot's own interval so it can't pay for a new run (which
            // would flip inProgress back to true) while we check the gating.
            clearInterval(safariBot.interval);
            Safari.inProgress(false);
        });
        await page.waitForTimeout(3000);

        await expect(page.locator(CHECKBOX)).toBeEnabled();
        expect(await page.evaluate(() => window.clickEngagedS)).toBe(true);

        await page.evaluate(() => {
            Safari.inProgress(true);
            safariBot.interval = setInterval(safariBot, 250);
        });
    });

    test('an unchecked box is disabled while no run is in progress, and clickEngagedS stays false', async () => {
        await setSafariBotEnabled(page, false);
        await page.waitForTimeout(3000);
        await page.evaluate(() => Safari.inProgress(false));

        await expect(page.locator(CHECKBOX)).toBeDisabled();
        await page.waitForTimeout(3000);
        expect(await page.evaluate(() => window.clickEngagedS)).toBe(false);

        // Restore, in case this worker is reused for anything else.
        await page.evaluate(() => Safari.inProgress(true));
    });
});
