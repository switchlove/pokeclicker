const { test, expect } = require('../../acsrq-shared/test');
const { enterDungeonTown, setDungeonBotEnabled } = require('./_helpers');

const CHECKBOX = '[id="checkbox-botstate.dungeon"]';

test.describe.configure({ mode: 'serial' });

test.describe('Dungeon bot enable/disable checkbox gating', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await enterDungeonTown(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('checking the box sets clickEngagedD to true within ~3s', async () => {
        await setDungeonBotEnabled(page, true);
        await page.waitForTimeout(3000);
        expect(await page.evaluate(() => window.clickEngagedD)).toBe(true);
    });

    test('unchecking the box sets clickEngagedD back to false within ~3s', async () => {
        await setDungeonBotEnabled(page, false);
        await page.waitForTimeout(3000);
        expect(await page.evaluate(() => window.clickEngagedD)).toBe(false);
    });

    test('leaving the dungeon town disables the checkbox and clickEngagedD follows, even though "checked" never changed', async () => {
        await setDungeonBotEnabled(page, true);
        await page.waitForTimeout(3000);
        expect(await page.evaluate(() => window.clickEngagedD)).toBe(true);

        // The checkbox's `enable` binding is `!player.route && player.town?.dungeon` -
        // putting the player on a route fails that condition without ever touching
        // the checkbox's own `checked` state.
        await page.evaluate(() => { player.route = 1; });
        await page.waitForTimeout(3000);

        await expect(page.locator(CHECKBOX)).toBeDisabled();
        expect(await page.evaluate(() => document.querySelector('[id="checkbox-botstate.dungeon"]').checked)).toBe(true);
        expect(await page.evaluate(() => window.clickEngagedD)).toBe(false);

        // Restore, in case this worker is reused for anything else.
        await page.evaluate(() => { player.route = 0; });
    });
});
