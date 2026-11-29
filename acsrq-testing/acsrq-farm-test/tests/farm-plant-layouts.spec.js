const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterFarmMode, setFarmPlantSetting, setPlot, clearAllPlots, unlockAllPlots,
    getPlot, tickFarmBotOnce, pauseFarmBotInterval,
} = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// The 'S+C'/'S+L'/'S+L+C' layout keys are BerryType IDs (65=Apicot,
// 40=Yache, 19=Lum - confirmed against src/modules/enums/BerryType.ts), not
// the literal letters in the layout's name.
test.describe('Farm Bot plantBot - layout modes (S+C / S+L / S+L+C, +P variant)', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterFarmMode(page);
        await unlockAllPlots(page);
        await page.evaluate(() => {
            [BerryType.Apicot, BerryType.Yache, BerryType.Lum, BerryType.Petaya, BerryType.Starf].forEach((id) => {
                App.game.farming.berryList[id](999);
                App.game.farming.unlockedBerries[id](true);
            });
        });
        await pauseFarmBotInterval(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    // plantLayout() sorts a layout's berry groups by growthTime[3]
    // descending and only ever plants the first (longest-growing) group
    // unconditionally; every later group is gated on the first group's
    // remaining time-to-ripen, so a single tick on a freshly cleared farm
    // only plants the anchor group.
    test("'S+C' plants only the longer-growing Apicot group on the first tick, leaving the Yache group empty", async () => {
        errors.length = 0;
        await clearAllPlots(page);
        await setFarmPlantSetting(page, 'S+C');

        await tickFarmBotOnce(page);

        const apicotPlot = await getPlot(page, 5); // 'S+C' group 65's plots: [5,6,7,8,9,15,16,17,18,19]
        const yachePlot = await getPlot(page, 0); // 'S+C' group 40's plots: [0,1,2,3,...]
        expect(apicotPlot.berryName).toBe('Apicot');
        expect(yachePlot.isEmpty).toBe(true);
        expect(errors).toEqual([]);
    });

    // Once the anchor's remaining time-to-ripen drops to (or below) the
    // secondary berry's own full grow time, plantLayout lets the secondary
    // group get planted too - this is the bot's "finish planting in sync"
    // timing logic. Growth times are read live rather than hardcoded.
    test('Yache group gets planted once the Apicot anchor is close enough to ripening', async () => {
        errors.length = 0;
        const [apicotGrowth3, yacheGrowth3] = await page.evaluate(() => [
            App.game.farming.berryData[BerryType.Apicot].growthTime[3],
            App.game.farming.berryData[BerryType.Yache].growthTime[3],
        ]);
        await setPlot(page, 5, { age: apicotGrowth3 - yacheGrowth3 });

        await tickFarmBotOnce(page);

        const yachePlot = await getPlot(page, 0);
        expect(yachePlot.berryName).toBe('Yache');
        expect(errors).toEqual([]);
    });

    // A ripe stray berry sitting on a group's indicator plot (its
    // plots[0]) would otherwise permanently block that whole group from
    // ever being replanted, since plantLayout only checks plots[0]'s
    // emptiness. The harvest-stray-berries pass that runs before
    // plantLayout() exists specifically to clear this case.
    test('harvests a stray ripe berry sitting on a group indicator plot, unblocking that group\'s replant on the same tick', async () => {
        errors.length = 0;
        await clearAllPlots(page);
        await setFarmPlantSetting(page, 'S+C');
        await tickFarmBotOnce(page); // re-establishes the Apicot anchor group from scratch

        const [cheriId, cheriRipeAge] = await page.evaluate(() => [
            BerryType.Cheri,
            App.game.farming.berryData[BerryType.Cheri].growthTime[3] + 1,
        ]);
        await setPlot(page, 5, { berry: cheriId, age: cheriRipeAge }); // stray mutation overwrites the Apicot indicator plot

        await tickFarmBotOnce(page);

        const apicotPlot = await getPlot(page, 5);
        expect(apicotPlot.berryName).toBe('Apicot');
        expect(errors).toEqual([]);
    });

    // The '+P' suffix runs separate, simpler logic that maintains a Petaya
    // (then Starf) berry on plots 7 and 17 regardless of the rest of the
    // layout's timing - the simplest, deterministic case is plot 7 starting
    // empty.
    test("'S+C+P' keeps a Petaya berry on plot 7 once it is empty", async () => {
        errors.length = 0;
        await setPlot(page, 7, { berry: -1, age: 0 });
        await setFarmPlantSetting(page, 'S+C+P');

        await tickFarmBotOnce(page);

        const plot7 = await getPlot(page, 7);
        expect(plot7.berryName).toBe('Petaya');
        expect(errors).toEqual([]);
    });
});
