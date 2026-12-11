// Safari-suite-local helpers (not part of the cross-suite acsrq-shared module,
// since these encode Safari-Zone-specific mechanics that wouldn't apply to
// other bots).
const {
    loadGame,
    enableAcsrqBotOptions,
    closeSettings,
    setBotCheckbox,
    openBotScriptSection,
} = require('../../acsrq-shared/acsrq-helpers');

async function hideSafariModal(page) {
    const isShown = await page.evaluate(() => document.getElementById('safariModal')?.classList.contains('show'));
    if (isShown) {
        // Don't call Bootstrap modal('hide') — it fires hide.bs.modal, which calls
        // MapHelper.moveToTown() and resets Safari.inProgress(false), disabling the
        // checkbox. Instead, stow the backdrop + lower z-index while keeping 'show'
        // so gameState and inProgress() stay intact.
        await page.evaluate(() => {
            const backdrop = document.querySelector('.modal-backdrop');
            if (backdrop) backdrop.style.display = 'none';
            const modal = document.getElementById('safariModal');
            modal.style.zIndex = '-1';
            modal.style.pointerEvents = 'none';
        });
        await page.waitForTimeout(150);
    }
}

async function showSafariModal(page) {
    await page.evaluate(() => {
        const backdrop = document.querySelector('.modal-backdrop');
        if (backdrop) backdrop.style.display = '';
        const modal = document.getElementById('safariModal');
        modal.style.zIndex = '';
        modal.style.pointerEvents = '';
    });
    await page.waitForTimeout(150);
}

// Loads the game, enables the master ACSRQ "bot options" switch, grants the
// Safari ticket + entrance-fee currency, and pays to enter the Safari Zone.
// Leaves the Safari Zone modal open (Safari.inProgress() === true) and the
// bot checkbox enabled-but-unchecked, mirroring how a player would realistically
// reach this point.
async function enterSafariZone(page, { savePath, questPoints = 1500 } = {}) {
    await loadGame(page, { savePath });
    await enableAcsrqBotOptions(page);
    await closeSettings(page);
    await page.evaluate((qp) => {
        App.game.keyItems.gainKeyItem(KeyItemType.Safari_ticket, true);
        App.game.wallet.gainQuestPoints(qp);
    }, questPoints);
    await page.evaluate(() => Safari.startSafari());
    await page.waitForSelector('#safariModal.show', { timeout: 10000 });
    await page.click('#paySafariButton');
    await page.waitForFunction(() => Safari.inProgress() === true, undefined, { timeout: 10000 });
    // Disable random battle triggering so the bot's own 250ms self-interval can't
    // start an unpredictable encounter while a test is setting up its own
    // deterministic scenario. Tests that want a battle force one explicitly via
    // SafariBattle.load(), which is unaffected by this stub.
    await page.evaluate(() => { Safari.checkBattle = () => false; });
}

// The bot's enable checkbox lives in the main-page #acsrqContainer card, which
// sits behind the Safari Zone modal's backdrop while that modal is shown - so
// it must be toggled with the Safari modal hidden, then the modal reopened
// (free, since Safari.inProgress() is already true) to resume bot activity.
async function setSafariBotEnabled(page, checked) {
    await hideSafariModal(page);
    await setBotCheckbox(page, 'safari', checked);
}

async function enableSafariBotAndReopen(page) {
    await setSafariBotEnabled(page, true);
    await showSafariModal(page);
    await page.waitForTimeout(3000); // let the ~500ms-2.5s acsrqSettings() poll sync clickEngagedS
}

