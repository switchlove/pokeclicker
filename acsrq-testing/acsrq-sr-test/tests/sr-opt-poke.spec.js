const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterSrTown, setSrBotEnabled, pauseSrBotInterval, tickSrBotMode,
    seedShopPokemon, removeSeededShopPokemon, stubSrBotLog, restoreSrBotLog,
    findNotYetShinyCaughtPokemonName, filterResourceErrors,
} = require('./_helpers');


async function getQuestPoints(page) {
    return page.evaluate(() => App.game.wallet.currencies[GameConstants.Currency.questPoint]());
}

async function setQuestPoints(page, amount) {
    await page.evaluate((a) => App.game.wallet.currencies[GameConstants.Currency.questPoint](a), amount);
}

// srBot.poke: buys the first affordable, uncaught-shiny PokemonItem from any
// Shop in the player's current town, provided the player isn't on a route.
test.describe('srBot.poke - Pokemon Shop soft reset mode', () => {
    let page;
    let errors;
    let notShinyName;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSrTown(page, { town: 'Vermilion City' });
        await setSrBotEnabled(page, true);
        await pauseSrBotInterval(page);
        // The shared fixture is a near-complete shiny living dex (1214/1215
        // party Pokemon already shiny-caught) - 'Bulbasaur' et al. are
        // already shiny there, so srBot.poke's eligibility filter would
        // exclude a hardcoded name. Use whichever real name isn't yet.
        notShinyName = await findNotYetShinyCaughtPokemonName(page);
    });

    test.afterAll(async () => {
        await setSrBotEnabled(page, false);
        await page.close();
    });

    test.beforeEach(async () => {
        errors.length = 0;
        await page.evaluate(() => MapHelper.moveToTown('Vermilion City'));
    });

    test('with an affordable uncaught-shiny shop Pokemon, buys it and sets state to true', async () => {
        // Buying for real rolls real shininess (PokemonFactory.generateShiny) -
        // on the near-certain non-shiny outcome, srBot.log would reach its
        // real, unforgeable location.reload(). Stub srBot.log so this test
        // can verify the purchase itself without depending on (or surviving)
        // that real reload - the purchase/state mutation already happened by
        // the time srBot.log is reached.
        await stubSrBotLog(page);
        await seedShopPokemon(page, { name: notShinyName, price: 1 });
        const before = await getQuestPoints(page);

        await tickSrBotMode(page, 'poke');

        const after = await getQuestPoints(page);
        expect(after).toBeLessThan(before);
        expect(await page.evaluate(() => localSettings().state)).toBe(true);
        expect(filterResourceErrors(errors)).toEqual([]);

        await restoreSrBotLog(page);
        await removeSeededShopPokemon(page);
    });

    test('while on a route, returns immediately', async () => {
        await seedShopPokemon(page, { name: notShinyName, price: 1 });
        await page.evaluate(() => MapHelper.moveToRoute(1, GameConstants.Region.kanto));
        const before = await getQuestPoints(page);

        await tickSrBotMode(page, 'poke');

        expect(await getQuestPoints(page)).toBe(before);
        expect(filterResourceErrors(errors)).toEqual([]);

        await removeSeededShopPokemon(page);
    });

    test('in a town with no Shop instances, returns immediately', async () => {
        await seedShopPokemon(page, { name: notShinyName, price: 1 });
        const before = await getQuestPoints(page);
        await page.evaluate(() => {
            window.__srOrigTownContent = player.town.content;
            player.town.content = player.town.content.filter((c) => !(c instanceof Shop));
        });

        await tickSrBotMode(page, 'poke');

        expect(await getQuestPoints(page)).toBe(before);
        expect(filterResourceErrors(errors)).toEqual([]);

        await page.evaluate(() => { player.town.content = window.__srOrigTownContent; delete window.__srOrigTownContent; });
        await removeSeededShopPokemon(page);
    });

    test('with no affordable/eligible items, performs no purchase and sets state to false', async () => {
        await seedShopPokemon(page, { name: notShinyName, price: 1 });
        const before = await getQuestPoints(page);
        await setQuestPoints(page, 0);

        await tickSrBotMode(page, 'poke');

        expect(await getQuestPoints(page)).toBe(0);
        expect(await page.evaluate(() => localSettings().state)).toBe(false);
        expect(filterResourceErrors(errors)).toEqual([]);

        await setQuestPoints(page, before);
        await removeSeededShopPokemon(page);
    });
});
