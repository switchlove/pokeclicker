// Farm-suite-local helpers (not part of the cross-suite acsrq-shared module,
// since these encode farming-specific mechanics that wouldn't apply to other
// bots). Unlike Safari, nothing in the main layout ever covers
// #acsrqContainer while farming (no modal sits over the sidebar during
// normal play), so no hide/show-modal dance is needed for the plant/mutate
// selects themselves - they're plain sidebar <select> elements, gated only
// by App.game.farming.canAccess() (Wailmer Pail) and the master
// Settings.getSetting('botOptions') toggle.
//
// IMPORTANT: farmBot folds "enabled" and "mode" into the select's own value
// ('N/A' = disabled/idle). There is no checkbox-botstate.plant/mutate, so
// acsrq-shared's setBotCheckbox does not apply to this bot at all - use the
// setters below instead.
const {
    loadGame,
    enableAcsrqBotOptions,
    closeSettings,
    openBotScriptSection,
} = require('../../acsrq-shared/acsrq-helpers');

const FARM_PLOT_COUNT = 25; // 5x5 grid, indices 0-24
const CENTER_PLOT = 12; // single-berry plantBot's "indicator" plot

// Loads the game, enables the master ACSRQ "bot options" switch, grants the
// Wailmer Pail (farming.canAccess()'s sole requirement, and thus the sole
// gate on the plant/mutate <select> rows even rendering), and sets a Farm
// Point balance so plot-unlock-affordability tests aren't accidentally
// blocked by the fixture save's actual FP balance. Leaves both selects at
// their default 'N/A' (disabled/idle) and does not touch plot lock state or
// berry counts - callers add those via the more targeted helpers below,
// mirroring how the dungeon suite's enterDungeonTown grants only the
// ticket/tokens and leaves the rest to the test/spec.
async function enterFarmMode(page, { savePath, farmPoints = 1000000 } = {}) {
    await loadGame(page, { savePath });
    await enableAcsrqBotOptions(page);
    await closeSettings(page);
    await page.evaluate(({ farmPoints }) => {
        App.game.keyItems.gainKeyItem(KeyItemType.Wailmer_pail, true);
        App.game.wallet.currencies[GameConstants.Currency.farmPoint](farmPoints);
    }, { farmPoints });
    await page.waitForSelector('[id="select-botstate.plant"]', { timeout: 10000 });
}

// Real-UI setter for the plant select, for tests verifying the settings UI
// wiring itself (visibility/enabled-state/onchange dispatch) rather than
// just the underlying bot-tick logic, which most behavior tests should drive
// via setFarmPlantSetting instead. The dot in the id breaks an unescaped CSS
// id selector, hence the attribute selector (same reason acsrq-shared's
// setBotCheckbox uses [id="checkbox-botstate.X"]).
async function setFarmPlantOpt(page, value) {
    await page.selectOption('[id="select-botstate.plant"]', value);
    await page.waitForTimeout(150);
}

async function setFarmMutateOpt(page, value) {
    await page.selectOption('[id="select-botstate.mutate"]', value);
    await page.waitForTimeout(150);
}

// Generic scenario-setup shortcut: calls the exact same
// Settings.setSettingByName(...) the UI's own onchange handler calls, which
// round-trips through the knockout-bound <option selected> binding back onto
// the live select element farmBot.js itself reads .value/.disabled from - so
// this is a legitimate non-cheating shortcut, not a bypass, mirroring the
// dungeon suite's setDungeonSetting. Prefer this for tests that aren't
// themselves about the <select> UI wiring.
async function setFarmPlantSetting(page, value) {
    await page.evaluate((value) => Settings.setSettingByName('botstate.plant', value), value);
}

async function setFarmMutateSetting(page, value) {
    await page.evaluate((value) => Settings.setSettingByName('botstate.mutate', value), value);
}

// botstate.mutateMulch is a plain BooleanSetting checkbox living inside the
// Settings modal's #settings-acsrq-script tab, under the collapsible 'Mutate'
// section (same idiom as the dungeon suite's openBotScriptSection('Dungeons')
// usage for dungeOpts). Closes the modal afterward so it doesn't visually
// cover the sidebar's plant/mutate selects for whatever runs next.
async function setFarmMutateMulch(page, checked) {
    const scope = await openBotScriptSection(page, 'Mutate');
    const checkbox = page.locator(`${scope} [id="checkbox-botstate.mutateMulch"]`);
    const isChecked = await checkbox.isChecked();
    if (isChecked !== checked) {
        if (checked) {
            await checkbox.check();
        } else {
            await checkbox.uncheck();
        }
    }
    await closeSettings(page);
}

// Deterministic-scenario helper: directly stages a plot's berry/age,
// bypassing plant()/harvest() and real growth timers entirely. Setting berry
// to -1 (BerryType.None) empties the plot. isUnlocked/mulch are optional so
// call sites can touch only what they care about without re-stating the rest
// of a plot's existing state.
async function setPlot(page, index, { berry, age, isUnlocked, mulch } = {}) {
    await page.evaluate(({ index, berry, age, isUnlocked, mulch }) => {
        const plot = App.game.farming.plotList[index];
        if (isUnlocked !== undefined) plot.isUnlocked = isUnlocked;
        if (berry !== undefined) plot.berry = berry; // BerryType id, or -1 for empty
        if (age !== undefined) plot.age = age;
        if (mulch !== undefined) plot.mulch = mulch; // MulchType id
    }, { index, berry, age, isUnlocked, mulch });
}

