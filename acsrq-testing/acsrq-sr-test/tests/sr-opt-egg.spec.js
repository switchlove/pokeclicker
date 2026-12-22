const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterSrTown, setSrBotEnabled, pauseSrBotInterval, tickSrBotMode, setMaxEggs, setSrOpt,
    setHatcheryFilter, resetHatcheryFilters, getHatcheryPokemon,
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

    // Players keep Pokémon out of the hatchery with the Hatchery modal's
    // filters; srBot.egg must pick only what those filters let through
    // (PartyPokemon.isHatchableFiltered), like the Breeding bot and the
    // Hatchery Helpers do.
    test.describe('respects hatchery modal filters', () => {
        test.afterEach(async () => {
            await resetHatcheryFilters(page);
        });

        test('Not Shiny filter: never adds a shiny Pokémon', async () => {
            await setMaxEggs(page, 4);
            await setHatcheryFilter(page, 'breedingShinyFilter', 0);

            await tickSrBotMode(page, 'egg');

            const added = await getHatcheryPokemon(page);
            expect(added.length).toBeGreaterThan(0);
            expect(added.filter((p) => p.shiny)).toEqual([]);
            expect(errors).toEqual([]);
        });

        test('category filter: only the Pokémon in the selected category is added', async () => {
            await setMaxEggs(page, 4);
            // A fresh category, so no Pokémon in the save is already in it.
            const { categoryId, name } = await page.evaluate(() => {
                PokemonCategories.addCategory('SR egg test', '#123456');
                const id = Math.max(...PokemonCategories.categories().map((c) => c.id));
                const pokemon = App.game.party.caughtPokemon.find((p) => p.isHatchable());
                pokemon.addCategory(id);
                return { categoryId: id, name: pokemon.name };
            });

            try {
                await setHatcheryFilter(page, 'breedingCategoryFilter', categoryId);

                await tickSrBotMode(page, 'egg');

                const added = await getHatcheryPokemon(page);
                expect(added.map((p) => p.name)).toEqual([name]);
                expect(errors).toEqual([]);
            } finally {
                await page.evaluate((id) => PokemonCategories.removeCategory(id, true), categoryId);
            }
        });

        test('region filter: only Pokémon native to the selected region are added', async () => {
            await setMaxEggs(page, 4);
            await setHatcheryFilter(page, 'breedingRegionFilter', 1 << 0 /* Kanto */);

            await tickSrBotMode(page, 'egg');

            const added = await getHatcheryPokemon(page);
            expect(added.length).toBeGreaterThan(0);
            expect(added.filter((p) => p.region !== 0)).toEqual([]);
            expect(errors).toEqual([]);
        });

        test('a filter that matches nothing adds nothing and leaves state at 0', async () => {
            await setMaxEggs(page, 4);
            await setHatcheryFilter(page, 'breedingIDFilter', 99999);

            await tickSrBotMode(page, 'egg');

            expect((await slotTypes(page)).filter((t) => t !== -1)).toEqual([]);
            expect(await page.evaluate(() => localSettings().state)).toBe(0);
            expect(errors).toEqual([]);
        });
    });
});
