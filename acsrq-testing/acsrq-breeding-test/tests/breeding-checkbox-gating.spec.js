const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings } = require('../../acsrq-shared/acsrq-helpers');

const CHECKBOX = '[id="checkbox-botstate.breeding"]';

test.describe.configure({ mode: 'serial' });

test.describe('Breeding bot checkbox gating', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        await loadGame(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    // Unlike gymBot (disabled when not in a gym town) or bfBot (disabled until
    // the player reaches Battle Frontier), the breeding checkbox has no
    // location requirement. Its `enable` binding is hardcoded `true` in the
    // ACSRQ UI — the checkbox is always visible and always enabled once the
    // master "bot options" toggle is on.
    test('checkbox is visible after loading the shared save', async () => {
        await expect(page.locator(CHECKBOX)).toBeVisible();
    });

    test('checkbox is enabled (no location or progression gate)', async () => {
        await expect(page.locator(CHECKBOX)).toBeEnabled();
    });

    test('checkbox can be unchecked', async () => {
        await page.uncheck(CHECKBOX);
        await expect(page.locator(CHECKBOX)).not.toBeChecked();
    });

    test('checkbox can be re-checked', async () => {
        await page.check(CHECKBOX);
        await expect(page.locator(CHECKBOX)).toBeChecked();
    });
});
