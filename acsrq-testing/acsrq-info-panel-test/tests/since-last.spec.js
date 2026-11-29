const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { forceSinceLastCount } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// Covers the #lastEncounter ("Since Last Shiny") info row. areaClears()
// (acsrq.js) resets this counter to 0 whenever it detects the player has
// moved to a different route/dungeon/gym since its last tick (comparing
// against the module-level lastArea/lastRegion vars) - scoped here to that
// deterministic reset behavior, since the increment-per-encounter side needs
// a real wild battle and is exercised informally by local-storage-persistence.spec.js
// and last-shiny.spec.js's encounter-driven helpers instead.
test.describe('Since Last Shiny info row', () => {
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

    // pokeclicker auto-battles wild encounters continuously while on a
    // route/in a dungeon, with no bot involved at all - each one increments
    // localLocal[2] via acsrq.js's own wild-battle handler. Pausing the core
    // game loop (acsrq.js's own UI refresh isn't gated by gameState, only
    // core battling is) stops that live movement so forced counts stay
    // exactly where this spec puts them. MapHelper.moveToRoute/moveToTown
    // themselves reset gameState back to "fighting" as part of entering the
    // new area, so this must be called again after every move, not just once
    // at setup.
    async function pause(p) {
        await p.evaluate(() => { App.game.gameState = GameConstants.GameState.paused; });
    }

    test('displays a forced count while staying on the same route', async () => {
        await page.evaluate(() => MapHelper.moveToRoute(2, GameConstants.Region.kanto));
        await pause(page); // before the settle wait below, so no real encounter can tick in during it
        await page.waitForTimeout(500); // let the area-change tick settle lastArea/lastRegion first
        await forceSinceLastCount(page, 250);

        await expect(page.locator('#lastEncounter > td:nth-child(1)')).toHaveText('250');
    });

    test('resets to 0 after moving to a different route', async () => {
        await page.evaluate(() => MapHelper.moveToRoute(3, GameConstants.Region.kanto));
        await pause(page);
        await page.waitForTimeout(500);

        // A single real encounter can land between the move and pause()
        // taking effect, so assert the reset happened (far below the prior
        // forced 250) rather than requiring an exact 0.
        const count = Number(await page.locator('#lastEncounter > td:nth-child(1)').textContent());
        expect(count).toBeLessThan(10);
    });

    test('resets to 0 after moving into a dungeon', async () => {
        await forceSinceLastCount(page, 150);
        await expect(page.locator('#lastEncounter > td:nth-child(1)')).toHaveText('150');

        await page.evaluate(() => MapHelper.moveToTown('Viridian Forest'));
        await pause(page);
        await page.waitForTimeout(500);

        const count = Number(await page.locator('#lastEncounter > td:nth-child(1)').textContent());
        expect(count).toBeLessThan(10);
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
