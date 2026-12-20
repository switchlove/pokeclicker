const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterSrTown, setSrBotEnabled, pauseSrBotInterval, tickSrBotMode, setSrOpt,
    setTradeItemCount, seedBerryDeals, restoreBerryDeals, stubSrBotLog, restoreSrBotLog,
    findNotYetShinyCaughtPokemonName, filterResourceErrors, grantToken, grantFossil,
    restoreShinyCaughtStub, stubShinyCaughtToAlwaysFalse, stubAlreadyCaughtPokemonByName,
    restoreAlreadyCaughtPokemonByName,
} = require('./_helpers');

const TOWN = 'Goldenrod City';
const ISLAND = 'Cinnabar Island';

// srBot.trade: trades for the first affordable BerryDeal at a BerryMasterShop,
// or the first affordable non-fossil GenericDeal at a GenericTraderShop,
// in the player's current town whose profit is an uncaught-shiny Pokemon,
// provided the player isn't on a route. The `instanceof PokemonItem` filter
// (this change's fix) is what keeps it from treating ordinary vitamin/item
// deals as SR targets.
test.describe('srBot.trade - Berry Master soft reset mode', () => {
    let page;
    let errors;
    let notShinyName;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSrTown(page, { town: TOWN });
        await setSrBotEnabled(page, true);
        await pauseSrBotInterval(page);
        // tradeItemCount's settings row is only visible (per its knockout
        // `visible` binding) while srOpts is set to 'trade'.
        await setSrOpt(page, 'trade');
        await setTradeItemCount(page, 1);
        // The shared fixture is a near-complete shiny living dex (1214/1215
        // party Pokemon already shiny-caught) - a hardcoded name like
        // 'Bulbasaur' is already shiny there, so srBot.trade's eligibility
        // filter would exclude it. Use whichever real name isn't yet.
        notShinyName = await findNotYetShinyCaughtPokemonName(page);
    });

    test.afterAll(async () => {
        await setSrBotEnabled(page, false);
        await page.close();
    });

    test.beforeEach(async () => {
        errors.length = 0;
        await page.evaluate((t) => MapHelper.moveToTown(t), TOWN);
    });

    test.afterEach(async () => {
        await restoreBerryDeals(page);
    });

    test('a seeded Pokemon-yielding deal is traded and logged', async () => {
        // Trading for real rolls real shininess - on the near-certain
        // non-shiny outcome, srBot.log would reach its real, unforgeable
        // location.reload(). Stub it so this test can verify the trade
        // itself without surviving that reload.
        await stubSrBotLog(page);
        await seedBerryDeals(page, TOWN, [{ pokemonName: notShinyName, berryAmount: 5 }]);
        const before = await page.evaluate(() => App.game.farming.berryList[BerryType.Cheri]());

        await tickSrBotMode(page, 'trade');

        const after = await page.evaluate(() => App.game.farming.berryList[BerryType.Cheri]());
        expect(after).toBe(before - 5);
        expect(await page.evaluate(() => localSettings().state)).toBe(true);
        expect(filterResourceErrors(errors)).toEqual([]);

        await restoreSrBotLog(page);
    });

    // Regression test for the instanceof PokemonItem fix: without it, this
    // non-Pokemon deal would have been treated as a valid SR target and
    // traded away every tick, reloading the page on every "miss".
    test('a non-Pokemon deal (e.g. a vitamin) is never selected as an SR target', async () => {
        await seedBerryDeals(page, TOWN, [{ itemRef: 'Protein', berryAmount: 5 }]);
        const before = await page.evaluate(() => App.game.farming.berryList[BerryType.Cheri]());

        await tickSrBotMode(page, 'trade');

        const after = await page.evaluate(() => App.game.farming.berryList[BerryType.Cheri]());
        expect(after).toBe(before);
        expect(await page.evaluate(() => localSettings().state)).toBe(false);
        expect(filterResourceErrors(errors)).toEqual([]);
    });

    test('a Pokemon deal is selected even when a non-Pokemon deal is also present', async () => {
        await stubSrBotLog(page);
        await seedBerryDeals(page, TOWN, [
            { itemRef: 'Protein', berryAmount: 5 },
            { pokemonName: notShinyName, berryAmount: 5 },
        ]);

        await tickSrBotMode(page, 'trade');

        expect(await page.evaluate(() => localSettings().state)).toBe(true);
        expect(filterResourceErrors(errors)).toEqual([]);

        await restoreSrBotLog(page);
    });

    test('while on a route, returns immediately', async () => {
        await seedBerryDeals(page, TOWN, [{ pokemonName: notShinyName, berryAmount: 5 }]);
        await page.evaluate(() => MapHelper.moveToRoute(1, GameConstants.Region.kanto));
        const before = await page.evaluate(() => App.game.farming.berryList[BerryType.Cheri]());

        await tickSrBotMode(page, 'trade');

        expect(await page.evaluate(() => App.game.farming.berryList[BerryType.Cheri]())).toBe(before);
        expect(filterResourceErrors(errors)).toEqual([]);
    });

    test('in a town with no BerryMasterShop instances, makes no berry trade', async () => {
        await seedBerryDeals(page, TOWN, [{ pokemonName: notShinyName, berryAmount: 5 }]);
        const before = await page.evaluate(() => App.game.farming.berryList[BerryType.Cheri]());
        await page.evaluate(() => {
            window.__srOrigTownContent = player.town.content;
            player.town.content = player.town.content.filter((c) => !(c instanceof BerryMasterShop));
        });

        await tickSrBotMode(page, 'trade');

        expect(await page.evaluate(() => App.game.farming.berryList[BerryType.Cheri]())).toBe(before);
        expect(filterResourceErrors(errors)).toEqual([]);

        await page.evaluate(() => { player.town.content = window.__srOrigTownContent; delete window.__srOrigTownContent; });
    });

    test('insufficient berries for any deal leaves state false with no trade', async () => {
        await seedBerryDeals(page, TOWN, [{ pokemonName: notShinyName, berryAmount: 5 }]);
        await page.evaluate(() => App.game.farming.berryList[BerryType.Cheri](0));

        await tickSrBotMode(page, 'trade');

        expect(await page.evaluate(() => localSettings().state)).toBe(false);
        expect(filterResourceErrors(errors)).toEqual([]);
    });
});

