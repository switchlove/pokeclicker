const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterFarmMode, setFarmPlantSetting, clearAllPlots, unlockAllPlots, lockPlots, setPlots,
    setBerryCount, setFarmPoints, getPlot, tickFarmBotOnce, pauseFarmBotInterval,
    FARM_PLOT_COUNT,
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

    // Moving on from one target to the next. With the corners (0 Kelpsy, 4
    // Qualot, 20 Grepa, 24 Hondew) locked, the next target is plot 0's Kelpsy,
    // which unlockBot mutates with the 'Kelpsy' layout: Chesto on 3/15/18 and
    // Persim on 6/9/21 (Persim ripens later, so it's the anchor planted first).
    test.describe('moving on to the next target', () => {
        const CORNERS = [0, 4, 20, 24];
        const PERSIM_PLOTS = [6, 9, 21];

        // Freeze the game's own farm tick so plots don't age, wither or mutate
        // between the staged state and the bot tick.
        test.beforeAll(async () => {
            await page.evaluate(() => {
                window.__acsrqFarmUpdate = App.game.farming.update;
                App.game.farming.update = () => {};
            });
        });

        test.afterAll(async () => {
            await page.evaluate(() => {
                App.game.farming.update = window.__acsrqFarmUpdate;
            });
        });

        async function stageKelpsyNext(extraLocked = []) {
            await clearAllPlots(page);
            await unlockAllPlots(page);
            await lockPlots(page, [...CORNERS, ...extraLocked]);
            await zeroAllBerries(page);
            await page.evaluate(() => App.game.farming.unlockedBerries[BerryType.Kelpsy](false));
            await setBerryCount(page, 'Chesto', 50);
            await setBerryCount(page, 'Persim', 50);
        }

        async function getAllPlots() {
            const plots = [];
            for (let i = 0; i < FARM_PLOT_COUNT; i++) {
                // eslint-disable-next-line no-await-in-loop
                plots.push(await getPlot(page, i));
            }
            return plots;
        }

        const pomegRipeAge = () => page.evaluate(() => App.game.farming.berryData[BerryType.Pomeg].growthTime[3] + 100);
        const unlockedPlots = (locked) => [...Array(FARM_PLOT_COUNT).keys()].filter((i) => !locked.includes(i));

        test('harvests ripe leftovers that block the next target\'s mutation layout, then plants it', async () => {
            errors.length = 0;
            await stageKelpsyNext();
            const pomeg = await page.evaluate(() => BerryType.Pomeg);
            await setPlots(page, unlockedPlots(CORNERS), { berry: pomeg, age: await pomegRipeAge() });
            await setPlots(page, [12], { berry: pomeg, age: 100 }); // still growing: can't be harvested yet
            await setFarmPoints(page, 0);
            await setFarmPlantSetting(page, 'Unlock');

            await tickFarmBotOnce(page);

            const plots = await getAllPlots();
            const ripePomeg = plots.map((p, i) => (p.berryName === 'Pomeg' && p.age > 100 ? i : -1)).filter((i) => i >= 0);
            expect(ripePomeg).toEqual([]);
            PERSIM_PLOTS.forEach((i) => expect(plots[i].berryName).toBe('Persim'));
            expect(plots[12]).toMatchObject({ berryName: 'Pomeg', age: 100 });
            expect(await page.evaluate(() => App.game.farming.berryList[BerryType.Pomeg]())).toBeGreaterThan(0);
            expect(errors).toEqual([]);
        });

        test('buys the plot with the harvest instead of replanting the old target, then starts the next one', async () => {
            errors.length = 0;
            const locked = [...CORNERS, 15]; // plot 15 -> Pomeg, the current target
            await stageKelpsyNext([15]);
            const pomeg = await page.evaluate(() => BerryType.Pomeg);
            await setPlots(page, unlockedPlots(locked), { berry: pomeg, age: await pomegRipeAge() });
            await setBerryCount(page, 'Pomeg', 209); // plot 15 costs 210 Pomeg: this harvest pays for it
            await setFarmPoints(page, 999999);
            await setFarmPlantSetting(page, 'Unlock');

            await tickFarmBotOnce(page);

            let plots = await getAllPlots();
            expect(plots[15].isUnlocked).toBe(false); // bought on the next tick
            expect(unlockedPlots(locked).filter((i) => !plots[i].isEmpty)).toEqual([]); // no Pomeg replanted

            await tickFarmBotOnce(page);

            plots = await getAllPlots();
            expect(plots[15].isUnlocked).toBe(true);
            PERSIM_PLOTS.forEach((i) => expect(plots[i].berryName).toBe('Persim'));
            expect(plots.filter((p) => p.berryName === 'Pomeg')).toEqual([]);
            expect(errors).toEqual([]);
        });
    });
});
