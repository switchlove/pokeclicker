// Breeding-suite-local helpers (not part of the cross-suite acsrq-shared module,
// since these encode breeding-bot-specific mechanics that wouldn't apply elsewhere).
const {
    loadGame,
    enableAcsrqBotOptions,
    closeSettings,
    setBotCheckbox,
    openBotScriptSection,
} = require('../../acsrq-shared/acsrq-helpers');

// Loads the game, enables the master ACSRQ "bot options" switch, and leaves the
// player on the starting town. Unlike gym/BF/Safari, the breeding checkbox has
// no location requirement — it is always visible, enabled whenever the player
// has obtained the Pokémon Breeding key item AND has at least one max-level
// Pokémon. The shared save fixture satisfies both conditions at load.
async function enterBreedingContext(page, { savePath } = {}) {
    await loadGame(page, { savePath });
    await enableAcsrqBotOptions(page);
    await closeSettings(page);
}

// acsrqSettings() polls roughly every 500ms–2.5s to sync the checkbox's
// checked/disabled state. 300ms is enough for the synchronous KO write-back
// on the breedingOpts observable; the disable/enable state is KO-driven and
// updates without a separate poll round.
async function setBreedingBotEnabled(page, checked) {
    await setBotCheckbox(page, 'breeding', checked);
    await page.waitForTimeout(300);
}

// The Breeding section's dropdowns and number input live in
// #settings-acsrq-script → #settingsAcsrqBreeding.
async function setBreedingOpt(page, value) {
    const scope = await openBotScriptSection(page, 'Breeding');
    await page.selectOption(`${scope} select[name="breedingOpts"]`, value);
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setTypedEggOpt(page, value) {
    const scope = await openBotScriptSection(page, 'Breeding');
    await page.selectOption(`${scope} select[name="typedEggOpts"]`, value);
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setFossilOpt(page, value) {
    const scope = await openBotScriptSection(page, 'Breeding');
    await page.selectOption(`${scope} select[name="fossilOpts"]`, value);
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setMinBreedAttack(page, value) {
    const scope = await openBotScriptSection(page, 'Breeding');
    const input = page.locator(`${scope} input[name="minBreedAttack"]`);
    await input.fill(String(value));
    await input.dispatchEvent('change');
    await page.waitForTimeout(150);
    await closeSettings(page);
}

// Drains all active hatchery eggs so every slot is empty before a test.
// From full-test.js: repeatedly progress eggs to completion and hatch them.
async function resetHatchery(page) {
    await page.evaluate(() => {
        const breeding = App.game.breeding;
        for (let i = 0; i < 8 && breeding.eggList.some((e) => !e().isNone()); i++) {
            breeding.progressEggs(1e9);
            [3, 2, 1, 0].forEach((idx) => breeding.hatchPokemonEgg(idx));
        }
    });
}

// autoBreed is async; page.evaluate awaits the returned Promise automatically.
async function tickBreedingBotOnce(page) {
    await page.evaluate(() => window.autoBreed());
}

// Unlike other bots (gym, dungeon, safari…) that register their own
// setInterval, the breeding bot has no standalone interval. acsrq.js calls
// autoBreed() directly from acsrqSettings(), which fires every ~500ms via
// main()'s own setInterval.
//
// To prevent background ticking during tests, stub acsrqSettings to a no-op;
// this stops all bot auto-calls (breeding and the clickEngaged* updates for
// other bots) without interfering with the game itself.
async function pauseBreedingBotInterval(page) {
    await page.evaluate(() => {
        window.__savedAcsrqSettings = window.acsrqSettings;
        window.acsrqSettings = async () => {};
    });
}

async function resumeBreedingBotInterval(page) {
    await page.evaluate(() => {
        window.acsrqSettings = window.__savedAcsrqSettings;
        delete window.__savedAcsrqSettings;
    });
}

// Item management helpers — set quantities directly on the KO observables.
async function grantMysteryEgg(page, amount) {
    await page.evaluate((n) => { player.itemList.Mystery_egg(n); }, amount);
}

async function clearMysteryEgg(page) {
    await grantMysteryEgg(page, 0);
}

async function grantTypedEgg(page, typeName, amount) {
    const key = `${typeName.charAt(0).toUpperCase() + typeName.slice(1)}_egg`;
    await page.evaluate(([k, n]) => { player._itemList[k](n); }, [key, amount]);
}

async function clearTypedEgg(page, typeName) {
    await grantTypedEgg(page, typeName, 0);
}

// Grants one of the named UndergroundItem fossil (by its display name, e.g.
// 'Helix Fossil') via the observable on player.itemList.
async function grantFossil(page, fossilName, amount) {
    await page.evaluate(([name, n]) => {
        const item = UndergroundItems.list.find(
            (i) => i.valueType === UndergroundItemValueType.Fossil && i.name === name,
        );
        if (!item) throw new Error(`Unknown fossil: ${name}`);
        player.itemList[item.itemName](n);
    }, [fossilName, amount]);
}

async function clearFossil(page, fossilName) {
    await grantFossil(page, fossilName, 0);
}

// Returns the number of hatchery slots that currently hold an egg.
async function countFilledHatcherySlots(page) {
    return page.evaluate(
        () => App.game.breeding.eggList.filter((e) => !e().isNone()).length,
    );
}

// Returns the current value of a Settings observable by name.
async function getBreedingOpt(page) {
    return page.evaluate(() => Settings.getSetting('breedingOpts').observableValue());
}

// Hatchery modal filter helpers. The bot reads the same Settings the modal
// writes, so setting them directly is equivalent to using the modal UI.
async function setHatcheryFilter(page, name, value) {
    await page.evaluate(([n, v]) => Settings.setSettingByName(n, v), [name, value]);
}

async function setHatcherySort(page, sortOption, descending) {
    await page.evaluate(([o, d]) => {
        Settings.setSettingByName('hatcherySort', o);
        Settings.setSettingByName('hatcherySortDirection', d);
    }, [sortOption, descending]);
}

// Restores every hatchery filter to its default value.
async function resetHatcheryFilters(page) {
    await page.evaluate(() => {
        ['breedingNameFilter', 'breedingIDFilter', 'breedingRegionFilter', 'breedingType1Filter', 'breedingType2Filter',
            'breedingShinyFilter', 'breedingPokerusFilter', 'breedingCategoryFilter', 'breedingUniqueTransformationFilter', 'breedingHideAltFilter']
            .forEach((key) => {
                const setting = Settings.getSetting(key);
                setting.set(setting.defaultValue);
            });
    });
}

// Returns the party Pokémon held in each filled hatchery slot.
async function getHatcheryPokemon(page) {
    return page.evaluate(() => App.game.breeding.eggList
        .map((e) => e().partyPokemon?.())
        .filter((p) => p)
        .map((p) => ({ name: p.name, shiny: p.shiny, attack: p.attack, region: PokemonHelper.calcNativeRegion(p.name) })));
}

module.exports = {
    enterBreedingContext,
    setBreedingBotEnabled,
    setBreedingOpt,
    setTypedEggOpt,
    setFossilOpt,
    setMinBreedAttack,
    resetHatchery,
    tickBreedingBotOnce,
    pauseBreedingBotInterval,
    resumeBreedingBotInterval,
    grantMysteryEgg,
    clearMysteryEgg,
    grantTypedEgg,
    clearTypedEgg,
    grantFossil,
    clearFossil,
    countFilledHatcherySlots,
    getBreedingOpt,
    setHatcheryFilter,
    setHatcherySort,
    resetHatcheryFilters,
    getHatcheryPokemon,
};
