const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterFarmMode, setFarmPlantSetting, setPlot, clearAllPlots, unlockAllPlots,
    setBerryCount, getPlot, tickFarmBotOnce, pauseFarmBotInterval, CENTER_PLOT,
} = require('./_helpers');


test.describe.configure({ mode: 'serial' });

test.describe('Farm Bot plantBot - single berry mode', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterFarmMode(page);
        await unlockAllPlots(page);
        await pauseFarmBotInterval(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('plants every unlocked empty plot with the selected berry when the center plot (12) is empty', async () => {
        errors.length = 0;
        await clearAllPlots(page);
        await setBerryCount(page, 'Cheri', 999);
        await setFarmPlantSetting(page, 'Cheri');

        await tickFarmBotOnce(page);

        const center = await getPlot(page, CENTER_PLOT);
        const other = await getPlot(page, 0);
        expect(center.berryName).toBe('Cheri');
        expect(other.berryName).toBe('Cheri');
        expect(errors).toEqual([]);
    });

    // plantBot only ever calls plantAll() from inside the "plot 12 is empty"
    // branch, so plot 12 acts as a literal master switch: if it's already
    // occupied, nothing else gets planted this tick either, even if other
    // plots are empty and berries are in stock.
    test('plants nothing at all when the center plot is already occupied, even if other plots are empty', async () => {
        errors.length = 0;
        await clearAllPlots(page);
        await setPlot(page, CENTER_PLOT, { berry: await page.evaluate(() => BerryType.Chesto), age: 0 });
        await setBerryCount(page, 'Cheri', 999);
        await setFarmPlantSetting(page, 'Cheri');

        await tickFarmBotOnce(page);

        const other = await getPlot(page, 0);
        const center = await getPlot(page, CENTER_PLOT);
        expect(other.isEmpty).toBe(true);
        expect(center.berryName).toBe('Chesto');
        expect(errors).toEqual([]);
    });

    // The harvest-all check runs unconditionally whenever the selected berry
    // is unlocked, regardless of the center-plot gate above - so it sweeps
    // every ripe plot on the whole farm, not just plots holding the selected
    // berry. This is a real (if slightly surprising) production behavior
    // worth pinning down explicitly.
    test('harvests every ripe plot on the farm, not just plots holding the selected berry', async () => {
        errors.length = 0;
        await clearAllPlots(page);
        await setBerryCount(page, 'Cheri', 999);
        await setFarmPlantSetting(page, 'Cheri');
        await tickFarmBotOnce(page); // plants Cheri everywhere via the center-plot gate

        const [cheriRipeAge, chestoRipeAge] = await page.evaluate(() => [
            App.game.farming.berryData[BerryType.Cheri].growthTime[3] + 1,
            App.game.farming.berryData[BerryType.Chesto].growthTime[3] + 1,
        ]);
        await setPlot(page, CENTER_PLOT, { age: cheriRipeAge }); // ripen the Cheri the bot just planted
        const chestoId = await page.evaluate(() => BerryType.Chesto);
        await setPlot(page, 20, { berry: chestoId, age: chestoRipeAge }); // unrelated stray ripe berry

        await tickFarmBotOnce(page);

        const center = await getPlot(page, CENTER_PLOT);
        const stray = await getPlot(page, 20);
        expect(center.isEmpty).toBe(true);
        expect(stray.isEmpty).toBe(true);
        expect(errors).toEqual([]);
    });

    // Known bug pinned down by this test: the dropdown lists every berry
    // name regardless of whether it's actually unlocked yet. When an
    // unlocked-name-but-not-unlocked-berry is selected, plantBot's `else`
    // (layout) branch runs `Object.entries(layouts[selectedBerry])`, but
    // `selectedBerry` isn't a layout key either, so `layouts[selectedBerry]`
    // is `undefined` and `Object.entries(undefined)` throws a TypeError on
    // every tick. This test documents the current (buggy) behavior rather
    // than asserting a clean no-op, since that is not what the code does.
    test('selecting a not-yet-unlocked individual berry throws on every tick (known bug)', async () => {
        errors.length = 0;
        await clearAllPlots(page);
        await page.evaluate(() => {
            App.game.farming.berryList[BerryType.Razz](0);
            App.game.farming.unlockedBerries[BerryType.Razz](false);
        });
        await setFarmPlantSetting(page, 'Razz');

        await tickFarmBotOnce(page);
        await page.waitForTimeout(250);

        expect(errors.length).toBeGreaterThan(0);
    });
});
