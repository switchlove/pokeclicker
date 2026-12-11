const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { forceBoostedRoute } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// Covers the read-only "Boosted Route" row in #acsrqInfoBody, bound to the
// acsrqInfo.boostedRoute ko.pureComputed (acsrq-ui.js). This computed is
// independent of clickEngagedBRoute, so the bot itself never needs to be
// enabled for this spec - only the info display is under test.
test.describe('Boosted Route info panel display', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await loadGame(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    const row = () => page.locator('#acsrqInfoBody tr', { hasText: 'Boosted Route' });

    test('displays the live-computed boosted route name', async () => {
        const targetNumber = await page.evaluate(() => Routes.getRoutesByRegion(player.region)[0].number);
        await forceBoostedRoute(page, targetNumber);
        await page.waitForTimeout(200); // let the ko.pureComputed + text binding refresh

        const expected = await page.evaluate(() => RoamingPokemonList
            .getIncreasedChanceRouteBySubRegionGroup(player.region, RoamingPokemonList.findGroup(player.region, player.subregion))()
            .routeName);

        const displayed = await row().locator('td').first().textContent();

        expect(displayed.trim()).toBe(expected);
    });

    test('updates to a different group\'s own boosted route after moving to another region', async () => {
        await page.evaluate(() => MapHelper.moveToTown(GameConstants.StartingTowns[GameConstants.Region.johto]));
        await page.waitForTimeout(500);

        const targetNumber = await page.evaluate(() => Routes.getRoutesByRegion(player.region)[0].number);
        await forceBoostedRoute(page, targetNumber);
        await page.waitForTimeout(200);

        const expected = await page.evaluate(() => RoamingPokemonList
            .getIncreasedChanceRouteBySubRegionGroup(player.region, RoamingPokemonList.findGroup(player.region, player.subregion))()
            .routeName);

        const displayed = await row().locator('td').first().textContent();

        expect(displayed.trim()).toBe(expected);
    });

    // acsrqInfo.boostedRoute (acsrq-ui.js) calls
    // RoamingPokemonList.getIncreasedChanceRouteBySubRegionGroup(...)().routeName
    // with no optional chaining on the result of the observable call, unlike
    // boostedRouteBot.js's own `?.()` guard on the identical call. Forcing
    // the observable itself to hold undefined (as if generateIncreasedChanceRoutes
    // never ran for this group) reproduces a real, currently-existing gap -
    // this test documents whatever the page actually does rather than
    // assuming a graceful fallback.
    test('characterizes behavior when no boosted route exists for the current group', async () => {
        errors.length = 0;
        const before = (await row().locator('td').first().textContent()).trim();

        await page.evaluate(() => {
            const region = player.region;
            const group = RoamingPokemonList.findGroup(region, player.subregion);
            RoamingPokemonList.getIncreasedChanceRouteBySubRegionGroup(region, group)(undefined);
        });
        await page.waitForTimeout(200);

        const after = (await row().locator('td').first().textContent()).trim();

        // Confirmed real bug: acsrqInfo.boostedRoute's missing `?.()` guard
        // (present in boostedRouteBot.js's identical call but not here)
        // throws inside the ko.pureComputed instead of falling back
        // gracefully. Knockout's text binding then never re-runs, so the row
        // silently goes stale (keeps its last good value) rather than
        // updating or clearing - it does NOT crash the rest of the page.
        expect(errors).toEqual(['[pageerror] Cannot read properties of undefined (reading \'routeName\')']);
        expect(after).toBe(before);
    });
});
