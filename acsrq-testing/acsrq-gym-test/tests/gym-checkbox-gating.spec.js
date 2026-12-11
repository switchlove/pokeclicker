const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings } = require('../../acsrq-shared/acsrq-helpers');

const CHECKBOX = '[id="checkbox-botstate.gym"]';

test.describe.configure({ mode: 'serial' });

test.describe('Gym bot checkbox gating', () => {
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

    // gymBot's checkbox has no unlock requirement (visibility is hardcoded
    // `true` in acsrqInfo.Checkbox('botstate.gym', true, ...)) - it is always
    // visible, but disabled until the player is in a town with a Gym.
    test('checkbox is visible but disabled in a non-gym starting town', async () => {
        await page.evaluate(() => MapHelper.moveToTown(GameConstants.StartingTowns[player.highestRegion()]));
        await expect(page.locator(CHECKBOX)).toBeVisible();
        await expect(page.locator(CHECKBOX)).toBeDisabled();
    });

    test('checkbox becomes enabled once the player moves into a town with a Gym', async () => {
        await page.evaluate(() => MapHelper.moveToTown('Pewter City'));
        await expect(page.locator(CHECKBOX)).toBeEnabled();
    });

    test('checkbox becomes disabled again once the player is on a route', async () => {
        await page.evaluate(() => MapHelper.moveToRoute(2, GameConstants.Region.kanto));
        await expect(page.locator(CHECKBOX)).toBeDisabled();
    });
});
