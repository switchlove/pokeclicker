const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterBreedingContext,
    setBreedingBotEnabled,
    setBreedingOpt,
    setTypedEggOpt,
    setFossilOpt,
    setMinBreedAttack,
    resetHatchery,
    tickBreedingBotOnce,
    pauseBreedingBotInterval,
    grantMysteryEgg,
    clearMysteryEgg,
    grantTypedEgg,
    clearTypedEgg,
    grantFossil,
    clearFossil,
    countFilledHatcherySlots,
    getBreedingOpt,
    setHatcheryFilter,
    setHatcherySort,
    resetHatcheryFilters,
    getHatcheryPokemon,
} = require('./_helpers');

// autoBreed (src/acsrq/acsrq-bots/breedingBot.js) is an async function driven
// by a setInterval. Each test below pauses that interval after the beforeAll
// setup, then drives individual ticks with tickBreedingBotOnce() for fully
// deterministic assertions. resetHatchery() empties all egg slots before each
// scenario so tests don't bleed state into each other.


test.describe.configure({ mode: 'serial' });

test.describe('none mode — hatch and fill from party', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterBreedingContext(page);
        await setBreedingBotEnabled(page, true);
        await pauseBreedingBotInterval(page);
    });

    test.afterAll(async () => { await page.close(); });

    test('a tick with a free hatchery slot adds a Pokémon to the hatchery', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await setBreedingOpt(page, 'none');

        await tickBreedingBotOnce(page);

        expect(await countFilledHatcherySlots(page)).toBeGreaterThan(0);
        expect(await getBreedingOpt(page)).toBe('none');
        expect(errors).toEqual([]);
    });

    test('a tick with all hatchery slots full only hatches — does not error or auto-disable', async () => {
        errors.length = 0;
        // Fill all 4 slots by ticking four times with empty hatchery each time.
        for (let i = 0; i < 4; i++) {
            await tickBreedingBotOnce(page);
        }
        // Now all slots are occupied; one more tick should not crash.
        await tickBreedingBotOnce(page);

        expect(await getBreedingOpt(page)).toBe('none');
        expect(errors).toEqual([]);
    });
});

test.describe('attack mode — breed Pokémon below an attack threshold', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterBreedingContext(page);
        await setBreedingBotEnabled(page, true);
        await pauseBreedingBotInterval(page);
    });

    test.afterAll(async () => { await page.close(); });

    test('a tick adds a Pokémon when eligible Pokémon are below the threshold', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await setBreedingOpt(page, 'attack');
        // The shared save has many Pokémon; set a high threshold so at least
        // one qualifies.
        await setMinBreedAttack(page, 999999);

        await tickBreedingBotOnce(page);

        expect(await countFilledHatcherySlots(page)).toBeGreaterThan(0);
        expect(await getBreedingOpt(page)).toBe('attack');
        expect(errors).toEqual([]);
    });

    test('a tick auto-disables to none when no Pokémon are below the threshold', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await setBreedingOpt(page, 'attack');
        // Threshold of 0 means no Pokémon qualifies — minimum possible attack is 1.
        await setMinBreedAttack(page, 0);

        await tickBreedingBotOnce(page);

        expect(await getBreedingOpt(page)).toBe('none');
        expect(await countFilledHatcherySlots(page)).toBe(0);
        expect(errors).toEqual([]);
    });
});

test.describe('mystery egg mode — use Mystery Eggs', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterBreedingContext(page);
        await setBreedingBotEnabled(page, true);
        await pauseBreedingBotInterval(page);
    });

    test.afterAll(async () => { await page.close(); });

    test('a tick uses one Mystery Egg when at least one is available', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await grantMysteryEgg(page, 1);
        await setBreedingOpt(page, 'mystery');

        await tickBreedingBotOnce(page);

        const remaining = await page.evaluate(() => player.itemList.Mystery_egg());
        expect(remaining).toBe(0);
        expect(await getBreedingOpt(page)).toBe('mystery');
        expect(errors).toEqual([]);
    });

    test('a tick auto-disables to none when no Mystery Eggs remain', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await clearMysteryEgg(page);
        await setBreedingOpt(page, 'mystery');

        await tickBreedingBotOnce(page);

        expect(await getBreedingOpt(page)).toBe('none');
        expect(errors).toEqual([]);
    });
});

