const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');


test.describe.configure({ mode: 'serial' });

// Covers the #areaClears ("Clears") info row, sourced from a different
// App.game.statistics field depending on the current location type
// (acsrq.js's areaClears()). Each "expected" value is independently
// recomputed from the same underlying API the production code reads,
// mirroring boosted-route-info-panel.spec.js's pattern, rather than
// hardcoding numbers tied to this specific save fixture.
test.describe('Clears info row', () => {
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

    test('on a route, matches App.game.statistics.routeKills for the current route', async () => {
        await page.evaluate(() => MapHelper.moveToRoute(2, GameConstants.Region.kanto));
        await page.waitForTimeout(500);

        // routeKills keeps climbing while wild battles run, and areaClears()
        // reads it before awaiting phaseCounter() and only then writes the DOM,
        // so an exact match against any single snapshot races. Instead, refresh
        // the row and assert the shown count lies between the stat read just
        // before and just after - still pinning it to this route's routeKills.
        const { shown, before, after } = await page.evaluate(async () => {
            const kills = () => App.game.statistics.routeKills[player.region][player.route]();
            const before = kills();
            await areaClears();
            const shown = Number(document.querySelector('#areaClears > td:nth-child(1)').textContent.replace(/,/g, ''));
            return { shown, before, after: kills() };
        });
        expect(shown).toBeGreaterThanOrEqual(before);
        expect(shown).toBeLessThanOrEqual(after);
    });

    test('in a dungeon, matches App.game.statistics.dungeonsCleared for the current dungeon', async () => {
        await page.evaluate(() => MapHelper.moveToTown('Viridian Forest'));
        await page.waitForTimeout(500);

        const expected = await page.evaluate(
            () => App.game.statistics.dungeonsCleared[GameConstants.getDungeonIndex(player.town.name)]().toLocaleString('en-US'),
        );
        await expect(page.locator('#areaClears > td:nth-child(1)')).toHaveText(expected);
    });

    test('in a single-gym town, matches that gym\'s own clears() count', async () => {
        await page.evaluate(() => MapHelper.moveToTown('Pewter City'));
        await page.waitForTimeout(500);

        const expected = await page.evaluate(() => String(player.town.content.find((c) => c.leaderName != null).clears()));
        await expect(page.locator('#areaClears > td:nth-child(1)')).toHaveText(expected);
    });

    test('in a multi-gym town, matches the gymE4Opts-selected gym\'s clears() count', async () => {
        await page.evaluate(() => Settings.setSettingByName('gymE4Opts', '2'));
        await page.evaluate(() => MapHelper.moveToTown('Indigo Plateau Kanto'));
        await page.waitForTimeout(500);

        const expected = await page.evaluate(() => String(player.town.content[Settings.getSetting('gymE4Opts').observableValue() - 1].clears()));
        await expect(page.locator('#areaClears > td:nth-child(1)')).toHaveText(expected);
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
