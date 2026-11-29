const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterSrTown, setSrBotEnabled, pauseSrBotInterval, tickSrBotMode, setMaxEggs, setSrOpt,
} = require('./_helpers');


async function clearAllEggSlots(page) {
    await page.evaluate(() => {
        for (let i = 0; i < App.game.breeding.eggList.length; i++) {
            App.game.breeding.eggList[i](new Egg());
        }
    });
}

async function slotTypes(page) {
    return page.evaluate(() => App.game.breeding.eggList.map((e) => e().type));
}

// srBot.egg: while slot 0 is empty, fills hatchery slots (up to maxEggs) from
// the party's hatchable Pokemon, sorted by the normal hatchery sort settings,
// then falls through to srBot.hatch on whatever ends up in slot 0.
test.describe('srBot.egg - Regular Egg soft reset mode', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSrTown(page);
        await setSrBotEnabled(page, true);
        await pauseSrBotInterval(page);
        // maxEggs's settings row is only visible (per its knockout `visible`
        // binding) while srOpts is set to 'egg'.
        await setSrOpt(page, 'egg');
    });

    test.afterAll(async () => {
        await setSrBotEnabled(page, false);
        await page.close();
    });

    test.beforeEach(async () => {
        errors.length = 0;
        await clearAllEggSlots(page);
    });

    test('with open slots and hatchable party candidates, fills up to maxEggs and falls through to hatch', async () => {
        await setMaxEggs(page, 2);

        await tickSrBotMode(page, 'egg');

        const types = await slotTypes(page);
        expect(types[0]).toBeGreaterThanOrEqual(0);
        expect(types[1]).toBeGreaterThanOrEqual(0);
        expect(types[2]).toBe(-1);
        expect(types[3]).toBe(-1);
        expect(errors).toEqual([]);
    });

    test('respects maxEggs - does not fill beyond the configured maximum', async () => {
        await setMaxEggs(page, 1);

        await tickSrBotMode(page, 'egg');

        const types = await slotTypes(page);
        expect(types[0]).toBeGreaterThanOrEqual(0);
        expect(types[1]).toBe(-1);
        expect(errors).toEqual([]);
    });

    test('with slot 0 already occupied, performs no additions and leaves it untouched', async () => {
        await setMaxEggs(page, 4);
        await page.evaluate(() => {
            const candidate = [...App.game.party.caughtPokemon].find((p) => p.isHatchable());
            App.game.breeding.addPokemonToHatchery(candidate);
        });
        const before = await page.evaluate(() => App.game.breeding.eggList[0]().pokemon);

        await tickSrBotMode(page, 'egg');

        const types = await slotTypes(page);
        expect(types[1]).toBe(-1);
        expect(await page.evaluate(() => App.game.breeding.eggList[0]().pokemon)).toBe(before);
        expect(errors).toEqual([]);
    });
});