test.describe('typed egg mode — use a typed egg (e.g. Grass egg)', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterBreedingContext(page);
        await setBreedingBotEnabled(page, true);
        await pauseBreedingBotInterval(page);
    });

    test.afterAll(async () => { await page.close(); });

    test('a tick uses one Grass egg when configured and at least one is available', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await grantTypedEgg(page, 'grass', 1);
        await setBreedingOpt(page, 'typed');
        await setTypedEggOpt(page, 'grass');

        await tickBreedingBotOnce(page);

        const remaining = await page.evaluate(() => player._itemList['Grass_egg']());
        expect(remaining).toBe(0);
        expect(await getBreedingOpt(page)).toBe('typed');
        expect(errors).toEqual([]);
    });

    test('a tick auto-disables to none when no typed eggs remain', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await clearTypedEgg(page, 'grass');
        await setBreedingOpt(page, 'typed');
        await setTypedEggOpt(page, 'grass');

        await tickBreedingBotOnce(page);

        expect(await getBreedingOpt(page)).toBe('none');
        expect(errors).toEqual([]);
    });
});

test.describe('fossil mode — revive fossils via GenericDeal', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterBreedingContext(page);
        await setBreedingBotEnabled(page, true);
        await pauseBreedingBotInterval(page);
    });

    test.afterAll(async () => { await page.close(); });

    test('a tick revives a Helix Fossil via its GenericDeal when one is available', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await grantFossil(page, 'Helix Fossil', 1);
        await setBreedingOpt(page, 'fossil');
        await setFossilOpt(page, 'Helix Fossil');

        await tickBreedingBotOnce(page);

        // The fossil GenericDeal revives the Pokémon directly into the party
        // (not into a hatchery egg slot), so the correct assertion is that the
        // fossil was consumed and the bot did NOT auto-disable.
        const remaining = await page.evaluate(() => {
            const item = UndergroundItems.list.find(
                (i) => i.valueType === UndergroundItemValueType.Fossil && i.name === 'Helix Fossil',
            );
            return item ? player.itemList[item.itemName]() : -1;
        });
        expect(remaining).toBe(0);
        expect(await getBreedingOpt(page)).toBe('fossil');
        expect(errors).toEqual([]);
    });

    test('a tick auto-disables to none when no fossils remain', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await clearFossil(page, 'Helix Fossil');
        await setBreedingOpt(page, 'fossil');
        await setFossilOpt(page, 'Helix Fossil');

        await tickBreedingBotOnce(page);

        expect(await getBreedingOpt(page)).toBe('none');
        expect(errors).toEqual([]);
    });
});

test.describe('none mode — respects hatchery modal filters', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterBreedingContext(page);
        await setBreedingBotEnabled(page, true);
        await pauseBreedingBotInterval(page);
        await setBreedingOpt(page, 'none');
    });

    test.afterEach(async () => { await resetHatcheryFilters(page); });

    test.afterAll(async () => { await page.close(); });

    test('shiny-only filter: only shiny Pokémon are added to the hatchery', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await setHatcheryFilter(page, 'breedingShinyFilter', 1);
        const hasHatchableShiny = await page.evaluate(
            () => App.game.party.caughtPokemon.some((p) => p.shiny && p.isHatchable()),
        );

        await tickBreedingBotOnce(page);

        const added = await getHatcheryPokemon(page);
        expect(added.length).toBe(hasHatchableShiny ? 1 : 0);
        expect(added.every((p) => p.shiny)).toBe(true);
        expect(errors).toEqual([]);
    });

    test('non-shiny filter + attack sort: adds the strongest non-shiny, never a shiny', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await setHatcheryFilter(page, 'breedingShinyFilter', 0);
        await setHatcherySort(page, 2 /* SortOptions.attack */, true);

        await tickBreedingBotOnce(page);

        const added = await getHatcheryPokemon(page);
        expect(added.length).toBe(1);
        expect(added[0].shiny).toBe(false);
        const strongerExists = await page.evaluate((atk) => App.game.party.caughtPokemon
            .some((p) => !p.shiny && p.isHatchable() && p.attack > atk), added[0].attack);
        expect(strongerExists).toBe(false);
        expect(errors).toEqual([]);
    });

    test('region filter: only Pokémon native to the selected region are added', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await setHatcheryFilter(page, 'breedingRegionFilter', 1 << 0 /* Kanto */);

        await tickBreedingBotOnce(page);

        const added = await getHatcheryPokemon(page);
        expect(added.length).toBe(1);
        expect(added[0].region).toBe(0);
        expect(errors).toEqual([]);
    });

    test('a filter that matches nothing adds nothing and leaves none mode on', async () => {
        errors.length = 0;
        await resetHatchery(page);
        await setHatcheryFilter(page, 'breedingIDFilter', 99999);

        await tickBreedingBotOnce(page);

        expect(await countFilledHatcherySlots(page)).toBe(0);
        expect(await getBreedingOpt(page)).toBe('none');
        expect(errors).toEqual([]);
    });
});
