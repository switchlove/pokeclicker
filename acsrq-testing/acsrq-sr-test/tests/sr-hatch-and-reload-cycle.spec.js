const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterSrTown, setSrBotEnabled, pauseSrBotInterval, tickSrBotMode,
    forceEggReady, getLocalLocalSrSlot, setLocalLocalSrSlot,
    getSaveKey, getPersistedLocalLocalSrSlot,
    stubGenerateShiny, restoreGenerateShiny,
    stubShinyCaughtToAlwaysFalse, restoreShinyCaughtStub,
    stubSrBotLog, getSrBotLogCalls, restoreSrBotLog,
    spySaveStore, getSaveStoreCalls, restoreSaveStore,
    runAndConfirmReload,
    waitForSaveReopened,
} = require('./_helpers');


async function clearEggSlot(page, slot = 0) {
    await page.evaluate((i) => App.game.breeding.eggList[i](new Egg()), slot);
}

async function addHatchablePokemonToSlot0(page) {
    await page.evaluate(() => {
        const candidate = [...App.game.party.caughtPokemon].find((p) => p.isHatchable());
        App.game.breeding.addPokemonToHatchery(candidate);
    });
}

// srBot.hatch / srBot.log (src/acsrq/acsrq-bots/srBot.js) - the logic every
// other mode falls through into once an egg occupies slot 0. Tests in this
// file rely on serial execution and a single shared page: srBot.wasWaiting
// is a module-level flag that's never reset back to false once set, so the
// "not yet ready" test below deliberately runs before the "ready" tests, to
// set it up for them to exercise the `if (srBot.wasWaiting) Save.store(...)`
// branch - matching how the real bot's first wait-then-hatch cycle behaves.
//
// srBot.log's failure branch ends in a real, unforgeable location.reload() -
// the "ready non-shiny hatch...reloads" scenario is covered in a separate,
// isolated-page describe block below rather than here, since surviving that
// reload leaves the SPA back at the save-picker screen.
test.describe('srBot.hatch / srBot.log - shared hatch cycle', () => {
    let page;
    let errors;
    let originalSlot;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSrTown(page);
        originalSlot = await getLocalLocalSrSlot(page);
        await setSrBotEnabled(page, true);
        await pauseSrBotInterval(page);
        await spySaveStore(page);
    });

    test.afterAll(async () => {
        await setLocalLocalSrSlot(page, originalSlot);
        await restoreGenerateShiny(page);
        await restoreSaveStore(page);
        await setSrBotEnabled(page, false);
        await page.close();
    });

    test('an empty slot (type < 0) sets state to 0 and does nothing else', async () => {
        errors.length = 0;
        await clearEggSlot(page, 0);

        await tickSrBotMode(page, 'hatch');

        expect(await page.evaluate(() => localSettings().state)).toBe(0);
        expect(errors).toEqual([]);
    });

    test('a not-yet-ready egg sets wasWaiting without hatching', async () => {
        errors.length = 0;
        await clearEggSlot(page, 0);
        await addHatchablePokemonToSlot0(page);
        const pokemonBefore = await page.evaluate(() => App.game.breeding.eggList[0]().pokemon);

        await tickSrBotMode(page, 'hatch');

        expect(await page.evaluate(() => srBot.wasWaiting)).toBe(true);
        expect(await page.evaluate(() => App.game.breeding.eggList[0]().pokemon)).toBe(pokemonBefore);
        expect(errors).toEqual([]);
    });

    test('a ready non-shiny hatch calls Save.store via the wasWaiting gate before reaching srBot.log', async () => {
        errors.length = 0;
        await stubSrBotLog(page);
        await forceEggReady(page, { slot: 0 });
        await stubGenerateShiny(page, false);
        await page.evaluate(() => { window.__srSaveStoreCalls = 0; });
        const pokemon = await page.evaluate(() => App.game.breeding.eggList[0]().pokemon);

        await tickSrBotMode(page, 'hatch');

        expect(await getSaveStoreCalls(page)).toBe(1);
        const logCalls = await getSrBotLogCalls(page);
        expect(logCalls).toEqual([[pokemon]]);
        expect(errors).toEqual([]);

        await restoreSrBotLog(page);
    });

    test('a ready shiny hatch resets localLocal[5], persists via the shiny branch, and does not reload', async () => {
        errors.length = 0;
        await clearEggSlot(page, 0);
        await addHatchablePokemonToSlot0(page);
        await tickSrBotMode(page, 'hatch'); // not yet ready - sets wasWaiting again (already true)
        await forceEggReady(page, { slot: 0 });
        await stubGenerateShiny(page, true);

        // No .catch() here, unlike the reload-survival describe block below -
        // if this unexpectedly reloaded, tickSrBotMode's evaluate would
        // reject ("Execution context was destroyed"), failing the test.
        await tickSrBotMode(page, 'hatch');

        const after = await getLocalLocalSrSlot(page);
        expect(after[1]).toBe('');
        expect(after[2]).toBe(0);
        expect(errors).toEqual([]);
    });
});

test.describe('srBot.hatch / srBot.log - non-shiny hatch reload survival', () => {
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

    test('a ready non-shiny hatch increments srCount, persists it, triggers a real reload, and re-opens the save', async () => {
        await clearEggSlot(page, 0);
        await addHatchablePokemonToSlot0(page);
        await forceEggReady(page, { slot: 0 });
        await stubGenerateShiny(page, false);
        // srBot.log's shiny check (alreadyCaughtPokemonByName(name, true)) reads
        // the PARTY ENTRY's shiny status after the hatch already happened.
        // Since the fixture is a near-complete shiny dex (1214/1215 shiny),
        // virtually any hatchable Pokemon's existing entry is already shiny,
        // so that check would return TRUE, taking the "shiny caught" branch
        // rather than the "non-shiny/reload" branch we want to exercise.
        // Stub it to always return false so the reload branch is triggered.
        await stubShinyCaughtToAlwaysFalse(page);
        const saveKey = await getSaveKey(page);
        const before = Number((await getLocalLocalSrSlot(page))[2]) || 0;
        // localLocal[5][2] defaults to '' (empty string), and srBot() dispatcher
        // does `srCount = localLocal[5][2] ?? 0` - but ?? doesn't coerce '' to 0.
        // ++'' = 1 in JS (ToNumber('') = 0, +1 = 1), so the count itself
        // increments correctly, but initialize explicitly for clarity.
        await page.evaluate(() => { window.srCount = Number(localLocal[5][2]) || 0; });

        await runAndConfirmReload(page, () => tickSrBotMode(page, 'hatch'));
        await waitForSaveReopened(page);

        const after = await getPersistedLocalLocalSrSlot(page, saveKey);
        expect(Number(after[2])).toBe(before + 1);
    });
});
