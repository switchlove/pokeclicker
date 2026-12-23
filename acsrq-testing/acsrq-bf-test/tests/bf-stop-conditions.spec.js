const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterBattleFrontier, setBfBotEnabled, setBfOpt, setBfMaxLvl, setBfMaxTime, pauseBfBotInterval, stubBattleFrontierAutoProgress,
} = require('./_helpers');


// bfBot (src/acsrq/acsrq-bots/bfBot.js) only acts while
// App.game.gameState === GameConstants.GameState.battleFrontier (8), and
// whenever no run is active it unconditionally calls
// BattleFrontierRunner.checkpoint(0); .start(false) - it never resumes a
// checkpoint. Each scenario below drives a single deterministic tick via
// window.bfBot() rather than racing the bot's own 100ms self-interval, with
// the game's own real-time combat/timer loop stubbed out so nothing else
// changes stage()/timeLeft()/started() out from under these assertions.
test.describe('bfBot stop-condition logic', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterBattleFrontier(page);
        await setBfBotEnabled(page, true);
        await pauseBfBotInterval(page);
        await stubBattleFrontierAutoProgress(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('None: enabling the bot with no run active starts a fresh run at stage 1', async () => {
        errors.length = 0;
        await setBfOpt(page, 'bfOptN');
        await page.evaluate(() => BattleFrontierRunner.end());

        await page.evaluate(() => window.bfBot());

        expect(await page.evaluate(() => BattleFrontierRunner.started())).toBe(true);
        expect(await page.evaluate(() => BattleFrontierRunner.stage())).toBe(1);
        expect(errors).toEqual([]);
    });

    test('None: an arbitrarily high stage never triggers an end()', async () => {
        errors.length = 0;
        await page.evaluate(() => BattleFrontierRunner.stage(9999));

        await page.evaluate(() => window.bfBot());

        expect(await page.evaluate(() => BattleFrontierRunner.started())).toBe(true);
        expect(errors).toEqual([]);
    });

    test('Level: run is not ended while stage is below maxLvl', async () => {
        errors.length = 0;
        // Reset to a known-active run before switching modes - bfBot reads
        // the new mode's condition against whatever state is already active,
        // so leaving stage() at 9999 from the previous scenario would trip
        // the Level check the instant it's selected.
        await page.evaluate(() => { BattleFrontierRunner.end(); BattleFrontierRunner.checkpoint(0); BattleFrontierRunner.start(false); });
        await setBfOpt(page, 'bfOptL');
        await setBfMaxLvl(page, 5);
        await page.evaluate(() => BattleFrontierRunner.stage(4));

        await page.evaluate(() => window.bfBot());

        expect(await page.evaluate(() => BattleFrontierRunner.started())).toBe(true);
        expect(errors).toEqual([]);
    });

    test('Level: run ends and restarts once stage reaches maxLvl', async () => {
        errors.length = 0;
        await page.evaluate(() => BattleFrontierRunner.stage(5));

        await page.evaluate(() => window.bfBot());

        expect(await page.evaluate(() => Settings.getSetting('botstate.bf').value)).toBe(true);
        expect(await page.evaluate(() => BattleFrontierRunner.started())).toBe(false);

        await page.evaluate(() => window.bfBot());

        expect(await page.evaluate(() => BattleFrontierRunner.started())).toBe(true);
        expect(await page.evaluate(() => BattleFrontierRunner.stage())).toBe(1);
        expect(errors).toEqual([]);
    });

    // bfBot's 'bfOptT' branch is an if/started()/else - a tick that starts a
    // fresh run (the else branch) doesn't also evaluate the time check that
    // same tick, but the very next tick does, against the timer the first
    // tick just reset to GameConstants.GYM_TIME (timeLeftSeconds() === 30.0).
    // maxTime is set explicitly here (like maxLvl above) rather than relying
    // on whatever default happens to be active: this suite's save fixture
    // carries its own persisted Settings values (saved values always win
    // over a Setting's compiled default for a returning save), so an
    // ambient/default-driven assertion here wouldn't actually be exercising
    // src/acsrq/acsrq-ui.js's compiled default at all. That compiled default
    // previously was 30 - the exact maximum timeLeftSeconds() can ever read -
    // which made "Time" mode end every run one tick (100ms in real play)
    // after starting it, forever, without ever letting a single Pokemon be
    // fought; it's now 10, but that fix only benefits saves that have never
    // touched this setting before.
    test('Time: a freshly-started run survives the tick after starting', async () => {
        errors.length = 0;
        await page.evaluate(() => { BattleFrontierRunner.end(); BattleFrontierRunner.checkpoint(0); });
        await setBfOpt(page, 'bfOptT');
        await setBfMaxTime(page, 10);

        // Tick 1: no run is active, so this starts one, resetting
        // timeLeftSeconds() to 30.0 (the bfOptT branch's else - it doesn't
        // also evaluate the time check on this same tick).
        await page.evaluate(() => window.bfBot());
        expect(await page.evaluate(() => BattleFrontierRunner.started())).toBe(true);

        // Tick 2: started() is now true, so this is the tick that actually
        // evaluates timeLeftSeconds() <= maxTime against the timer tick 1 just
        // reset - this must not end the run while well above the threshold.
        await page.evaluate(() => window.bfBot());
        expect(await page.evaluate(() => BattleFrontierRunner.started())).toBe(true);
        expect(errors).toEqual([]);
    });

    test('Time: run ends and restarts once the per-Pokemon clock drops to maxTime seconds or below', async () => {
        errors.length = 0;
        await page.evaluate(() => BattleFrontierRunner.timeLeft(900)); // timeLeftSeconds() -> 9.0

        await page.evaluate(() => window.bfBot());

        expect(await page.evaluate(() => Settings.getSetting('botstate.bf').value)).toBe(true);
        expect(await page.evaluate(() => BattleFrontierRunner.started())).toBe(false);

        await page.evaluate(() => window.bfBot());

        expect(await page.evaluate(() => BattleFrontierRunner.started())).toBe(true);
        expect(await page.evaluate(() => BattleFrontierRunner.stage())).toBe(1);
        expect(errors).toEqual([]);
    });

    test('auto-start always discards any existing checkpoint and restarts at stage 1', async () => {
        errors.length = 0;
        await page.evaluate(() => BattleFrontierRunner.end());
        await page.evaluate(() => { BattleFrontierRunner.checkpoint(40); });
        expect(await page.evaluate(() => BattleFrontierRunner.started())).toBe(false);

        await page.evaluate(() => window.bfBot());

        expect(await page.evaluate(() => BattleFrontierRunner.started())).toBe(true);
        expect(await page.evaluate(() => BattleFrontierRunner.stage())).toBe(1);
        expect(errors).toEqual([]);
    });

    test('disabling the bot checkbox stops it from acting even past the stop threshold', async () => {
        errors.length = 0;
        await setBfOpt(page, 'bfOptL');
        await setBfMaxLvl(page, 5);
        await page.evaluate(() => BattleFrontierRunner.stage(5));
        await setBfBotEnabled(page, false);

        await page.evaluate(() => window.bfBot());

        // Still started - clickEngagedBF being false short-circuits bfBot()
        // entirely, so the Level stop-condition never even gets evaluated.
        expect(await page.evaluate(() => BattleFrontierRunner.started())).toBe(true);
        expect(errors).toEqual([]);
    });
});
