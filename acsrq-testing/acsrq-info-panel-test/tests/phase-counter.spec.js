const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');


test.describe.configure({ mode: 'serial' });

// Covers the #phaseCount input (the "Phase" row, linking to the Phase
// Tracker modal): it displays a per-area lifetime shiny-phase count, sourced
// from localLocal[0][region][routeIndex] on a route or localLocal[1][dungeonIndex]
// in a dungeon (acsrq.js's phaseCounter()). Deliberately scoped to the
// deterministic read/display/source-switching behavior rather than the
// increment-on-shiny logic: phaseCounter() increments phaseVal on a wild
// shiny but resets it to 0 on a gym/trainer shiny (acsrq.js's wild-battle
// branch vs its gym-battle branch handle the same phaseVal inconsistently),
// so hard-coding either behavior into an assertion here would bake in an
// assumption about which is "correct" rather than test known behavior.
test.describe('Phase Counter info row', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await loadGame(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
        // Drop pre-existing, environment-level noise (e.g. the translations
        // CDN/submodule 404s every page load hits in this dev setup) so the
        // final assertion only reflects errors this spec's own actions cause.
        errors.length = 0;
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('displays the stored phase value for the current route', async () => {
        await page.evaluate(() => MapHelper.moveToRoute(2, GameConstants.Region.kanto));
        await page.waitForTimeout(500);

        await page.evaluate(() => {
            const cArea = Routes.getRoutesByRegion(player.region).findIndex((r) => r.number === player.route);
            const stored = JSON.parse(localStorage.getItem(saveKey));
            stored[0][player.region][cArea] = 7;
            localStorage.setItem(saveKey, JSON.stringify(stored));
            localLocal[0][player.region][cArea] = 7;
            phaseVal = undefined; // force phaseCounter() to re-read from localLocal instead of keeping the in-memory value
        });
        await page.evaluate(() => areaClears());
        await page.waitForTimeout(100);

        await expect(page.locator('#phaseCount')).toHaveValue('7');
    });

    test('switches to the dungeon-specific stored value when moving into a dungeon', async () => {
        await page.evaluate(() => MapHelper.moveToTown('Viridian Forest'));
        await page.waitForTimeout(500);

        await page.evaluate(() => {
            const cArea = GameConstants.getDungeonIndex(player.town.name);
            const stored = JSON.parse(localStorage.getItem(saveKey));
            stored[1][cArea] = 3;
            localStorage.setItem(saveKey, JSON.stringify(stored));
            localLocal[1][cArea] = 3;
            phaseVal = undefined;
        });
        await page.evaluate(() => areaClears());
        await page.waitForTimeout(100);

        await expect(page.locator('#phaseCount')).toHaveValue('3');
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
