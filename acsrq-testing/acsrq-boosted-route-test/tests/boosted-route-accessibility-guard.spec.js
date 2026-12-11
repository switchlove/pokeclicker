const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, setBotCheckbox, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { forceBoostedRoute, pickAccessibleDifferentRoute, pauseBoostedRouteBotInterval } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// Covers boostedRouteBot.js's `if (MapHelper.accessToRoute(...))` guard by
// stubbing MapHelper.accessToRoute to always return false, mirroring the
// Safari.checkBattle = () => false idiom from the safari suite. This proves
// the bot itself doesn't throw or move when access is denied - it does not
// exercise MapHelper.moveToRoute's own internal Notifier-toast fallback,
// which is a different code path only reached when moveToRoute is called
// directly with an inaccessible route.
test.describe('Boosted Route bot route-accessibility guard', () => {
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

    test('does not move and does not throw when accessToRoute is denied', async () => {
        errors.length = 0;
        const target = await pickAccessibleDifferentRoute(page);
        await forceBoostedRoute(page, target.number);
        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.fighting; });
        const routeBefore = await page.evaluate(() => player.route);

        await page.evaluate(() => {
            window.__origAccessToRoute = MapHelper.accessToRoute;
            MapHelper.accessToRoute = () => false;
        });

        await page.evaluate(() => window.boostedRouteBot());

        expect(await page.evaluate(() => player.route)).toBe(routeBefore);
        expect(errors).toEqual([]);

        await page.evaluate(() => { MapHelper.accessToRoute = window.__origAccessToRoute; });
    });
});
