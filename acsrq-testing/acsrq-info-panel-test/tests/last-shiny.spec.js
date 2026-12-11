const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const { forceLastShiny } = require('./_helpers');


test.describe.configure({ mode: 'serial' });

// Covers the #lastEncounterPoke ("Last Shiny") info row (acsrq.js's
// lastPokeEncounter()). A fresh import always starts with no recorded shiny,
// since acsrq-${Save.key} doesn't exist yet for a brand-new Save.key.
test.describe('Last Shiny info row', () => {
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

    test('shows N/A on a fresh import with no prior shiny recorded', async () => {
        await expect(page.locator('#lastEncounterPoke > td:nth-child(1)')).toHaveText('N/A');
    });

    test('shows a "W: " prefix for a wild encounter', async () => {
        await forceLastShiny(page, { id: '25', type: 'W: ' });
        await expect(page.locator('#lastEncounterPoke > td:nth-child(1)')).toHaveText('W: Pikachu');
    });

    test('shows a "B: " prefix for a boss/dungeon encounter', async () => {
        await forceLastShiny(page, { id: '1', type: 'B: ' });
        await expect(page.locator('#lastEncounterPoke > td:nth-child(1)')).toHaveText('B: Bulbasaur');
    });

    test('shows a "T: " prefix for a trainer/gym encounter', async () => {
        await forceLastShiny(page, { id: '4', type: 'T: ' });
        await expect(page.locator('#lastEncounterPoke > td:nth-child(1)')).toHaveText('T: Charmander');
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
