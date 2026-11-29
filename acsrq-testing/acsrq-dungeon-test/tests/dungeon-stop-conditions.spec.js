const { test, expect } = require('../../acsrq-shared/test');
const { enterDungeonTown, setDungeonSetting } = require('./_helpers');

const DUNGEON_NAME = 'Viridian Forest';

test.describe.configure({ mode: 'serial' });

test.describe('dungeOpts stop-condition branches (dungeonBot.isRunning)', () => {
    let page;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        // Stay in town view (never start a real run) - dungeonBot.isRunning()
        // is unconditionally true while App.game.gameState === dungeon, so the
        // dungeOpts switch this file is testing is only actually reached from
        // town view.
        await enterDungeonTown(page);
    });

    test.afterAll(async () => {
        await page.close();
    });

    test('isRunning() is false whenever player.town is not a DungeonTown', async () => {
        // A real MapHelper.moveToTown('Pallet Town') round-trip was tried
        // here first, but reproducibly destabilized the page (the very next
        // evaluate() call would throw "Execution context was destroyed,
        // most likely because of a navigation") - moveToTown's full
        // navigation/render side effects are more than this guard clause
        // needs. Object.create(Town.prototype) satisfies `instanceof Town`
        // (in case anything else incidentally checks that) while failing
        // `instanceof DungeonTown`, without calling any real game function.
        await page.evaluate(() => {
            window.__origTown = player.town;
            player.town = Object.create(Town.prototype);
        });
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(false);
        await page.evaluate(() => { player.town = window.__origTown; });
    });

    test('isRunning() is unconditionally true while gameState === dungeon, regardless of dungeOpts', async () => {
        // Engineer a dungOptDT scenario that would resolve false on its own
        // (token balance below the threshold), then prove the gameState
        // guard overrides it. Uses the wallet.currencies mutation (already
        // exercised safely in enterDungeonTown/the dungOptDT test below)
        // rather than App.game.statistics.dungeonsCleared, which - for
        // reasons not fully isolated - reproducibly destabilized the page
        // here ("Execution context was destroyed") every time it was tried.
        await setDungeonSetting(page, 'minDT', 1000000);
        await page.evaluate(() => App.game.wallet.currencies[GameConstants.Currency.dungeonToken](0));
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await setDungeonSetting(page, 'dungeOpts', 'dungOptDT');
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(false);

        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.dungeon; });
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(true);
        await page.evaluate(() => { App.game.gameState = GameConstants.GameState.town; });

        // Restore a healthy balance for the later dungOptDT test / in case
        // this worker is reused for anything else.
        await page.evaluate(() => App.game.wallet.currencies[GameConstants.Currency.dungeonToken](1000000));
    });

    test('dungOptN (None): isRunning() is true', async () => {
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(true);
    });

    test('dungOptC (Clears): true while dungeonsCleared < maxClears, false once it reaches maxClears', async () => {
        // Calling the real dungeonsCleared[idx](N) observable directly
        // reproducibly destabilized the page ("Execution context was
        // destroyed") on this heavily-progressed save - almost certainly
        // because writing it fires real ClearDungeonRequirement/region-unlock
        // re-evaluation tied to that statistic, which doesn't expect the
        // clear count to suddenly drop.
        //
        // App.game.statistics.dungeonsCleared is itself a Proxy (see
        // StatisticStore) with a custom `set` trap that calls the existing
        // observable as a function (`obj[prop](value)`) rather than replacing
        // the array slot - so assigning dungeonsCleared[idx] = <anything>
        // still goes through the real observable, it doesn't swap it out.
        // Replacing the whole `dungeonsCleared` property with a plain array
        // bypasses the proxy entirely: isRunning() only ever reads through
        // it, so nothing needs to observe the change.
        const idx = await page.evaluate((name) => GameConstants.getDungeonIndex(name), DUNGEON_NAME);
        await setDungeonSetting(page, 'maxClears', 10);
        await page.evaluate((idx) => {
            window.__origDungeonsCleared = App.game.statistics.dungeonsCleared;
            const fake = [];
            fake[idx] = ko.observable(5);
            App.game.statistics.dungeonsCleared = fake;
        }, idx);
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await setDungeonSetting(page, 'dungeOpts', 'dungOptC');
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(true);

        await page.evaluate((idx) => { App.game.statistics.dungeonsCleared[idx](10); }, idx);
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(false);

        await page.evaluate(() => { App.game.statistics.dungeonsCleared = window.__origDungeonsCleared; });
    });

    test('dungOptSC (Shiny Check): isRunning() is true once DungeonRunner.dungeonCompleted() resolves false', async () => {
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await page.evaluate(() => {
            window.__origDungeonCompleted = DungeonRunner.dungeonCompleted;
            DungeonRunner.dungeonCompleted = () => false;
        });
        await setDungeonSetting(page, 'dungeOpts', 'dungOptSC');
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(true);
        await page.evaluate(() => { DungeonRunner.dungeonCompleted = window.__origDungeonCompleted; });
    });

    test('dungOptSC (Shiny Check): isRunning() is false once DungeonRunner.dungeonCompleted() resolves true', async () => {
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await page.evaluate(() => {
            window.__origDungeonCompleted = DungeonRunner.dungeonCompleted;
            DungeonRunner.dungeonCompleted = () => true;
        });
        await setDungeonSetting(page, 'dungeOpts', 'dungOptSC');
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(false);
        await page.evaluate(() => { DungeonRunner.dungeonCompleted = window.__origDungeonCompleted; });
    });

    test('dungOptDT (Dungeon Tokens Left): true while the token balance is >= minDT, false below it', async () => {
        await setDungeonSetting(page, 'minDT', 100);
        await page.evaluate(() => App.game.wallet.currencies[GameConstants.Currency.dungeonToken](150));
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await setDungeonSetting(page, 'dungeOpts', 'dungOptDT');
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(true);

        await page.evaluate(() => App.game.wallet.currencies[GameConstants.Currency.dungeonToken](50));
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(false);

        // Restore a healthy balance in case this worker is reused for anything else.
        await page.evaluate(() => App.game.wallet.currencies[GameConstants.Currency.dungeonToken](1000000));
    });

    test('dungOptPR (Pokerus Resistance): isRunning() is true while RouteHelper.minPokerus() is below Pokerus.Resistant', async () => {
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await page.evaluate(() => {
            window.__origMinPokerus = RouteHelper.minPokerus;
            RouteHelper.minPokerus = () => GameConstants.Pokerus.Infected;
        });
        await setDungeonSetting(page, 'dungeOpts', 'dungOptPR');
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(true);
        await page.evaluate(() => { RouteHelper.minPokerus = window.__origMinPokerus; });
    });

    test('dungOptPR (Pokerus Resistance): isRunning() is false once RouteHelper.minPokerus() reaches Pokerus.Resistant', async () => {
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await page.evaluate(() => {
            window.__origMinPokerus = RouteHelper.minPokerus;
            RouteHelper.minPokerus = () => GameConstants.Pokerus.Resistant;
        });
        await setDungeonSetting(page, 'dungeOpts', 'dungOptPR');
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(false);
        await page.evaluate(() => { RouteHelper.minPokerus = window.__origMinPokerus; });
    });

    test('dungOptPR edge case: an uncaught Pokemon in the pool makes minPokerus resolve NaN, so isRunning() resolves false - documented behavior, not assumed to be a bug', async () => {
        // Math.min(3, undefined) === NaN whenever any of the dungeon's
        // allAvailablePokemon() hasn't been caught yet (pokerus is undefined
        // for an uncaught Pokemon), and NaN compared with < is always false -
        // exercised here against the real (unstubbed) RouteHelper.minPokerus.
        const minPokerusResult = await page.evaluate(() => RouteHelper.minPokerus(['Definitely Not A Caught Pokemon Name']));
        expect(minPokerusResult).toBeNaN();

        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await page.evaluate(() => {
            window.__origAllAvailable = player.town.dungeon.allAvailablePokemon;
            player.town.dungeon.allAvailablePokemon = () => ['Definitely Not A Caught Pokemon Name'];
        });
        await setDungeonSetting(page, 'dungeOpts', 'dungOptPR');
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(false);
        await page.evaluate(() => { player.town.dungeon.allAvailablePokemon = window.__origAllAvailable; });
    });

    test('dungOptRSC (Region Shiny Count): isRunning() is true while region shinies caught is below maxRegionShinies', async () => {
        await setDungeonSetting(page, 'maxRegionShinies', 99999); // comfortably above any real fixture count
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await setDungeonSetting(page, 'dungeOpts', 'dungOptRSC');
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(true);
    });

    test('dungOptRSC (Region Shiny Count): isRunning() is false once region shinies caught reaches maxRegionShinies', async () => {
        await setDungeonSetting(page, 'maxRegionShinies', 0); // already "met" regardless of the fixture's actual count
        await setDungeonSetting(page, 'dungeOpts', 'dungOptN');
        await setDungeonSetting(page, 'dungeOpts', 'dungOptRSC');
        expect(await page.evaluate(() => dungeonBot.isRunning())).toBe(false);
    });
});
