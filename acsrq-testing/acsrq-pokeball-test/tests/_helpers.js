// Pokeball-suite-local helpers (not part of the cross-suite acsrq-shared
// module, since these encode ballBot-specific mechanics that wouldn't apply
// to other bots).
const {
    loadGame, enableAcsrqBotOptions, closeSettings, openBotScriptSection, hideModal,
} = require('../../acsrq-shared/acsrq-helpers');

// Loads the game and enables the master ACSRQ "bot options" switch - a hard
// prerequisite for the pokeball picker icons to exist in the DOM at all
// (acsrqInfo's <!-- ko if: botOptions --> wraps #acsrqScriptingBody, which
// the picker row is inserted into). Disables autosave via the base game's
// own 'disableAutoSave' setting (Game.prototype.save() in src/scripts/Game.ts
// checks this one - the ACSRQ-specific 'disableSave' setting's own
// enforcement is commented out in src/acsrq/acsrq.js and is currently a
// no-op). Without this, this fixture's stale _lastSeen timestamp triggers a
// "new day" rollover on every fresh load, which unconditionally calls
// Save.store() on this heavily-progressed save and can destabilize the page
// mid-test (mirrors enterDungeonTown's rationale). Returns the
// live-computed Champion Lance gym index so callers don't hardcode it.
async function enterPokeballContext(page, { savePath } = {}) {
    await loadGame(page, { savePath });
    await enableAcsrqBotOptions(page);
    await page.evaluate(() => Settings.setSettingByName('disableAutoSave', true));
    await closeSettings(page);
    const gymIndex = await page.evaluate(() => GameConstants.getGymIndex('Champion Lance'));
    // This fixture's stale _lastSeen always triggers a one-time "new day"
    // burst (weather/safari-list/berry-deal regeneration etc., see
    // src/scripts/Game.ts) shortly after load, which has reproducibly
    // destabilized the page context mid-test. Give it room to fully resolve
    // before handing control back, rather than racing it.
    await page.waitForTimeout(5000);
    return gymIndex;
}

// Clicks the picker icon for the given GameConstants.Pokeball value
// (-1/0/1/2 for None/Pokeball/Greatball/Ultraball). This is NOT a <select> -
// each ball is a separate <img class="pokeball-small clickable"> rendered by
// acsrqInfo.PokeballPicker's foreach over Setting.getValidOptions(), in
// option-array order (None, Pokeball, Greatball, Ultraball - all 4 always
// unlocked, since none of ballBuyOpts's SettingOptions carry a requirement).
// The picker lives in the main "ACSRQ - Scripts" card (#acsrqScriptingBody),
// NOT inside the Settings modal. Index by array position (value + 1, since
// None is -1).
async function clickBallBuyOpt(page, value) {
    const icons = page.locator('#acsrqScriptingBody img.pokeball-small');
    await icons.nth(value + 1).click();
    await page.waitForTimeout(150);
}

async function setMinBallAmount(page, value) {
    const scope = await openBotScriptSection(page, 'Pokeball');
    const input = page.locator(`${scope} input[name="minBallAmount"]`);
    await input.fill(String(value));
    await input.dispatchEvent('change');
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setBallPurAmount(page, value) {
    const scope = await openBotScriptSection(page, 'Pokeball');
    const input = page.locator(`${scope} input[name="ballPurAmount"]`);
    await input.fill(String(value));
    await input.dispatchEvent('change');
    await page.waitForTimeout(150);
    await closeSettings(page);
}

// Drives ballBuyOpts directly through the real Settings API rather than the
// picker UI, for specs whose focus is purchase-trigger/shop-routing logic
// rather than the picker widget itself (parallels setDungeonSetting's
// rationale in the dungeon suite).
async function setBallBuyOptsDirect(page, value) {
    await page.evaluate((v) => Settings.setSettingByName('ballBuyOpts', v), value);
}

async function setBallQuantity(page, ball, quantity) {
    await page.evaluate(({ ball, quantity }) => App.game.pokeballs.pokeballs[ball].quantity(quantity), { ball, quantity });
}

// gymsDefeated (like the rest of Statistics' arrayObservables) is backed by
// a Proxy generating numeric-extended writable computeds per index (see
// src/modules/DataStore/StatisticStore/index.ts) - letting that setter call's
// return value bubble out of page.evaluate (e.g. via an expression-bodied
// arrow function) crashes page.evaluate's thenable check, same as documented
// in acsrq-gym-test/tests/gym-stop-conditions.spec.js. Braces here suppress
// the return.
async function setChampionLanceDefeated(page, gymIndex, defeated) {
    await page.evaluate(({ defeated, gymIndex }) => { App.game.statistics.gymsDefeated[gymIndex](defeated ? 1 : 0); }, { defeated, gymIndex });
}

// ballBot.js registers its own self-ticking setInterval(ballBot, 1000) once
// the page loads. That live interval races against any test that wants to
// drive a single deterministic tick by calling window.ballBot() directly -
// pause it for the duration of such a scenario.
async function pauseBallBotInterval(page) {
    await page.evaluate(() => clearInterval(ballBot.interval));
}

async function resumeBallBotInterval(page) {
    await page.evaluate(() => { ballBot.interval = setInterval(ballBot, 1000); });
}

async function tickBallBotOnce(page) {
    await page.evaluate(() => window.ballBot());
}

// Real-Bootstrap-modal helper paralleling closeSettings's idiom, pointed at
// #shopModal instead of #settingsModal, for the "bot must not act while the
// shop modal is already open" guard test.
async function openShopModal(page) {
    await page.evaluate(() => { ShopHandler.showShop(pokeMartShop); $('#shopModal').modal('show'); });
    await page.waitForSelector('#shopModal.show', { timeout: 5000 });
}

async function closeShopModal(page) {
    await hideModal(page, '#shopModal');
    await page.waitForTimeout(300);
}

module.exports = {
    enterPokeballContext,
    clickBallBuyOpt,
    setMinBallAmount,
    setBallPurAmount,
    setBallBuyOptsDirect,
    setBallQuantity,
    setChampionLanceDefeated,
    pauseBallBotInterval,
    resumeBallBotInterval,
    tickBallBotOnce,
    openShopModal,
    closeShopModal,
};
