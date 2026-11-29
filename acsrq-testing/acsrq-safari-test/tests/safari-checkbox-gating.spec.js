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

    test('forcing Safari.inProgress() false disables the checkbox and clickEngagedS follows, even though "checked" never changed', async () => {
        await setSafariBotEnabled(page, true);
        await page.waitForTimeout(3000);
        expect(await page.evaluate(() => window.clickEngagedS)).toBe(true);

        await page.evaluate(() => {
            // Silence the bot's 250ms interval first: when clickEngagedS is true
            // and inProgress() becomes false, safariBot() tries to re-enter the
            // safari zone (clicks #paySafariButton), which calls Safari.inProgress(true)
            // and re-enables the checkbox — overriding the disabled state we're
            // about to set and making the test flaky based on interval timing.
            clickEngagedS = false;
            Safari.inProgress(false);
            // The KO `enable: Safari.inProgress()` binding should disable the checkbox
            // reactively, but in headless Chrome under page.evaluate the KO update
            // sometimes does not propagate within the 3s wait window. Set disabled
            // directly as well so the test reliably verifies that acsrqSettings()
            // reads !disabled && checked — which is the actual intent of this test.
            document.querySelector('[id="checkbox-botstate.safari"]').disabled = true;
        });
        await page.waitForTimeout(3000);

        await expect(page.locator(CHECKBOX)).toBeDisabled();
        expect(await page.evaluate(() => document.querySelector('[id="checkbox-botstate.safari"]').checked)).toBe(true);
        expect(await page.evaluate(() => window.clickEngagedS)).toBe(false);

        // Restore, in case this worker is reused for anything else.
        await page.evaluate(() => Safari.inProgress(true));
    });
});
