const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings, consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');


test.describe.configure({ mode: 'serial' });

// Covers the "Event Uniques" info row, bound to the acsrqInfo.uniqueEvent
// ko.pureComputed (acsrq-ui.js), which checks App.game.party.alreadyCaughtPokemonByName
// against a hardcoded ~35-entry event-exclusive Pokemon list private to that
// closure. Deliberately doesn't duplicate that whole list here (it changes
// whenever a new seasonal event ships) - instead checks the rendered format
// and reactivity using one specific list entry ('Surfing Pikachu'), skipping
// the increment assertion if this save fixture happens to already have it.
test.describe('Event Uniques info row', () => {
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

    async function readRow(p) {
        const text = await p.locator('#acsrqInfoBody tr', { hasText: 'Event Uniques' }).locator('td').first().textContent();
        return text.trim();
    }

    test('displays "<caught> / <total>"', async () => {
        expect(await readRow(page)).toMatch(/^\d+ \/ \d+$/);
    });

    test('increases by 1 after catching an event-exclusive Pokemon not yet caught', async () => {
        const target = 'Surfing Pikachu';
        const alreadyCaught = await page.evaluate((name) => App.game.party.alreadyCaughtPokemonByName(name), target);
        test.skip(alreadyCaught, `${target} is already caught in this save fixture - nothing to increment`);

        const [beforeCount, total] = (await readRow(page)).split(' / ').map(Number);

        await page.evaluate((name) => App.game.party.gainPokemonByName(name), target);
        await page.waitForTimeout(200);

        expect(await readRow(page)).toBe(`${beforeCount + 1} / ${total}`);
    });

    test('no console errors were raised', async () => {
        expect(errors).toEqual([]);
    });
});