// Bulk convenience over setPlot, for layout-shaped scenarios (e.g. seeding
// every plot in a mutation layout to a specific berry/age in one call).
async function setPlots(page, indices, plotState) {
    for (const index of indices) {
        // eslint-disable-next-line no-await-in-loop
        await setPlot(page, index, plotState);
    }
}

// Empties every plot on the farm (berry = BerryType.None) without touching
// lock state, for tests that want a clean slate before manually seeding a
// handful of plots (avoids interference from whatever the fixture save
// happened to have growing).
async function clearAllPlots(page) {
    await page.evaluate(() => {
        App.game.farming.plotList.forEach((plot) => { plot.berry = BerryType.None; plot.age = 0; });
    });
}

// Unlocks every plot, for tests that don't care about unlockBot's
// plot-purchase logic and just want plantBot/mutateBot to have the whole
// grid available (avoids "anchor plot not unlocked" layout-feasibility edge
// cases bleeding into unrelated tests).
async function unlockAllPlots(page) {
    await page.evaluate(() => {
        App.game.farming.plotList.forEach((plot) => { plot.isUnlocked = true; });
    });
}

// Re-locks specific plots (the inverse of unlockAllPlots), for unlockBot
// tests that need precise control over which plot is "next" in
// Farming.unlockMatrix priority order. Most unlockBot scenarios should call
// unlockAllPlots() first, then lockPlots() with just the indices under test,
// so the priority pick isn't accidentally influenced by the fixture's
// natural lock state.
async function lockPlots(page, indices) {
    await page.evaluate((indices) => {
        indices.forEach((i) => { App.game.farming.plotList[i].isUnlocked = false; });
    }, indices);
}

// Sets a berry's owned count directly (App.game.farming.berryList[id]),
// bypassing harvest/gainBerry's notification side effects. Also unlocks the
// berry type when amount > 0, mirroring gainBerry's real behavior, since
// several farmBot paths (plantBot's single-berry branch, farmBestAvailableBerry)
// gate on unlockedBerries[id]() rather than just berryList[id]() > 0.
async function setBerryCount(page, berryName, amount) {
    await page.evaluate(({ berryName, amount }) => {
        const id = BerryType[berryName];
        App.game.farming.berryList[id](amount);
        if (amount > 0) {
            App.game.farming.unlockedBerries[id](true);
        }
    }, { berryName, amount });
}

async function setMulchCount(page, mulchName, amount) {
    await page.evaluate(({ mulchName, amount }) => {
        App.game.farming.mulchList[MulchType[mulchName]](amount);
    }, { mulchName, amount });
}

async function setFarmPoints(page, amount) {
    await page.evaluate((amount) => {
        App.game.wallet.currencies[GameConstants.Currency.farmPoint](amount);
    }, amount);
}

// Reads back a plot's berry/age/stage/isUnlocked for assertions, since most
// specs want to assert on derived state (stage(), isEmpty()) rather than
// just raw berry/age.
async function getPlot(page, index) {
    return page.evaluate((index) => {
        const plot = App.game.farming.plotList[index];
        return {
            berry: plot.berry,
            berryName: BerryType[plot.berry],
            age: plot.age,
            stage: plot.stage(),
            isUnlocked: plot.isUnlocked,
            isEmpty: plot.isEmpty(),
            mulch: plot.mulch,
        };
    }, index);
}

// Drives exactly one deterministic invocation of farmBot's tick function via
// page.evaluate(() => window.farmBot()), for tests that want precise control
// rather than waiting on the live 1000ms setInterval. Pair with
// pause/resumeFarmBotInterval to stop the live interval from racing a
// manually-driven tick (same idiom as the dungeon/bf/boostedRoute suites'
// tick/pause/resume helpers).
async function tickFarmBotOnce(page) {
    await page.evaluate(() => window.farmBot());
}

async function pauseFarmBotInterval(page) {
    await page.evaluate(() => clearInterval(farmBot.interval));
}

async function resumeFarmBotInterval(page) {
    await page.evaluate(() => { farmBot.interval = setInterval(farmBot, 1000); });
}

module.exports = {
    FARM_PLOT_COUNT,
    CENTER_PLOT,
    enterFarmMode,
    setFarmPlantOpt,
    setFarmMutateOpt,
    setFarmPlantSetting,
    setFarmMutateSetting,
    setFarmMutateMulch,
    setPlot,
    setPlots,
    clearAllPlots,
    unlockAllPlots,
    lockPlots,
    setBerryCount,
    setMulchCount,
    setFarmPoints,
    getPlot,
    tickFarmBotOnce,
    pauseFarmBotInterval,
    resumeFarmBotInterval,
};
