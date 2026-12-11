// Gym-suite-local helpers (not part of the cross-suite acsrq-shared module,
// since these encode Gym-bot-specific mechanics that wouldn't apply to other
// bots).
const {
    loadGame,
    enableAcsrqBotOptions,
    closeSettings,
    setBotCheckbox,
    openBotScriptSection,
} = require('../../acsrq-shared/acsrq-helpers');

// Loads the game, enables the master ACSRQ "bot options" switch, and moves
// the player into the given town. Unlike Battle Frontier/Safari, gymBot's
// checkbox has no badge/key-item unlock requirement (it's always visible -
// only its disabled state depends on being in a town with a Gym), and
// Pewter City's Gym only requires 10 Kanto Route 2 kills, which the shared
// save fixture (already used to grind Battle Frontier/Safari) is certain to
// have satisfied long ago. So no prerequisite-granting step is needed here.
async function enterGymTown(page, { savePath, town = 'Pewter City' } = {}) {
    await loadGame(page, { savePath });
    await enableAcsrqBotOptions(page);
    await closeSettings(page);
    await page.evaluate((t) => MapHelper.moveToTown(t), town);
}

// acsrqSettings() (src/acsrq/acsrq.js) polls roughly every 500ms-2.5s to sync
// the checkbox's checked/disabled state into gymBot's clickEngagedG global.
// Wait for that poll to land before relying on the bot actually being
// enabled/disabled.
async function setGymBotEnabled(page, checked) {
    await setBotCheckbox(page, 'gym', checked);
    await page.waitForTimeout(3000);
}

// The Gym section's dropdowns (gymOpts, gymE4Opts) and number input
// (maxClearsGym) live in the Settings modal, under #settings-acsrq-script.
// Like Battle Frontier, gymBot's checkbox lives in the plain #acsrqContainer
// sidebar widget (not behind a modal backdrop), so no hide/reopen dance is
// needed here.
async function setGymOpt(page, value) {
    const scope = await openBotScriptSection(page, 'Gym');
    await page.selectOption(`${scope} select[name="gymOpts"]`, value);
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setGymE4Opt(page, value) {
    const scope = await openBotScriptSection(page, 'Gym');
    await page.selectOption(`${scope} select[name="gymE4Opts"]`, String(value));
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setMaxClearsGym(page, value) {
    const scope = await openBotScriptSection(page, 'Gym');
    const input = page.locator(`${scope} input[name="maxClearsGym"]`);
    await input.fill(String(value));
    await input.dispatchEvent('change');
    await page.waitForTimeout(150);
    await closeSettings(page);
}

// gymBot.js registers its own self-ticking setInterval(gymBot, 100) once the
// page loads. That live interval races against any test that wants to drive
// a single deterministic tick by calling window.gymBot() directly (e.g.
// forcing a clears count then asserting on the result of exactly one tick) -
// pause it for the duration of such a scenario.
async function pauseGymBotInterval(page) {
    await page.evaluate(() => clearInterval(gymBot.interval));
}

async function resumeGymBotInterval(page) {
    await page.evaluate(() => { gymBot.interval = setInterval(gymBot, 100); });
}

module.exports = {
    enterGymTown,
    setGymBotEnabled,
    setGymOpt,
    setGymE4Opt,
    setMaxClearsGym,
    pauseGymBotInterval,
    resumeGymBotInterval,
};
