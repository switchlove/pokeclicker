const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, setBotCheckbox, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { forceBoostedRoute, pickAccessibleDifferentRoute, pauseBoostedRouteBotInterval } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// Covers boostedRouteBot.js's gameState guard: it only acts while
// App.game.gameState is fighting or town. Each test sets gameState itself at
// the top rather than assuming what a previous test left behind, since a
// successful move (if the guard ever failed) would itself reset gameState to
// fighting as a side effect of MapHelper.moveToRoute and could silently mask
// a later test that forgot to re-set it.
//
// Deliberately avoids GameConstants.GameState.dungeon/gym/safari/etc as the
// "other" state: those are gated elsewhere in the app by Knockout bindings
// that assume their own runner state is already set up (e.g. dungeon HUD
// bindings read DungeonRunner.map), so forcing gameState there directly
// (without actually starting a dungeon run) throws unrelated page errors.
// idle/paused have no such backing state and are safe to force directly.
test.describe('Boosted Route bot gameState guard', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await loadGame(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
        await setBotCheckbox(page, 'boostedRoute', true);
        await page.waitForTimeout(3000);
        await pauseBoostedRouteBotInterval(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('does not move while gameState is paused', async () => {
        errors.length = 0;
        const target = await pickAccessibleDifferentRoute(page);
        await forceBoostedRoute(page, target.number);
        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.paused; });
        const routeBefore = await page.evaluate(() => player.route);

        await page.evaluate(() => window.boostedRouteBot());

        expect(await page.evaluate(() => player.route)).toBe(routeBefore);
        expect(errors).toEqual([]);
    });

    test('does not move while gameState is idle', async () => {
        errors.length = 0;
        const target = await pickAccessibleDifferentRoute(page);
        await forceBoostedRoute(page, target.number);
        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.idle; });
        const routeBefore = await page.evaluate(() => player.route);

        await page.evaluate(() => window.boostedRouteBot());

        expect(await page.evaluate(() => player.route)).toBe(routeBefore);
        expect(errors).toEqual([]);
    });
});
