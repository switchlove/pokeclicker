const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, reloadAndContinue, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { forceLastShiny, forceLastShinyDataOnly, forceSinceLastCount } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// Covers localStorage persistence of the acsrq-${Save.key} row across a full
// page reload - i.e. that Save.key is reconstructed correctly and
// acsrqSave()/acsrqMenu() rehydrate the Info panel from localStorage on
// boot, rather than from some in-memory default. Uses the new
// reloadAndContinue shared helper, which reuses the already-imported save's
// "Load" trainer card instead of re-importing.
test.describe('ACSRQ localStorage persistence across reload', () => {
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

    test('Last Shiny: a never-rendered data write is picked up after a reload', async () => {
        await forceLastShinyDataOnly(page, { id: '25', type: 'W: ' }); // Pikachu, wild

        await reloadAndContinue(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
        // Each reload is a full page navigation, which re-triggers the same
        // environment-level 404 noise (translations CDN/submodule) as the
        // initial load - drop it again so it doesn't pollute the final check.
        errors.length = 0;

        await expect(page.locator('#lastEncounterPoke > td:nth-child(1)')).toHaveText('W: Pikachu');
    });

    test('Last Shiny: an in-session change also survives a reload', async () => {
        await forceLastShiny(page, { id: '1', type: 'B: ' }); // Bulbasaur, boss/dungeon
        await expect(page.locator('#lastEncounterPoke > td:nth-child(1)')).toHaveText('B: Bulbasaur');

        await reloadAndContinue(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
        // Each reload is a full page navigation, which re-triggers the same
        // environment-level 404 noise (translations CDN/submodule) as the
        // initial load - drop it again so it doesn't pollute the final check.
        errors.length = 0;

        await expect(page.locator('#lastEncounterPoke > td:nth-child(1)')).toHaveText('B: Bulbasaur');
    });

    // Unlike Last Shiny, the Since Last counter does NOT survive a reload
    // while positioned on a route/dungeon/gym: areaClears() (acsrq.js)
    // compares the current area against module-level `lastArea`/`lastRegion`
    // vars to decide whether to reset localLocal[2] to 0 - and those vars are
    // plain in-memory globals, never persisted anywhere. A fresh page load
    // always starts with lastArea === undefined, so the very first
    // areaClears() tick after any reload sees a "new" area and zeroes the
    // counter, regardless of what was written to localStorage. This
    // documents that real, currently-existing behavior rather than assuming
    // (incorrectly) that it round-trips like Last Shiny does.
    test('Since Last: resets to 0 after a reload while positioned on a route', async () => {
        await page.evaluate(() => MapHelper.moveToRoute(2, GameConstants.Region.kanto));
        // pokeclicker auto-battles continuously on a route with no bot
        // involved - pause the core game loop (before the settle wait below,
        // so no real encounter can tick in during it) so the forced count
        // doesn't drift from real encounters while asserting on it.
        // MapHelper.moveToRoute itself resets gameState to "fighting" as
        // part of entering the route, so this must happen after the move.
        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.paused; });
        await page.waitForTimeout(500); // let the area-change tick settle lastArea/lastRegion first
        await forceSinceLastCount(page, 500);
        await expect(page.locator('#lastEncounter > td:nth-child(1)')).toHaveText('500');

        await reloadAndContinue(page); // settles for ~3s with the game unpaused - a couple of real encounters may tick in before the next line can re-pause it
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
        errors.length = 0; // drop this reload's own translations/sprite 404 noise too
        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.paused; });
        await page.waitForTimeout(500); // let the post-reload areaClears() tick run at least once

        // Assert the reset happened rather than an exact 0: reloadAndContinue's
        // settle wait runs with the game unpaused, so a couple of genuine wild
        // encounters may have already ticked the counter up off of 0 by the
        // time this reads it - that's expected, not a test bug.
        const resetCount = Number(await page.locator('#lastEncounter > td:nth-child(1)').textContent());
        expect(resetCount).toBeLessThan(500);
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
