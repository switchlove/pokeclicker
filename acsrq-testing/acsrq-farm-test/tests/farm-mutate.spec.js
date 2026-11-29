const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterFarmMode, setFarmMutateSetting, setFarmMutateMulch, setPlot, clearAllPlots,
    unlockAllPlots, setBerryCount, setMulchCount, getPlot, tickFarmBotOnce, pauseFarmBotInterval,
} = require('./_helpers');


// 'Spelon' is used throughout instead of e.g. 'Persim' because its
// getMutationLayouts() entry has a single berry group (Tamato, planted on
// every plot) with no secondary group - avoiding the anchor/secondary
// planting-timing mechanic covered separately in farm-plant-layouts.spec.js,
// which would otherwise complicate these mutateBot-specific assertions.
test.describe.configure({ mode: 'serial' });

test.describe('Farm Bot mutateBot - layout planting/harvest and mulch toggle', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterFarmMode(page);
        await unlockAllPlots(page);
        await setBerryCount(page, 'Tamato', 999);
        await setMulchCount(page, 'Surprise_Mulch', 999);
        await pauseFarmBotInterval(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    // mutateBot checks `unlockedBerries[target]()` BEFORE doing any planting:
    // if the target is already unlocked, it resets the dropdown to 'N/A' and
    // fires a completion notification instead of touching any plot. The
    // fixture save (copied from acsrq-dungeon-test) already has Spelon
    // unlocked, which is exactly what exercises this path - so this is
    // tested first, then Spelon is explicitly revoked for the rest of the
    // file so the remaining tests can exercise the actual planting logic.
    test('resets the selection to N/A and plants nothing once the mutation target is already unlocked', async () => {
        errors.length = 0;
        await clearAllPlots(page);
        await page.evaluate(() => App.game.farming.unlockedBerries[BerryType.Spelon](true));
        await setFarmMutateSetting(page, 'Spelon');

        await tickFarmBotOnce(page);

        const plot0 = await getPlot(page, 0);
        const mutateValue = await page.evaluate(() => Settings.getSetting('botstate.mutate').value);
        expect(plot0.isEmpty).toBe(true);
        expect(mutateValue).toBe('N/A');
        expect(errors).toEqual([]);

        await page.evaluate(() => App.game.farming.unlockedBerries[BerryType.Spelon](false));
    });

    test("plants the mutation target's precursor berry (Tamato) across the 'Spelon' layout's plots", async () => {
        errors.length = 0;
        await clearAllPlots(page);
        await setFarmMutateSetting(page, 'Spelon');

        await tickFarmBotOnce(page);

        const plot0 = await getPlot(page, 0);
        const plot24 = await getPlot(page, 24);
        expect(plot0.berryName).toBe('Tamato');
        expect(plot24.berryName).toBe('Tamato');
        expect(errors).toEqual([]);
    });

    // plantAndHarvestLayout salvages any plot about to wither (within 5 age
    // units of growthTime[4]) regardless of which berry it holds - this is
    // independent of the mutation-target-match check below.
    test('salvages a plot about to wither, regardless of which berry it currently holds', async () => {
        errors.length = 0;
        const tamatoGrowth4 = await page.evaluate(() => App.game.farming.berryData[BerryType.Tamato].growthTime[4]);
        await setPlot(page, 0, { age: tamatoGrowth4 - 1 });

        await tickFarmBotOnce(page);

        const plot0 = await getPlot(page, 0);
        expect(plot0.isEmpty).toBe(true);
        expect(errors).toEqual([]);
    });

    // The second harvest condition only fires once a plot's berry already
    // matches the selected mutation TARGET (i.e. the in-game mutation system
    // has already turned the precursor into the target berry) and that
    // berry has ripened. This test simulates that completed mutation
    // directly via setPlot, since farmBot itself never performs the
    // mutation - only the real game's passive mutation system does.
    test('harvests a plot once it has actually mutated into the target berry and ripened', async () => {
        errors.length = 0;
        const [spelonId, spelonRipeAge] = await page.evaluate(() => [
            BerryType.Spelon,
            App.game.farming.berryData[BerryType.Spelon].growthTime[3] + 1,
        ]);
        await setPlot(page, 0, { berry: spelonId, age: spelonRipeAge });

        await tickFarmBotOnce(page);

        const plot0 = await getPlot(page, 0);
        expect(plot0.isEmpty).toBe(true);
        expect(errors).toEqual([]);

        // Harvesting a Spelon berry above goes through the real
        // Farming.harvest() -> gainBerry() -> unlockBerry() chain, which
        // (correctly, mirroring real gameplay) unlocks Spelon as a side
        // effect. That in turn makes mutateBot's own "already unlocked"
        // check fire on the very next tick, resetting botstate.mutate to
        // 'N/A' before the remaining tests run. Undo both so the rest of
        // this file keeps exercising the planting/mulch logic instead.
        await page.evaluate(() => App.game.farming.unlockedBerries[BerryType.Spelon](false));
        await setFarmMutateSetting(page, 'Spelon');
    });

    test('does not apply mulch from the layout when botstate.mutateMulch is false', async () => {
        errors.length = 0;
        // botstate.mutateMulch defaults to true, so the layout's mulch may
        // already have been applied to plot 6 by earlier ticks in this file
        // (plantLayout's mulch step is unconditional once the setting is
        // true and never strips existing mulch when it's later turned off)
        // - clear it explicitly so this test reflects the "off" behavior
        // rather than leftover state from a previous tick.
        await page.evaluate(() => App.game.farming.plotList[6].clearMulch());
        await setFarmMutateMulch(page, false);

        await tickFarmBotOnce(page);

        const mulchPlot = await getPlot(page, 6); // a Surprise_Mulch plot in Spelon's layout
        const noneId = await page.evaluate(() => MulchType.None);
        expect(mulchPlot.mulch).toBe(noneId);
        expect(errors).toEqual([]);
    });

    test('applies Surprise Mulch from the layout once botstate.mutateMulch is true and mulch is in stock', async () => {
        errors.length = 0;
        await setFarmMutateMulch(page, true);

        await tickFarmBotOnce(page);

        const mulchPlot = await getPlot(page, 6);
        const surpriseMulchId = await page.evaluate(() => MulchType.Surprise_Mulch);
        expect(mulchPlot.mulch).toBe(surpriseMulchId);
        expect(errors).toEqual([]);
    });

    // 'Starf' is a valid, non-starter option in the mutate dropdown but has
    // no entry in getMutationLayouts() (Starf is obtained only via the '+P'
    // plot-7/17 rotation in plantBot, not via a mutation layout). Unlike
    // plantBot's analogous "unknown selection" case, mutateBot explicitly
    // guards with `if (!layout) return;`, so this is a clean no-op.
    test('does nothing when the selected berry has no known mutation layout', async () => {
        errors.length = 0;
        await clearAllPlots(page);
        await setFarmMutateSetting(page, 'Starf');

        await tickFarmBotOnce(page);

        const plot0 = await getPlot(page, 0);
        expect(plot0.isEmpty).toBe(true);
        expect(errors).toEqual([]);
    });

    // plantAndHarvestLayout returns early for Kasib without running its harvest
    // forEach, because Kasib mutates from other berries *withering* — harvesting
    // them before they wither would prevent the mutation from ever occurring.
    // This test verifies that near-wither plots are preserved even though they
    // would be swept by the age > growthTime[4] - 5 condition in any other berry.
    test('does not harvest near-wither plots when mutating Kasib', async () => {
        errors.length = 0;
        await clearAllPlots(page);
        // Kasib not yet unlocked so mutateBot proceeds past the "already have it" check.
        // No Kasib berries in stock so hasBerry(Kasib) is false, giving the simpler
        // all-Cheri layout rather than the split Cheri/Kasib layout.
        // Freeze the game's own farm tick: at growthTime[4] - 1 the berries would
        // otherwise wither within a second and randomly replant or clear,
        // making the isEmpty assertions a coin flip unrelated to the bot.
        await page.evaluate(() => {
            App.game.farming.update = () => {};
            App.game.farming.unlockedBerries[BerryType.Kasib](false);
            App.game.farming.berryList[BerryType.Kasib](0);
        });
        const { cheriId, nearWitherAge } = await page.evaluate(() => ({
            cheriId: BerryType.Cheri,
            nearWitherAge: App.game.farming.berryData[BerryType.Cheri].growthTime[4] - 1,
        }));
        await setPlot(page, 0, { berry: cheriId, age: nearWitherAge });
        await setPlot(page, 5, { berry: cheriId, age: nearWitherAge });
        await setBerryCount(page, 'Cheri', 999);
        await setFarmMutateSetting(page, 'Kasib');

        await tickFarmBotOnce(page);

        // The early return means the harvest forEach never ran — both berries stay.
        const plot0 = await getPlot(page, 0);
        const plot5 = await getPlot(page, 5);
        expect(plot0.isEmpty).toBe(false);
        expect(plot5.isEmpty).toBe(false);
        expect(errors).toEqual([]);

        await page.evaluate(() => {
            delete App.game.farming.update; // restore the prototype farm tick
            App.game.farming.unlockedBerries[BerryType.Kasib](true);
        });
    });
});
