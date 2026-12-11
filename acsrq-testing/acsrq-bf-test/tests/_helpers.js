// BF-suite-local helpers (not part of the cross-suite acsrq-shared module,
// since these encode Battle-Frontier-specific mechanics that wouldn't apply
// to other bots).
const {
    loadGame,
    enableAcsrqBotOptions,
    closeSettings,
    setBotCheckbox,
    openBotScriptSection,
} = require('../../acsrq-shared/acsrq-helpers');

// Loads the game, enables the master ACSRQ "bot options" switch, grants the
// Elite Hoenn Champion badge (Battle Frontier's unlock requirement) and moves
// the player into the Battle Frontier town, then clicks through to the
// Battle Frontier screen itself (App.game.battleFrontier.enter(), the same
// call the town's "Enter Battle Frontier" button makes). That sets
// App.game.gameState to GameConstants.GameState.battleFrontier (8) without
// starting a run - bfBot.js only ever acts while gameState is already 8, it
// never transitions into the feature itself. Leaves the bf checkbox
// enabled-but-unchecked, mirroring how a player would realistically reach
// this point.
//
// Unlike Safari, the bf checkbox lives in the #acsrqContainer sidebar
// widget, which isn't covered by any modal backdrop while a run is active -
// src/components/battleFrontierView.html is an inline panel, not a modal -
// so there's no hide/reopen-modal dance needed anywhere in this file.
async function enterBattleFrontier(page, { savePath } = {}) {
    await loadGame(page, { savePath });
    await enableAcsrqBotOptions(page);
    await closeSettings(page);
    await page.evaluate(() => {
        App.game.badgeCase.gainBadge(BadgeEnums.Elite_HoennChampion);
        MapHelper.moveToTown('Battle Frontier');
        App.game.battleFrontier.enter();
    });
}

// acsrqSettings() (src/acsrq/acsrq.js) polls roughly every 500ms-2.5s to sync
// the checkbox's checked/disabled state into bfBot's clickEngagedBF global.
// Wait for that poll to land before relying on the bot actually being
// enabled/disabled.
async function setBfBotEnabled(page, checked) {
    await setBotCheckbox(page, 'bf', checked);
    await page.waitForTimeout(3000);
}

// The BattleFrontier section's dropdown (bfOpts) and number inputs (maxLvl,
// maxTime) live in the Settings modal, under #settings-acsrq-script.
async function setBfOpt(page, value) {
    const scope = await openBotScriptSection(page, 'BattleFrontier');
    await page.selectOption(`${scope} select[name="bfOpts"]`, value);
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setBfMaxLvl(page, value) {
    const scope = await openBotScriptSection(page, 'BattleFrontier');
    const input = page.locator(`${scope} input[name="maxLvl"]`);
    await input.fill(String(value));
    await input.dispatchEvent('change');
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setBfMaxTime(page, value) {
    const scope = await openBotScriptSection(page, 'BattleFrontier');
    const input = page.locator(`${scope} input[name="maxTime"]`);
    await input.fill(String(value));
    await input.dispatchEvent('change');
    await page.waitForTimeout(150);
    await closeSettings(page);
}

// bfBot.js registers its own self-ticking setInterval(bfBot, 100) once the
// page loads. That live interval races against any test that wants to drive
// a single deterministic tick by calling window.bfBot() directly (e.g.
// forcing a stage/timer value then asserting on the result of exactly one
// tick) - pause it for the duration of such a scenario.
async function pauseBfBotInterval(page) {
    await page.evaluate(() => clearInterval(bfBot.interval));
}

async function resumeBfBotInterval(page) {
    await page.evaluate(() => { bfBot.interval = setInterval(bfBot, 100); });
}

// Independent of bfBot.js's own polling, Game.gameTick() (driven by
// requestAnimationFrame, see src/scripts/Game.ts) calls
// BattleFrontierRunner.tick() (counts down the per-Pokemon timer, triggers
// battleLost() on expiry) and BattleFrontierBattle.tick() (auto-resolves
// combat, advances stages) continuously in real time whenever gameState is
// battleFrontier and a run is started. On this fork's heavily-progressed
// save the player's attack one-shots every enemy, so this loop can race
// stage()/timeLeft() forward by many steps during the few hundred ms of real
// wall-clock time the Settings-UI helpers above take. Stub both out so
// stage()/timeLeft()/started() only ever change in response to this file's
// own explicit page.evaluate() calls.
async function stubBattleFrontierAutoProgress(page) {
    await page.evaluate(() => {
        BattleFrontierRunner.tick = () => {};
        BattleFrontierBattle.tick = () => {};
    });
}

module.exports = {
    enterBattleFrontier,
    setBfBotEnabled,
    setBfOpt,
    setBfMaxLvl,
    setBfMaxTime,
    pauseBfBotInterval,
    resumeBfBotInterval,
    stubBattleFrontierAutoProgress,
};
