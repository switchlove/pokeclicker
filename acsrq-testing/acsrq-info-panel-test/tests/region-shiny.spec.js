const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');


test.describe.configure({ mode: 'serial' });

// Covers the "Region Shinies" info row, bound to the acsrqInfo.regionShiny
// ko.pureComputed (acsrq-ui.js). The expected value is independently
// recomputed from the same App.game.party API the computed itself reads,
// mirroring boosted-route-info-panel.spec.js's pattern rather than
// hardcoding a count tied to this specific save fixture.
test.describe('Region Shinies info row', () => {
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

    test('displays "<shiny count> / <total count>" for the current region', async () => {
        const expected = await page.evaluate(() => {
            const regionPoke = App.game.party.caughtPokemon.filter((p) => p.id > 0 && PokemonHelper.calcNativeRegion(p.name) === player.region);
            const shinyPoke = regionPoke.filter((p) => p.shiny);
            return `${shinyPoke.length} / ${regionPoke.length}`;
        });

        const row = page.locator('#acsrqInfoBody tr', { hasText: 'Region Shinies' });
        const displayed = await row.locator('td').first().textContent();

        expect(displayed.trim()).toBe(expected);
    });

    test('updates after a region-native Pokemon becomes shiny', async () => {
        const found = await page.evaluate(() => {
            const candidate = App.game.party.caughtPokemon.find((p) => p.id > 0 && PokemonHelper.calcNativeRegion(p.name) === player.region && !p.shiny);
            return Boolean(candidate);
        });
        // This save fixture's current region may already be 100% shiny -
        // skip rather than fail on a precondition this spec doesn't control.
        test.skip(!found, 'No non-shiny region-native Pokemon left in this save fixture to convert');

        const row = page.locator('#acsrqInfoBody tr', { hasText: 'Region Shinies' }).locator('td').first();
        const before = (await row.textContent()).trim();

        await page.evaluate(() => {
            const candidate = App.game.party.caughtPokemon.find((p) => p.id > 0 && PokemonHelper.calcNativeRegion(p.name) === player.region && !p.shiny);
            candidate.shiny = true;
        });
        await page.waitForTimeout(200);

        const after = (await row.textContent()).trim();
        expect(after).not.toBe(before);
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
