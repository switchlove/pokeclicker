const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, setBotCheckbox, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { forceBoostedRoute, pickAccessibleDifferentRoute, pauseBoostedRouteBotInterval } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// boostedRouteBot.js has no randomness to average out over many ticks (unlike
// Safari's bait/capture rolls) - its effect on a given tick is exactly
// predictable, so these tests pause the bot's own interval and drive single
// deterministic ticks via window.boostedRouteBot() rather than waiting N
// seconds and checking a counter increased.
test.describe('Boosted Route bot movement', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await loadGame(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
        await setBotCheckbox(page, 'boostedRoute', true);
        await page.waitForTimeout(3000); // let clickEngagedBRoute sync via the ~500ms acsrqSettings() poll
        await pauseBoostedRouteBotInterval(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('moves to the boosted route while in fighting state', async () => {
        errors.length = 0;
        const target = await pickAccessibleDifferentRoute(page);
        await forceBoostedRoute(page, target.number);
        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.fighting; });

        await page.evaluate(() => window.boostedRouteBot());

        expect(await page.evaluate(() => player.route)).toBe(target.number);
        expect(errors).toEqual([]);
    });

    test('moves to the boosted route while in town state', async () => {
        errors.length = 0;
        // Re-pick: the previous test moved the player, so "current route" has changed.
        const target = await pickAccessibleDifferentRoute(page);
        await forceBoostedRoute(page, target.number);
        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.town; });

        await page.evaluate(() => window.boostedRouteBot());

        expect(await page.evaluate(() => player.route)).toBe(target.number);
        expect(errors).toEqual([]);
    });

    test('does not move when the boosted route already equals the current route', async () => {
        errors.length = 0;
        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.fighting; });
        const currentRoute = await page.evaluate(() => player.route);
        await forceBoostedRoute(page, currentRoute);

        await page.evaluate(() => window.boostedRouteBot());

        expect(await page.evaluate(() => player.route)).toBe(currentRoute);
        expect(errors).toEqual([]);
    });

    // Covers the `!boostedRoute` branch: when getIncreasedChanceRouteBySubRegionGroup
    // returns no callable (so ?.() gives undefined), the bot returns without moving.
    // Stubs the function rather than setting the observable to null/undefined to avoid
    // triggering the acsrqInfo.boostedRoute ko.pureComputed, which has a pre-existing
    // bug where it reads .routeName without null-checking (documented and characterised
    // in boosted-route-info-panel.spec.js). The pureComputed tracks the real observable
    // as a dependency, not getIncreasedChanceRouteBySubRegionGroup itself, so replacing
    // the function with a plain callable doesn't re-trigger it.
    test('does not move when there is no boosted route for the current region', async () => {
        errors.length = 0;
        await page.evaluate(() => {
            window.__origGetIncreasedChanceRoute = RoamingPokemonList.getIncreasedChanceRouteBySubRegionGroup;
            RoamingPokemonList.getIncreasedChanceRouteBySubRegionGroup = () => (() => undefined);
            App.game.gameState = GameConstants.GameState.fighting;
        });
        const routeBefore = await page.evaluate(() => player.route);

        await page.evaluate(() => window.boostedRouteBot());

        expect(await page.evaluate(() => player.route)).toBe(routeBefore);
        expect(errors).toEqual([]);

        await page.evaluate(() => {
            RoamingPokemonList.getIncreasedChanceRouteBySubRegionGroup = window.__origGetIncreasedChanceRoute;
            delete window.__origGetIncreasedChanceRoute;
        });
    });
});
