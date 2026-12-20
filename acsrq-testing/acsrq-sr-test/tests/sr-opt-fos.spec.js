const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterSrTown, setSrBotEnabled, pauseSrBotInterval, tickSrBotMode, setSrOpt,
    setFossilOpts, grantFossil, findFossilCandidate,
    stubAlreadyCaughtPokemonByName, restoreAlreadyCaughtPokemonByName,
    stubSrBotLog, restoreSrBotLog, filterResourceErrors,
} = require('./_helpers');


const TOWN = 'Cinnabar Island';

// srBot.fos (post-fix) revives an owned, fossilOpts-matching fossil into a
// Pokemon via GenericDeal.use (the current revival mechanism - fossils no
// longer go through the egg/hatchery system), skipping any fossil whose
// revival Pokemon is already shiny-caught. The player must be in the correct
// location for fossil revival (i.e. Cinnabar Island for Helix, Dome, Old Amber)
test.describe('srBot.fos - Fossil soft reset mode', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSrTown(page, { town: TOWN });
        await setSrBotEnabled(page, true);
        await pauseSrBotInterval(page);
        // fossilOpts's settings row is only visible (per its knockout
        // `visible` binding) while srOpts is set to 'fos'.
        await setSrOpt(page, 'fos');
    });

    test.afterAll(async () => {
        await setSrBotEnabled(page, false);
        await page.close();
    });

    test.beforeEach(async () => {
        errors.length = 0;
        await setFossilOpts(page, '');
        // Reviving a fossil for real rolls real shininess (PokemonItem.gain),
        // and on the near-certain non-shiny outcome srBot.log would reach its
        // real, unforgeable location.reload(). Stub it for every test in this
        // file (a no-op for the tests that never reach log anyway).
        await stubSrBotLog(page);
    });

    test.afterEach(async () => {
        await restoreAlreadyCaughtPokemonByName(page);
        await restoreSrBotLog(page);
    });

    // The shared fixture is a near-complete shiny living dex (1214/1215 party
    // Pokemon already shiny-caught), so every real fossil-revival target is
    // already excluded by srBot.fos's own eligibility filter. Stubbing
    // alreadyCaughtPokemonByName(false) manufactures eligibility across the
    // board so findFossilCandidate can locate a real, otherwise-valid fossil.
    test('with an owned, eligible fossil, GenericDeal.use revives it and srBot.log records the result', async () => {
        await stubAlreadyCaughtPokemonByName(page, false);
        const candidate = await findFossilCandidate(page, '');
        expect(candidate).not.toBeNull();
        const before = await page.evaluate((name) => player.itemList[name](), candidate.fossilItemName);

        await tickSrBotMode(page, 'fos');

        const after = await page.evaluate((name) => player.itemList[name](), candidate.fossilItemName);
        expect(after).toBe(before - 1);
        expect(await page.evaluate(() => localSettings().state)).toBe(true);
        expect(filterResourceErrors(errors)).toEqual([]);
    });

    test('fossilOpts filters to a single fossil', async () => {
        await stubAlreadyCaughtPokemonByName(page, false);
        const allCandidate = await findFossilCandidate(page, '');
        expect(allCandidate).not.toBeNull();
        await setFossilOpts(page, allCandidate.fossilName);

        const otherFossilItemName = allCandidate.fossilItemName === 'Helix_fossil' ? 'Dome_fossil' : 'Helix_fossil';
        const otherBefore = await page.evaluate((name) => player.itemList[name](), otherFossilItemName);

        await tickSrBotMode(page, 'fos');

        const otherAfter = await page.evaluate((name) => player.itemList[name](), otherFossilItemName);
        expect(otherAfter).toBe(otherBefore);
        expect(filterResourceErrors(errors)).toEqual([]);
    });

    test('skips a fossil whose revival Pokemon is already shiny-caught', async () => {
        await stubAlreadyCaughtPokemonByName(page, true);

        await tickSrBotMode(page, 'fos');

        expect(await page.evaluate(() => localSettings().state)).toBe(false);
        expect(filterResourceErrors(errors)).toEqual([]);
    });

    test('with no eligible/affordable fossils, performs no trade and sets state to false', async () => {
        const counts = {};
        for (const name of ['Helix_fossil', 'Dome_fossil', 'Old_amber']) {
            counts[name] = await page.evaluate((n) => player.itemList[n](), name);
            await grantFossil(page, name, 0);
        }

        await tickSrBotMode(page, 'fos');

        expect(await page.evaluate(() => localSettings().state)).toBe(false);
        expect(filterResourceErrors(errors)).toEqual([]);

        for (const [name, amount] of Object.entries(counts)) {
            await grantFossil(page, name, amount);
        }
    });

    test('only revive fossils available in the current area', async () => {
        await stubAlreadyCaughtPokemonByName(page, false);
        await grantFossil(page, 'Skull_fossil', 1);
        const fossilCount = await page.evaluate(() => player.itemList.Skull_fossil());
        await setFossilOpts(page, 'Skull Fossil');
        await tickSrBotMode(page, 'fos');

        expect(await page.evaluate(() => player.itemList.Skull_fossil())).toBe(fossilCount);
        expect(await page.evaluate(() => localSettings().state)).toBe(false);
        expect(filterResourceErrors(errors)).toEqual([]);
    });
});
