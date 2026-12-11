const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterSrTown, setSrBotEnabled, pauseSrBotInterval, tickSrBotMode, setSrOpt,
    setEvoOpts, setEvoItemCount, findEvoCandidate,
    stubSrBotLog, restoreSrBotLog, stubShinyCaughtToAlwaysFalse, restoreShinyCaughtStub, filterResourceErrors,
} = require('./_helpers');


// srBot.evo: finds the first party Pokemon with a stone-evolution that's
// satisfied and not yet shiny-caught (across whichever stones evoOpts'
// regex - default '' = All - matches and the player owns), then useStones().
test.describe('srBot.evo - Evolution Stone soft reset mode', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterSrTown(page);
        await setSrBotEnabled(page, true);
        await pauseSrBotInterval(page);
        // evoOpts/evoItemCount's settings rows are only visible (per their
        // knockout `visible` bindings) while srOpts is set to 'evo' - set it
        // first so these mode-specific inputs aren't hidden when interacted with.
        await setSrOpt(page, 'evo');
        await setEvoItemCount(page, 1);
    });

    test.afterAll(async () => {
        await setSrBotEnabled(page, false);
        await page.close();
    });

    test.beforeEach(async () => {
        errors.length = 0;
        await setEvoOpts(page, '');
        // Evolving a stone candidate for real inherits the base Pokemon's
        // (non-shiny, given this fixture) shininess - on that near-certain
        // outcome srBot.log would reach its real, unforgeable
        // location.reload(). Stub it out for every test in this file (it's a
        // no-op for the tests that never reach log anyway).
        await stubSrBotLog(page);
    });

    test.afterEach(async () => {
        await restoreSrBotLog(page);
    });

    // The shared fixture is a near-complete shiny living dex (1214/1215 party
    // Pokemon already shiny-caught), so virtually every real stone-evolution
    // target is already excluded by srBot.evo's own eligibility filter.
    // Stubbing alreadyCaughtPokemonByName(false) manufactures eligibility
    // across the board so findEvoCandidate can locate a real, otherwise-valid
    // stone+Pokemon pairing to drive useStones() against.
    test('with All stones selected and an eligible candidate, useStones() is invoked and the stone is consumed', async () => {
        await stubShinyCaughtToAlwaysFalse(page);
        const candidate = await findEvoCandidate(page, '');
        expect(candidate).not.toBeNull();
        const before = await page.evaluate((name) => player.itemList[name](), candidate.stoneName);

        await tickSrBotMode(page, 'evo');

        const after = await page.evaluate((name) => player.itemList[name](), candidate.stoneName);
        expect(after).toBe(before - 1);
        expect(await page.evaluate(() => localSettings().state)).toBe(candidate.count);
        expect(filterResourceErrors(errors)).toEqual([]);

        await restoreShinyCaughtStub(page);
    });

    test('evoOpts filters candidates to a single stone', async () => {
        await stubShinyCaughtToAlwaysFalse(page);
        const allCandidate = await findEvoCandidate(page, '');
        expect(allCandidate).not.toBeNull();
        await setEvoOpts(page, allCandidate.stoneName);

        const filteredCandidate = await findEvoCandidate(page, allCandidate.stoneName);
        expect(filteredCandidate).not.toBeNull();
        expect(filteredCandidate.stoneName).toBe(allCandidate.stoneName);

        const otherStoneName = allCandidate.stoneName === 'Fire_stone' ? 'Water_stone' : 'Fire_stone';
        const otherBefore = await page.evaluate((name) => player.itemList[name](), otherStoneName);

        await tickSrBotMode(page, 'evo');

        const otherAfter = await page.evaluate((name) => player.itemList[name](), otherStoneName);
        expect(otherAfter).toBe(otherBefore);
        expect(filterResourceErrors(errors)).toEqual([]);

        await restoreShinyCaughtStub(page);
    });

    // Unlike the two tests above, this one deliberately does NOT stub
    // alreadyCaughtPokemonByName - the fixture's real, unstubbed state
    // already has zero eligible candidates (everything's shiny-caught
    // already), which is exactly the "nothing left to evolve" scenario this
    // test wants to exercise.
    test('no eligible candidates leaves state at 0 with no item usage', async () => {
        await setEvoOpts(page, '');
        const candidate = await findEvoCandidate(page, '');
        expect(candidate).toBeNull();

        await tickSrBotMode(page, 'evo');

        expect(await page.evaluate(() => localSettings().state)).toBe(0);
        expect(filterResourceErrors(errors)).toEqual([]);
    });
});
