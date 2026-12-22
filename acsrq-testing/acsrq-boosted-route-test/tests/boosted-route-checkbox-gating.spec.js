const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, setBotCheckbox } = require('../../acsrq-shared/acsrq-helpers');


test.describe.configure({ mode: 'serial' });

// Unlike Safari/Dungeon/Gym/BF, the boostedRoute checkbox
// (acsrqInfo.Checkbox('botstate.boostedRoute') in acsrq-ui.js) has no
// visible/enable precondition - both default to true - so there's no
// disabled-checkbox scenario to cover here.
test.describe('Boosted Route bot enable/disable checkbox gating', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await loadGame(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('the checkbox is labelled "Roamer Bot"', async () => {
        await expect(page.locator('label[for="checkbox-botstate.boostedRoute"]')).toHaveText('Roamer Bot');
    });

    test('checking the box sets clickEngagedBRoute to true within ~3s', async () => {
        await setBotCheckbox(page, 'boostedRoute', true);
        await page.waitForTimeout(3000);
        expect(await page.evaluate(() => window.clickEngagedBRoute)).toBe(true);
    });

    test('unchecking the box sets clickEngagedBRoute back to false within ~3s', async () => {
        await setBotCheckbox(page, 'boostedRoute', false);
        await page.waitForTimeout(3000);
        expect(await page.evaluate(() => window.clickEngagedBRoute)).toBe(false);
    });
});
