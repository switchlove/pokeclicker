const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterSrTown, setSrBotEnabled, pauseSrBotInterval, tickSrBotMode, grantMysteryEgg,
    stubMysteryEggCaughtStatus, restoreMysteryEggCaughtStatus,
    stubAlreadyCaughtPokemonByName, restoreAlreadyCaughtPokemonByName,
    confirmReloadOccurred, getSaveKey, getPersistedLocalSettings,
} = require('./_helpers');

// Mirrors src/modules/enums/CaughtStatus.ts - stub helpers run inside
// page.evaluate(), where the real CaughtStatus global isn't reachable from
// this Node-side test file, so the numeric values are duplicated here.
const CAUGHT_STATUS = { NotCaught: 0, Caught: 1, CaughtShiny: 2 };

async function clearEggSlot(page, slot = 0) {
    await page.evaluate((i) => App.game.breeding.eggList[i](new Egg()), slot);
}

async function isSlotEmpty(page, slot = 0) {
    return page.evaluate((i) => App.game.breeding.eggList[i]().type < 0, slot);
}

// srBot.mys (src/acsrq/acsrq-bots/srBot.js):
//   if (ItemList.Mystery_egg.getCaughtStatus() == CaughtStatus.CaughtShiny) return;
//   if (eggList[0]().type < 0 && player.itemList.Mystery_egg() > 0) {
//       ItemList.Mystery_egg.use();
//       if (alreadyCaughtPokemonByName(eggList[0]().pokemon, true)) { ...reload... }
//   }
//   return srBot.hatch();
test.describe('srBot.mys - Mystery Egg soft reset mode', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSrTown(page);
        await setSrBotEnabled(page, true);
        await pauseSrBotInterval(page);
    });

    test.afterAll(async () => {
        await setSrBotEnabled(page, false);
        await page.close();
    });

    test.beforeEach(async () => {
        errors.length = 0;
        await clearEggSlot(page, 0);
    });

    test.afterEach(async () => {
        await restoreMysteryEggCaughtStatus(page);
        await restoreAlreadyCaughtPokemonByName(page);
    });

    test('with an empty slot and an unspent Mystery Egg, consumes it and falls through to hatch', async () => {
        await stubMysteryEggCaughtStatus(page, CAUGHT_STATUS.Caught);
        await stubAlreadyCaughtPokemonByName(page, false);
        await grantMysteryEgg(page, 3);

        await tickSrBotMode(page, 'mys');

        expect(await page.evaluate(() => player.itemList.Mystery_egg())).toBe(2);
        expect(await isSlotEmpty(page)).toBe(false);
        expect(errors).toEqual([]);
    });

    test('getCaughtStatus() === CaughtShiny short-circuits before touching the egg slot or inventory', async () => {
        await stubMysteryEggCaughtStatus(page, CAUGHT_STATUS.CaughtShiny);
        await grantMysteryEgg(page, 5);

        await tickSrBotMode(page, 'mys');

        expect(await page.evaluate(() => player.itemList.Mystery_egg())).toBe(5);
        expect(await isSlotEmpty(page)).toBe(true);
        expect(errors).toEqual([]);
    });

    test('an already-occupied slot skips the Mystery Egg branch entirely', async () => {
        await stubMysteryEggCaughtStatus(page, CAUGHT_STATUS.Caught);
        await grantMysteryEgg(page, 4);
        await page.evaluate(() => {
            const candidate = [...App.game.party.caughtPokemon].find((p) => p.isHatchable());
            App.game.breeding.addPokemonToHatchery(candidate);
        });

        await tickSrBotMode(page, 'mys');

        expect(await page.evaluate(() => player.itemList.Mystery_egg())).toBe(4);
        expect(errors).toEqual([]);
    });
});

// This scenario reaches a real, unforgeable location.reload() (srBot.mys's
// own early-exit branch, separate from srBot.log's) - isolated in its own
// page/describe block since surviving that reload leaves the SPA back at the
// save-picker screen, unusable for the other tests above sharing one page.
test.describe('srBot.mys - already-caught-shiny mystery hatch reload', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await enterSrTown(page);
        await setSrBotEnabled(page, true);
        await pauseSrBotInterval(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('triggers a real reload and persists localSettings before doing so', async () => {
        await clearEggSlot(page, 0);
        await stubMysteryEggCaughtStatus(page, CAUGHT_STATUS.Caught);
        await stubAlreadyCaughtPokemonByName(page, true);
        await grantMysteryEgg(page, 1);
        const saveKey = await getSaveKey(page);

        await tickSrBotMode(page, 'mys').catch((err) => {
            if (!err.message?.includes('context was destroyed') && !err.message?.includes('Target closed')) {
                throw err;
            }
        });

        expect(await confirmReloadOccurred(page)).toBe(true);
        expect(await page.evaluate(() => sessionStorage.getItem('reload'))).toBe('true');
        expect((await getPersistedLocalSettings(page)).key).toBe(saveKey);
    });
});
