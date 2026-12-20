const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { enterSrTown, setSrBotEnabled } = require('./_helpers');

const CHECKBOX = '[id="checkbox-botstate.sr"]';

test.describe.configure({ mode: 'serial' });

// srBot's checkbox (acsrq-ui.js: acsrqInfo.Checkbox('botstate.sr', visibleCondition))
// only has a visible-condition, no enable-condition - unlike Gym/BF/Safari/Dungeon,
// it is never disabled once visible.
test.describe('srBot checkbox gating', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSrTown(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('checkbox is visible given the fixture\'s existing breeding/route-4 unlock state', async () => {
        await expect(page.locator(CHECKBOX)).toBeVisible();
    });

    test('checkbox is enabled regardless of player location', async () => {
        await page.evaluate(() => MapHelper.moveToRoute(1, GameConstants.Region.kanto));
        await expect(page.locator(CHECKBOX)).toBeEnabled();
        await page.evaluate(() => MapHelper.moveToTown('Vermilion City'));
        await expect(page.locator(CHECKBOX)).toBeEnabled();
    });

    test('checking the box engages clickEngagedSR and disables autosave', async () => {
        errors.length = 0;
        await setSrBotEnabled(page, true);

        expect(await page.evaluate(() => clickEngagedSR)).toBeTruthy();
        expect(await page.evaluate(() => Settings.getSetting('disableAutoSave').value)).toBe(true);
        expect(errors).toEqual([]);
    });

    // This is the regression test for the acsrq-ui.js a6localSettings typo -
    // before that fix, unchecking the box threw `ReferenceError: a6localSettings
    // is not defined` from inside the botstate.sr Settings subscription.
    test('unchecking the box does not throw, and resets localSettings', async () => {
        errors.length = 0;
        await setSrBotEnabled(page, false);

        expect(errors).toEqual([]);
        expect(await page.evaluate(() => clickEngagedSR)).toBeFalsy();
        expect(await page.evaluate(() => localSettings())).toEqual({ key: '', state: 0 });
    });

    test('disableAutoSave is not reverted by unchecking the box', async () => {
        expect(await page.evaluate(() => Settings.getSetting('disableAutoSave').value)).toBe(true);
    });
});
