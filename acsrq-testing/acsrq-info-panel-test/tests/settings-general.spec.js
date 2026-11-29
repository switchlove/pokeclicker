const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, openSettingsTab, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { setAcsrqSetting, openAcsrqSection } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// Covers the non-bot-specific toggles/number inputs in the default ACSRQ
// Settings tab (#settings-acsrq): hideNoti, disableSave, disEvent, noWander,
// showLoot, showShiny, trackPhases, plus the botCompleteNotifyDuration and
// phaseCount(setting) number inputs. Only botOptions is exercised by any
// existing suite (via enableAcsrqBotOptions) - the rest are untested.
//
// Note: the "phaseCount" *setting* tested here (max number of phases kept in
// the Phase Tracker modal) is unrelated to the #phaseCount *element*
// (current per-area phase value shown in the Info row) covered by
// phase-counter.spec.js - they happen to share a name but are different
// settings/elements with different selectors (input[name=] vs #id).
test.describe('ACSRQ general Settings tab', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await loadGame(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
        // Drop pre-existing, environment-level noise (e.g. the translations
        // CDN/submodule 404s every page load hits in this dev setup) so the
        // final assertion only reflects errors this spec's own actions cause.
        errors.length = 0;
    });

    test.afterAll(async () => {
        await page.close();
    });

    for (const name of ['hideNoti', 'disableSave', 'disEvent', 'noWander', 'showLoot', 'showShiny', 'trackPhases']) {
        test(`${name} checkbox persists and re-shows checked after reopening Settings`, async () => {
            await setAcsrqSetting(page, name, true);
            expect(await page.evaluate((n) => Settings.getSetting(n).observableValue(), name)).toBe(true);

            await closeSettings(page);
            await openSettingsTab(page, 'a[href="#settings-acsrq"]');
            await expect(page.locator(`[id="checkbox-${name}"]`)).toBeChecked();

            // restore default (false) so this test is independently re-runnable
            await setAcsrqSetting(page, name, false);
            await closeSettings(page);
        });
    }

    test('botCompleteNotifyDuration persists a typed value', async () => {
        const scope = await openAcsrqSection(page, 'UI');
        const input = page.locator(`${scope} input[name="botCompleteNotifyDuration"]`);
        await input.fill('12');
        await input.dispatchEvent('change');
        await page.waitForTimeout(150);

        expect(Number(await page.evaluate(() => Settings.getSetting('botCompleteNotifyDuration').observableValue()))).toBe(12);
        await closeSettings(page);
    });

    test('phaseCount (Phases section max-tracked-phases setting) persists a typed value', async () => {
        const scope = await openAcsrqSection(page, 'Phases');
        const input = page.locator(`${scope} input[name="phaseCount"]`);
        await input.fill('42');
        await input.dispatchEvent('change');
        await page.waitForTimeout(150);

        expect(Number(await page.evaluate(() => Settings.getSetting('phaseCount').observableValue()))).toBe(42);
        await closeSettings(page);
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