test.describe('srBot.trade - Palaeontologist Pikachu', () => {
    let page;
    let errors;
    const getTokens = () => player.itemList.Palaeontologist_token();
    const getDiamonds = () => App.game.wallet.currencies[GameConstants.Currency.diamond]();

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSrTown(page, { town: ISLAND });
        await setSrBotEnabled(page, true);
        await pauseSrBotInterval(page);
        // tradeItemCount's settings row is only visible (per its knockout
        // `visible` binding) while srOpts is set to 'trade'.
        await setSrOpt(page, 'trade');
        await setTradeItemCount(page, 1);
    });

    test.afterAll(async () => {
        await setSrBotEnabled(page, false);
        await page.close();
    });

    test.beforeEach(async () => {
        errors.length = 0;
        await page.evaluate((t) => MapHelper.moveToTown(t), ISLAND);
        await page.evaluate(() => localSettings({ key: '', state: 0 }));
    });

    test.afterEach(async () => {
        await restoreSrBotLog(page);
        await restoreAlreadyCaughtPokemonByName(page);
        await restoreShinyCaughtStub(page);
    });

    test('a Palaeontologist Token is traded for Palaeontologist Pikachu', async () => {
        await stubSrBotLog(page);
        await stubShinyCaughtToAlwaysFalse(page);
        await grantToken(page, 1);
        const before = await page.evaluate(getTokens);
        await tickSrBotMode(page, 'trade');

        expect(await page.evaluate(getTokens)).toBe(before - 1);
        expect(await page.evaluate(() => localSettings().state)).toBe(true);
        expect(filterResourceErrors(errors)).toEqual([]);
    });

    test('skips Palaeontologist Pikachu once it is caught shiny, and never takes the diamond deal', async () => {
        await stubSrBotLog(page);
        await stubAlreadyCaughtPokemonByName(page, true);
        await grantToken(page, 1);
        const tokensBefore = await page.evaluate(getTokens);
        const diamondsBefore = await page.evaluate(getDiamonds);
        await tickSrBotMode(page, 'trade');

        expect(await page.evaluate(getTokens)).toBe(tokensBefore);
        expect(await page.evaluate(getDiamonds)).toBe(diamondsBefore);
        expect(await page.evaluate(() => localSettings().state)).toBe(false);
        expect(filterResourceErrors(errors)).toEqual([]);
    });

    test('with no Palaeontologist Token, trades nothing', async () => {
        await stubSrBotLog(page);
        await stubShinyCaughtToAlwaysFalse(page);
        await grantToken(page, 0);
        const tokensBefore = await page.evaluate(getTokens);
        await tickSrBotMode(page, 'trade');

        expect(await page.evaluate(getTokens)).toBe(tokensBefore);
        expect(await page.evaluate(() => localSettings().state)).toBe(false);
        expect(filterResourceErrors(errors)).toEqual([]);
    });

    test('fossil lab is ignored', async () => {
        const fossil = 'Helix_fossil';

        await stubSrBotLog(page);
        await stubShinyCaughtToAlwaysFalse(page);
        await grantToken(page, 0);
        await grantFossil(page, fossil, 1);
        const fossilsBefore = await page.evaluate((fossil) => player.itemList[fossil](), fossil);
        await tickSrBotMode(page, 'trade');

        expect(await page.evaluate((fossil) => player.itemList[fossil](), fossil)).toBe(fossilsBefore);
        expect(await page.evaluate(() => localSettings().state)).toBe(false);
        expect(filterResourceErrors(errors)).toEqual([]);
    });

    test('while on a route, returns immediately', async () => {
        await page.evaluate(() => MapHelper.moveToRoute(1, GameConstants.Region.kanto));
        await stubShinyCaughtToAlwaysFalse(page);
        await grantToken(page, 1);
        const tokensBefore = await page.evaluate(getTokens);
        await tickSrBotMode(page, 'trade');

        expect(await page.evaluate(getTokens)).toBe(tokensBefore);
        expect(filterResourceErrors(errors)).toEqual([]);
    });
});
