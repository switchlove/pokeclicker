const { test, expect } = require('../../acsrq-shared/test');
const { loadGame, enableAcsrqBotOptions, closeSettings } = require('../../acsrq-shared/acsrq-helpers');

const CHECKBOX = '[id="checkbox-botstate.bf"]';

test.describe.configure({ mode: 'serial' });

// The checkbox's `visible` condition (TownList['Battle Frontier'].isUnlocked())
// goes through this fork's custom challenge-requirement system
// (ChallengeRequirements in src/acsrq/acsrq-challenges/acsrq-movement.js),
// which caches a town as permanently unlocked once its (possibly
// challenge-swapped) requirements are first satisfied - so it isn't
// meaningfully re-testable by granting/revoking the vanilla badge requirement
// on an already-progressed save. This suite instead focuses on the `enable`
// condition (`!player.route && player.town.name === 'Battle Frontier'`),
// which is the one bfBot's checkbox-state polling (acsrqSettings() in
// src/acsrq/acsrq.js) actually cares about, and which reacts live with no
// caching involved.
test.describe('Battle Frontier bot checkbox gating', () => {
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

    test('checkbox is visible but disabled while not standing in Battle Frontier town', async () => {
        const town = await page.evaluate(() => player.town?.name);
        expect(town).not.toBe('Battle Frontier');
        await expect(page.locator(CHECKBOX)).toBeVisible();
        await expect(page.locator(CHECKBOX)).toBeDisabled();
    });

    test('checkbox becomes enabled once the player is moved into Battle Frontier town', async () => {
        await page.evaluate(() => MapHelper.moveToTown('Battle Frontier'));
        await expect(page.locator(CHECKBOX)).toBeEnabled();
    });

    test('checkbox becomes disabled again once the player leaves the town', async () => {
        await page.evaluate(() => MapHelper.moveToTown(GameConstants.StartingTowns[player.highestRegion()]));
        await expect(page.locator(CHECKBOX)).toBeDisabled();
    });
});
