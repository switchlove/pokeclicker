const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { setAcsrqSetting } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// Covers the "Needed Shiny" #battleContainer footer row, gated by the
// showShiny setting and acsrqFooter.showShiny/missingShinies (acsrq-ui.js).
test.describe('Needed Shiny battle footer widget', () => {
    let page;
    let errors;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await loadGame(page);
        await enableAcsrqBotOptions(page);
        await closeSettings(page);
        await page.evaluate(() => MapHelper.moveToRoute(2, GameConstants.Region.kanto));
        await page.waitForTimeout(300);
        // Drop pre-existing, environment-level noise (e.g. the translations
        // CDN/submodule 404s every page load hits in this dev setup) so the
        // final assertion only reflects errors this spec's own actions cause.
        errors.length = 0;
    });

    test.afterAll(async () => {
        await page.close();
    });

    const row = () => page.locator('#battleContainer .card-footer tr', { hasText: 'Needed Shiny' });

    test('is hidden while showShiny is off', async () => {
        await setAcsrqSetting(page, 'showShiny', false);
        await closeSettings(page);
        await expect(row()).toBeHidden();
    });

    test('on a route, shows the route\'s own missing-Pokemon list once showShiny is enabled', async () => {
        await setAcsrqSetting(page, 'showShiny', true);
        await closeSettings(page);
        await expect(row()).toBeVisible();

        const expected = await page.evaluate(() => {
            const poke = RouteHelper.getAvailablePokemonList(player.route, player.region);
            const missing = poke.filter((p) => !App.game.party.alreadyCaughtPokemonByName(p, true)).sort();
            return missing.length ? [...new Set(missing)].join(', ') : 'N/A';
        });
        await expect(row().locator('td').nth(1)).toHaveText(expected);
    });

    test('hides again once showShiny is disabled', async () => {
        await setAcsrqSetting(page, 'showShiny', false);
        await closeSettings(page);
        await expect(row()).toBeHidden();
    });

    test('reflects dungeon-context missing Pokemon/loot once in a dungeon (still gated by showShiny)', async () => {
        await page.evaluate(() => MapHelper.moveToTown('Viridian Forest'));
        await page.waitForTimeout(300);
        await expect(row()).toBeHidden();

        await setAcsrqSetting(page, 'showShiny', true);
        await closeSettings(page);
        await expect(row()).toBeVisible();

        const text = (await row().locator('td').nth(1).innerText()).trim();
        if (text !== 'N/A') {
            // Don't duplicate missingShinies' dungeon sort/highlight logic here -
            // just confirm every name it lists is genuinely not-yet-caught.
            const allUncaught = await page.evaluate(
                (displayed) => displayed.split(',').map((s) => s.trim()).every((name) => !App.game.party.alreadyCaughtPokemonByName(name, true)),
                text,
            );
            expect(allUncaught).toBe(true);
        }

        await setAcsrqSetting(page, 'showShiny', false);
        await closeSettings(page);
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
