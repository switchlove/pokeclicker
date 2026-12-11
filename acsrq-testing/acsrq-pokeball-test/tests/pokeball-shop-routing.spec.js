const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterPokeballContext, setBallBuyOptsDirect, setBallQuantity, setChampionLanceDefeated,
    pauseBallBotInterval, tickBallBotOnce,
} = require('./_helpers');


// This file holds ballBuyOpts/quantity/minBallAmount at a fixed,
// always-triggering configuration throughout, so every test here is purely
// about *which shop* ballBot.js picks (region + Champion-Lance-defeated
// state), not whether a purchase fires at all (covered separately in
// pokeball-purchase-trigger.spec.js). Identifies which Shop a tick used by
// reading ShopHandler.shopObservable() straight after the tick - showShop()
// (called by ballBot.js) writes the shop into that observable, so this needs
// no monkey-patching of ShopHandler itself.
test.describe.configure({ mode: 'serial' });

test.describe('ballBot shop-routing logic', () => {
    let page;
    let errors;
    let gymIndex;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        gymIndex = await enterPokeballContext(page);
        await pauseBallBotInterval(page);
        await page.evaluate(() => Settings.setSettingByName('minBallAmount', 0));
        await page.evaluate(() => Settings.setSettingByName('ballPurAmount', 1));
    });

    test.afterAll(async () => {
        await setChampionLanceDefeated(page, gymIndex, true);
        await page.evaluate(() => { player.region = GameConstants.Region.kanto; });
        await page.close();
    });

    test('pre-Lance Kanto: Pokeball routes to ViridianCityShop', async () => {
        errors.length = 0;
        await setChampionLanceDefeated(page, gymIndex, false);
        await page.evaluate(() => { player.region = GameConstants.Region.kanto; });
        await setBallBuyOptsDirect(page, 0);
        await setBallQuantity(page, 0, 0);

        await tickBallBotOnce(page);

        expect(await page.evaluate(() => ShopHandler.shopObservable() === ViridianCityShop)).toBe(true);
        expect(errors).toEqual([]);
    });

    test('pre-Lance Kanto: Greatball routes to LavenderTownShop', async () => {
        errors.length = 0;
        await setBallBuyOptsDirect(page, 1);
        await setBallQuantity(page, 1, 0);

        await tickBallBotOnce(page);

        expect(await page.evaluate(() => ShopHandler.shopObservable() === LavenderTownShop)).toBe(true);
        expect(errors).toEqual([]);
    });

    test('pre-Lance Kanto: Ultraball routes to FuchsiaCityShop', async () => {
        errors.length = 0;
        await setBallBuyOptsDirect(page, 2);
        await setBallQuantity(page, 2, 0);

        await tickBallBotOnce(page);

        expect(await page.evaluate(() => ShopHandler.shopObservable() === FuchsiaCityShop)).toBe(true);
        expect(errors).toEqual([]);
    });

    test('post-Lance: always routes to pokeMartShop regardless of region', async () => {
        errors.length = 0;
        await setChampionLanceDefeated(page, gymIndex, true);
        await setBallBuyOptsDirect(page, 0);
        await setBallQuantity(page, 0, 0);

        await tickBallBotOnce(page);

        expect(await page.evaluate(() => ShopHandler.shopObservable() === pokeMartShop)).toBe(true);
        expect(errors).toEqual([]);
    });

    test('switching region pre-Lance changes the shop used on the next tick', async () => {
        errors.length = 0;
        await setChampionLanceDefeated(page, gymIndex, false);
        await page.evaluate(() => { player.region = GameConstants.Region.kanto; });
        await setBallBuyOptsDirect(page, 0);
        await setBallQuantity(page, 0, 0);
        await tickBallBotOnce(page);
        expect(await page.evaluate(() => ShopHandler.shopObservable() === ViridianCityShop)).toBe(true);

        await page.evaluate(() => { player.region = GameConstants.Region.johto; });
        await setBallQuantity(page, 0, 0);
        await tickBallBotOnce(page);

        expect(await page.evaluate(() => ShopHandler.shopObservable() === CherrygroveCityShop)).toBe(true);
        expect(errors).toEqual([]);
    });
});