// The Safari section's dropdowns (safariOpts, safariCatch) live in the
// Settings modal, which sits behind the Safari Zone modal's backdrop - so
// changing one means briefly hiding the Safari modal and reopening it
// afterward (free, session stays active).
async function selectSafariSetting(page, selectName, value) {
    await hideSafariModal(page);
    // If a previous test left a rock-throw or flee animation mid-flight, the
    // #safariBattleModal still has 'show' and its z-index blocks the start-menu
    // click inside openBotScriptSection. Force-dismiss it: forceEncounter() always
    // resets battle state before the next test tick, so this is safe to do here.
    await page.evaluate(() => {
        const modal = document.getElementById('safariBattleModal');
        if (modal?.classList.contains('show')) {
            modal.classList.remove('show');
            modal.style.display = 'none';
            // The battle modal creates a stacked backdrop (class modal-stack) that
            // also blocks pointer events even after the modal element is hidden.
            // hideSafariModal already hid the zone modal's backdrop (first one);
            // hide all remaining ones to clear the battle modal's backdrop too.
            document.querySelectorAll('.modal-backdrop').forEach(b => { b.style.display = 'none'; });
        }
    });
    const scope = await openBotScriptSection(page, 'Safari');
    await page.selectOption(`${scope} select[name="${selectName}"]`, value);
    await page.waitForTimeout(150);
    await closeSettings(page);
    await showSafariModal(page);
    // safariBot.isRunning is a long-lived ko.pureComputed that the bot's own
    // 250ms interval keeps reading continuously; in practice it doesn't
    // reliably re-evaluate just because a Settings observable changed while
    // it was mid-cycle. Toggling SafariBattle.busy (a dependency it always
    // reads first) forces a guaranteed fresh evaluation afterward.
    await page.evaluate(() => { SafariBattle.busy(true); SafariBattle.busy(false); });
}

async function setSafariOpt(page, value) {
    await selectSafariSetting(page, 'safariOpts', value);
}

async function setSafariCatch(page, value) {
    await selectSafariSetting(page, 'safariCatch', value);
}

// Configures the Level Check stop-condition with a specific target level:
// selects 'safariOptLvl' on the safariOpts dropdown, then fills in the
// maxSafariLvl number input that becomes visible once that's selected.
async function setSafariLevelTarget(page, level) {
    await hideSafariModal(page);
    const scope = await openBotScriptSection(page, 'Safari');
    await page.selectOption(`${scope} select[name="safariOpts"]`, 'safariOptLvl');
    await page.waitForTimeout(150);
    const input = page.locator(`${scope} input[name="maxSafariLvl"]`);
    await input.fill(String(level));
    await input.dispatchEvent('change');
    await page.waitForTimeout(150);
    await closeSettings(page);
    await showSafariModal(page);
    await page.evaluate(() => { SafariBattle.busy(true); SafariBattle.busy(false); });
}

// The shared save fixture has already 100%-shiny-completed the Safari Zone
// for its current region, so under the default 'safariOptSC' stop-condition
// safariBot.isRunning() is permanently false outside of battle. Tests that
// need the bot to actually move/act regardless of completion state should
// switch to 'safariOptN' via this helper.
async function setSafariOptNone(page) {
    await setSafariOpt(page, 'safariOptN');
}

// safariBot.js registers its own self-ticking setInterval(safariBot, 250) once
// the page loads. That live interval races against any test that wants to
// drive a single deterministic tick by calling window.safariBot() directly
// (e.g. forcing a battle then asserting on the result of exactly one tick) -
// the real interval can process the same battle first. Pause it for the
// duration of such a scenario.
async function pauseSafariBotInterval(page) {
    await page.evaluate(() => clearInterval(safariBot.interval));
}

async function resumeSafariBotInterval(page) {
    await page.evaluate(() => { safariBot.interval = setInterval(safariBot, 250); });
}

module.exports = {
    hideSafariModal,
    showSafariModal,
    enterSafariZone,
    setSafariBotEnabled,
    enableSafariBotAndReopen,
    setSafariOpt,
    setSafariCatch,
    setSafariLevelTarget,
    setSafariOptNone,
    pauseSafariBotInterval,
    resumeSafariBotInterval,
};
