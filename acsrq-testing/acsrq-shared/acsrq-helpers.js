// Shared helpers for driving the pokeclicker ACSRQ settings UI from Playwright.
// Framework-agnostic: every function takes a Playwright `page` as its first
// argument and has no dependency on `playwright`/`@playwright/test` itself, so
// it works equally well from raw scripts or from the @playwright/test runner.

const path = require('path');

// The save is loaded (party filled in by Save.load) and Game.start has run. ACSRQ's Game.start override
// (src/acsrq/acsrq-ui.js) adds the ACSRQ settings tab, which the party check alone doesn't wait for.
// That override is only installed on window 'load', so pages are opened with waitUntil: 'load' before the
// trainer card is clicked; clicking earlier starts the game without ACSRQ.
const gameReady = () => typeof App !== 'undefined' && App.game && App.game.party && App.game.party.caughtPokemon.length > 0
    && !!document.querySelector('#settingsModal a[href="#settings-acsrq"]');

// ACSRQ_BASE_URL lets the same suites target another build (acsrq-shared/test.js sets it in electron mode).
async function loadGame(page, { baseURL = process.env.ACSRQ_BASE_URL || 'http://localhost:3000/', savePath = path.resolve(__dirname, 'save.txt'), gameReadyTimeout = 30000, settleMs = 3000, retries = 3 } = {}) {
    let lastErr;
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            await page.goto(baseURL, { waitUntil: 'load' });
            await page.waitForSelector('#import-save', { state: 'attached', timeout: 15000 });
            await page.setInputFiles('#import-save', savePath);
            await page.waitForSelector('.save-container .trainer-card', { timeout: 15000 });
            await page.click('.save-container .trainer-card');
            await page.waitForFunction(gameReady, undefined, { timeout: gameReadyTimeout });
            await page.waitForTimeout(settleMs);
            return;
        } catch (err) {
            lastErr = err;
            // The dev server (gulp + BrowserSync) can push a live-reload mid-navigation
            // while it's watching/rebuilding files, aborting whatever step was in
            // flight. Retry the whole sequence from scratch rather than continuing
            // from a half-loaded page.
            if (attempt < retries) {
                // If the page/browser itself crashed, the wait throws too — that's a
                // secondary error, not the real one. Swallow it and let the next
                // attempt's page.goto surface the "page closed" error instead.
                await page.waitForTimeout(2000).catch(() => {});
            }
        }
    }
    throw lastErr;
}

async function reloadAndContinue(page, { gameReadyTimeout = 30000, settleMs = 3000, retries = 3 } = {}) {
    let lastErr;
    for (let attempt = 1; attempt <= retries; attempt++) {
        try {
            await page.reload({ waitUntil: 'load' });
            await page.waitForSelector('.save-container .trainer-card', { timeout: 15000 });
            await page.click('.save-container .trainer-card');
            await page.waitForFunction(gameReady, undefined, { timeout: gameReadyTimeout });
            await page.waitForTimeout(settleMs);
            return;
        } catch (err) {
            lastErr = err;
            // Same live-reload-collision hazard as loadGame's retry loop.
            if (attempt < retries) {
                await page.waitForTimeout(2000);
            }
        }
    }
    throw lastErr;
}

async function openSettingsTab(page, tabHref) {
    const isShown = await page.evaluate(() => document.getElementById('settingsModal')?.classList.contains('show'));
    if (!isShown) {
        await page.click('#startMenu .dropdown-toggle');
        await page.click('a[href="#settingsModal"]');
        await page.waitForSelector('#settingsModal.show', { timeout: 5000 });
    }
    await page.click(tabHref);
}

async function enableAcsrqBotOptions(page) {
    await openSettingsTab(page, 'a[href="#settings-acsrq"]');
    await page.waitForSelector('#checkbox-botOptions', { timeout: 5000 });
    if (!(await page.isChecked('#checkbox-botOptions'))) {
        await page.check('#checkbox-botOptions');
        await page.waitForTimeout(300);
    }
}

async function openBotScriptSection(page, sectionTitle) {
    await openSettingsTab(page, 'a[href="#settings-acsrq-script"]');
    const sectionId = `#settingsAcsrq${sectionTitle}`;
    await page.waitForSelector(`[href="${sectionId}"]`, { timeout: 5000 });
    const expanded = await page.evaluate((id) => document.querySelector(id)?.classList.contains('show'), sectionId);
    if (!expanded) {
        await page.click(`[href="${sectionId}"]`);
        await page.waitForTimeout(300);
    }
    return sectionId;
}

// Bootstrap 4 silently ignores modal('hide') while the show transition (~500ms) is still running,
// so wait that out first, then wait until the modal has really closed.
async function hideModal(page, selector) {
    await page.waitForFunction((sel) => !($(sel).data('bs.modal') || {})._isTransitioning, selector);
    await page.evaluate((sel) => $(sel).modal('hide'), selector);
    await page.waitForFunction((sel) => !document.querySelector(sel).classList.contains('show'), selector);
}

async function closeSettings(page) {
    await hideModal(page, '#settingsModal');
    await page.waitForTimeout(300);
}

async function setBotCheckbox(page, botStateName, checked) {
    const selector = `[id="checkbox-botstate.${botStateName}"]`;
    await closeSettings(page);
    await page.waitForSelector(selector, { timeout: 5000 });
    if (checked) {
        const disabled = await page.evaluate((s) => document.querySelector(s).disabled, selector);
        if (disabled) {
            throw new Error(`checkbox-botstate.${botStateName} is disabled - preconditions not met`);
        }
    }
    const isChecked = await page.isChecked(selector);
    if (isChecked !== checked) {
        if (checked) {
            await page.check(selector);
        } else {
            await page.uncheck(selector);
        }
    }
}

function consoleErrorCollector(page) {
    const errors = [];
    page.on('console', (msg) => {
        if (msg.type() === 'error') {
            errors.push(msg.text());
        }
    });
    page.on('pageerror', (err) => {
        errors.push(`[pageerror] ${err.message}`);
    });
    return errors;
}

module.exports = {
    loadGame,
    reloadAndContinue,
    openSettingsTab,
    enableAcsrqBotOptions,
    openBotScriptSection,
    closeSettings,
    hideModal,
    setBotCheckbox,
    consoleErrorCollector,
};
