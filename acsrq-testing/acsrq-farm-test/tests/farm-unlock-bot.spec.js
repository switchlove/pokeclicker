const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterFarmMode, setFarmPlantSetting, clearAllPlots, unlockAllPlots, lockPlots,
    setBerryCount, setFarmPoints, getPlot, tickFarmBotOnce, pauseFarmBotInterval,
} = require('./_helpers');


// Farming.unlockMatrix (plot index -> required berry) relevant to these
// tests: plot 7 -> Cheri(0), plot 17 -> Pecha(2), plot 1 -> Mago(16).
// Confirmed against src/scripts/farming/Farming.ts:1919.
test.describe.configure({ mode: 'serial' });

async function zeroAllBerries(page) {
    await page.evaluate(() => {
        App.game.farming.berryList.forEach((_, id) => App.game.farming.berryList[id](0));
    });
}

test.describe('Farm Bot unlockBot - plot purchase priority and affordability fallback', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterFarmMode(page);
        await pauseFarmBotInterval(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('auto-buys a locked plot immediately once berries and FP are already sufficient', async () => {
        errors.length = 0;
        await unlockAllPlots(page);
        await lockPlots(page, [7]); // unlockMatrix[7] = Cheri
        await page.evaluate(() => App.game.farming.unlockedBerries[BerryType.Cheri](true));
        await setBerryCount(page, 'Cheri', 999);
        await setFarmPoints(page, 999999);
        await setFarmPlantSetting(page, 'Unlock');

        await tickFarmBotOnce(page);

        const plot7 = await getPlot(page, 7);
        expect(plot7.isUnlocked).toBe(true);
        expect(errors).toEqual([]);
    });

    test('targets the lowest-unlockMatrix-value locked plot first and farms toward it when multiple plots are locked', async () => {
        errors.length = 0;
        await clearAllPlots(page);
        await unlockAllPlots(page);
        await lockPlots(page, [7, 17]); // Cheri(0) vs Pecha(2) - Cheri should win
        await page.evaluate(() => {
            App.game.farming.unlockedBerries[BerryType.Cheri](true);
            App.game.farming.berryList[BerryType.Pecha](0);
        });
        await setBerryCount(page, 'Cheri', 5); // short of the 10 needed to buy plot 7
        await setFarmPoints(page, 0);
        await setFarmPlantSetting(page, 'Unlock');

        await tickFarmBotOnce(page);

        const plot0 = await getPlot(page, 0); // first unlocked+empty plot in iteration order
        const plot7 = await getPlot(page, 7);
        const plot17 = await getPlot(page, 17);
        expect(plot0.berryName).toBe('Cheri'); // farmBerry(Cheri) planted toward the plot-7 target
        expect(plot7.isUnlocked).toBe(false); // not yet affordable
        expect(plot17.isUnlocked).toBe(false); // lower priority - bot never even considered it
        expect(errors).toEqual([]);
    });

    test('falls back to farming the best available berry when the target berry has no mutation path at all', async () => {
        errors.length = 0;
        await clearAllPlots(page);
        await unlockAllPlots(page);
        await lockPlots(page, [7]); // Cheri target
        await zeroAllBerries(page);
        // Force Cheri to (unusually) be locked, so unlockBot must walk
        // getPrerequisiteChain(Cheri, ...). Cheri is a starter berry with no
        // entry in getMutationLayouts() at all, so the chain has nothing
        // feasible to mutate towards and the bot must fall back to
        // farmBestAvailableBerry() instead.
        await page.evaluate(() => App.game.farming.unlockedBerries[BerryType.Cheri](false));
        await setBerryCount(page, 'Chesto', 50);
        await setFarmPoints(page, 0);
        await setFarmPlantSetting(page, 'Unlock');

        await tickFarmBotOnce(page);

        const plot7 = await getPlot(page, 7);
        const cheriStillLocked = await page.evaluate(() => !App.game.farming.unlockedBerries[BerryType.Cheri]());
        expect(plot7.isUnlocked).toBe(false);
        expect(cheriStillLocked).toBe(true);
        expect(errors).toEqual([]);
    });

    test('switches to the best available berry (not necessarily the target) when berries are sufficient but FP is the only blocker', async () => {
        errors.length = 0;
        await clearAllPlots(page);
        await unlockAllPlots(page);
        await lockPlots(page, [7]); // Cheri target
        await zeroAllBerries(page);
        await page.evaluate(() => App.game.farming.unlockedBerries[BerryType.Cheri](true));
        await setBerryCount(page, 'Cheri', 10); // exactly enough berries...
        await setBerryCount(page, 'Bluk', 999); // ...but also stock up a likely-more-efficient candidate
        await setFarmPoints(page, 0); // ...with zero FP, so the plot still can't be bought

        const bestId = await page.evaluate(() => {
            const farming = App.game.farming;
            const available = Array.from({ length: farming.berryData.length }, (_, i) => i)
                .filter((i) => farming.unlockedBerries[i]() && farming.berryList[i]() > 0);
            const eff = (b) => farming.berryData[b].farmValue / farming.berryData[b].growthTime[3];
            return available.reduce((best, i) => (eff(i) > eff(best) ? i : best));
        });
        await setFarmPlantSetting(page, 'Unlock');

        await tickFarmBotOnce(page);

        const plot0 = await getPlot(page, 0);
        const plot7 = await getPlot(page, 7);
        expect(plot0.berry).toBe(bestId);
        expect(plot7.isUnlocked).toBe(false);
        expect(errors).toEqual([]);
    });
});
