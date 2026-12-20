// Info-panel-suite-local helpers. loadGame, enableAcsrqBotOptions,
// closeSettings, openSettingsTab, setBotCheckbox, and consoleErrorCollector
// are imported straight from acsrq-shared in spec files with no wrapping.
// Only the genuinely info-panel-specific pieces (the default ACSRQ Settings
// tab's own collapsible sections, and direct localLocal/localStorage state
// forcing) live here.

const {
    loadGame,
    enableAcsrqBotOptions,
    closeSettings,
    openSettingsTab,
} = require('../../acsrq-shared/acsrq-helpers');

async function enterInfoPanelContext(page, { savePath } = {}) {
    await loadGame(page, { savePath });
    await enableAcsrqBotOptions(page);
    await closeSettings(page);
}

// Mirrors acsrq-shared's openBotScriptSection, but for the default ACSRQ tab
// (#settings-acsrq) where the UI/Phases/Debug sections live - the
// 'BattleFrontier'/'Gym'/etc. sections opened by openBotScriptSection live
// under the separate #settings-acsrq-script tab instead.
async function openAcsrqSection(page, sectionTitle) {
    await openSettingsTab(page, 'a[href="#settings-acsrq"]');
    const sectionId = `#settingsAcsrq${sectionTitle}`;
    await page.waitForSelector(`[href="${sectionId}"]`, { timeout: 5000 });
    const expanded = await page.evaluate((id) => document.querySelector(id)?.classList.contains('show'), sectionId);
    if (!expanded) {
        await page.click(`[href="${sectionId}"]`);
        await page.waitForTimeout(300);
    }
    return sectionId;
}

// botOptions/disableAutoSave/disEvent render in a titleless (non-collapsible)
// section, so they just need the tab open - no section to expand.
async function setAcsrqSetting(page, name, checked) {
    await openSettingsTab(page, 'a[href="#settings-acsrq"]');
    const selector = `[id="checkbox-${name}"]`;
    await page.waitForSelector(selector, { timeout: 5000 });
    const isChecked = await page.isChecked(selector);
    if (isChecked !== checked) {
        if (checked) {
            await page.check(selector);
        } else {
            await page.uncheck(selector);
        }
        await page.waitForTimeout(150);
    }
}

// Writes directly into the persisted localLocal[3] (Last Shiny) slot and
// re-runs the row's own render function (lastPokeEncounter() re-reads from
// localStorage itself, it never trusts the in-memory localLocal for this
// row) - lets a test set "last shiny" without needing a real encounter.
async function forceLastShiny(page, { id, type }) {
    await page.evaluate(({ id, type }) => {
        const stored = JSON.parse(localStorage.getItem(saveKey));
        stored[3] = [id, type];
        localStorage.setItem(saveKey, JSON.stringify(stored));
        localLocal[3] = [id, type];
        lastPokeEncounter();
    }, { id, type });
}

// Same write as forceLastShiny, but updates the in-memory localLocal[3] too
// without calling lastPokeEncounter() - i.e. "this value exists in storage
// but was never rendered yet". Updating localLocal (not just the raw
// localStorage string) matters here: acsrq.js's own main() polling loop
// (every 500ms, acsrqSave()/the various render functions) treats localStorage
// as a write-through cache of its in-memory state and will overwrite a
// localStorage-only change back to the stale in-memory value on its very
// next tick - a real race that a reload alone doesn't avoid, since the old
// page's timers keep firing until the navigation actually takes effect.
async function forceLastShinyDataOnly(page, { id, type }) {
    await page.evaluate(({ id, type }) => {
        const stored = JSON.parse(localStorage.getItem(saveKey));
        stored[3] = [id, type];
        localStorage.setItem(saveKey, JSON.stringify(stored));
        localLocal[3] = [id, type];
    }, { id, type });
}

// Writes directly into the persisted localLocal[2] (Since Last counter) slot,
// then re-runs areaClears() so both the Clears and Since-Last/Phase-Counter
// rows re-render from the forced value. Must be called after the player has
// already settled in their current area - areaClears() resets localLocal[2]
// to 0 itself if it detects an area/region change since its last tick, which
// would otherwise immediately clobber the forced value.
async function forceSinceLastCount(page, count) {
    await page.evaluate((count) => {
        const stored = JSON.parse(localStorage.getItem(saveKey));
        stored[2] = count;
        localStorage.setItem(saveKey, JSON.stringify(stored));
        localLocal[2] = count;
    }, count);
    await page.evaluate(() => areaClears());
    await page.waitForTimeout(100);
}

module.exports = {
    enterInfoPanelContext,
    openAcsrqSection,
    setAcsrqSetting,
    forceLastShiny,
    forceLastShinyDataOnly,
    forceSinceLastCount,
};
