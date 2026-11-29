const { test, expect } = require('../../acsrq-shared/test');
const { consoleErrorCollector } = require('../../acsrq-shared/acsrq-helpers');
const {
    enterGymTown, setGymBotEnabled, setGymOpt, setGymE4Opt, setMaxClearsGym, pauseGymBotInterval,
} = require('./_helpers');


// gymBot (src/acsrq/acsrq-bots/gymBot.js) only acts while
// App.game.gameState === GameConstants.GameState.town, and always picks from
// player.town.content.filter(c => c instanceof Gym && c.isUnlocked())[gymE4Opts - 1]
// (falling back to the first unlocked Gym). Each scenario below drives a
// single deterministic tick via window.gymBot() rather than racing the
// bot's own 100ms self-interval, and resolves any started battle directly
// via GymRunner.gymWon() rather than waiting out real-time combat.
test.describe('gymBot stop-condition and gym-selection logic', () => {
    let page;
    let errors;
    let originalPewterClears;

    test.beforeAll(async ({ browser }) => {
        page = await browser.newPage();
        errors = consoleErrorCollector(page);
        await enterGymTown(page, { town: 'Pewter City' });
        originalPewterClears = await page.evaluate(
            () => App.game.statistics.gymsDefeated[GameConstants.getGymIndex('Pewter City')](),
        );
        await setGymBotEnabled(page, true);
        await pauseGymBotInterval(page);
    });

    test.afterAll(async () => {
        // Restore the clears stat in case this worker is reused for anything else.
        // Note: this must not return the observable's setter result (Statistics'
        // indexed stat arrays crash page.evaluate's thenable check if a returned
        // value bubbles back through them - see the other gymsDefeated(...) calls
        // below for the same reason).
        await page.evaluate(
            (orig) => { App.game.statistics.gymsDefeated[GameConstants.getGymIndex('Pewter City')](orig); },
            originalPewterClears,
        );
        await page.close();
    });

    test('None: enabling the bot with no run active starts a fresh gym run', async () => {
        errors.length = 0;
        await setGymOpt(page, 'gymOptN');

        await page.evaluate(() => window.gymBot());

        expect(await page.evaluate(() => GymRunner.running())).toBe(true);
        expect(await page.evaluate(() => App.game.gameState === GameConstants.GameState.gym)).toBe(true);
        expect(await page.evaluate(() => GymRunner.gymObservable().town)).toBe('Pewter City');
        expect(errors).toEqual([]);
    });

    test('None: winning the gym lets the bot restart on the very next tick', async () => {
        errors.length = 0;
        await page.evaluate(() => GymRunner.gymWon(GymRunner.gymObservable()));
        expect(await page.evaluate(() => GymRunner.running())).toBe(false);

        await page.evaluate(() => window.gymBot());

        expect(await page.evaluate(() => GymRunner.running())).toBe(true);
        expect(errors).toEqual([]);
    });

    test('Clears: a tick starts the gym while clears are below maxClearsGym', async () => {
        errors.length = 0;
        await page.evaluate(() => GymRunner.gymWon(GymRunner.gymObservable()));
        await setGymOpt(page, 'gymOptC');
        await setMaxClearsGym(page, 50);
        await page.evaluate(() => { App.game.statistics.gymsDefeated[GameConstants.getGymIndex('Pewter City')](10); });

        await page.evaluate(() => window.gymBot());

        expect(await page.evaluate(() => GymRunner.running())).toBe(true);
        expect(errors).toEqual([]);
    });

    test('Clears: a tick withholds the gym once clears reach maxClearsGym', async () => {
        errors.length = 0;
        await page.evaluate(() => GymRunner.gymWon(GymRunner.gymObservable()));
        await page.evaluate(() => { App.game.statistics.gymsDefeated[GameConstants.getGymIndex('Pewter City')](50); });

        await page.evaluate(() => window.gymBot());

        expect(await page.evaluate(() => GymRunner.running())).toBe(false);
        expect(await page.evaluate(() => App.game.gameState === GameConstants.GameState.town)).toBe(true);
        expect(errors).toEqual([]);
    });

    test('disabling the bot checkbox stops it from acting', async () => {
        errors.length = 0;
        // None mode would normally start a fresh run on this tick - asserting
        // that no run starts (rather than that an already-started run "stays
        // started") avoids racing this save's own combat resolution, which
        // wins instantly against Pewter City's low-level Pokemon regardless
        // of gymBot.
        await page.evaluate(() => { if (GymRunner.running()) GymRunner.gymWon(GymRunner.gymObservable()); });
        await setGymOpt(page, 'gymOptN');
        await setGymBotEnabled(page, false);

        await page.evaluate(() => window.gymBot());

        // clickEngagedG being false short-circuits gymBot() entirely, so even
        // though None mode would otherwise act, nothing happens.
        expect(await page.evaluate(() => GymRunner.running())).toBe(false);
        expect(await page.evaluate(() => App.game.gameState === GameConstants.GameState.town)).toBe(true);
        expect(errors).toEqual([]);
    });

    // Indigo Plateau Kanto's content is five sequential Gym entries (the
    // Elite Four plus the Champion), each chain-gated behind the previous
    // one's badge. gymE4Opts selects an index into that filtered, unlocked
    // list, so this also exercises gymBot picking something other than the
    // first unlocked Gym in a town.
    test('gymE4Opts=1 fights the first unlocked Gym (Elite Lorelei) in a multi-gym town', async () => {
        errors.length = 0;
        await page.evaluate(() => { if (GymRunner.running()) GymRunner.gymWon(GymRunner.gymObservable()); });
        await setGymBotEnabled(page, true);
        await setGymOpt(page, 'gymOptN');
        await page.evaluate(() => MapHelper.moveToTown('Indigo Plateau Kanto'));
        // Grant the whole Elite Four badge chain so all five Gym entries in
        // this town are unlocked, regardless of whether this save already
        // cleared them.
        await page.evaluate(() => {
            [BadgeEnums.Earth, BadgeEnums.Elite_Lorelei, BadgeEnums.Elite_Bruno, BadgeEnums.Elite_Agatha, BadgeEnums.Elite_Lance]
                .forEach((b) => App.game.badgeCase.gainBadge(b));
        });
        await setGymE4Opt(page, 1);

        await page.evaluate(() => window.gymBot());

        expect(await page.evaluate(() => GymRunner.running())).toBe(true);
        expect(await page.evaluate(() => GymRunner.gymObservable().town)).toBe('Elite Lorelei');
        expect(errors).toEqual([]);

        await page.evaluate(() => GymRunner.gymWon(GymRunner.gymObservable()));
    });

    test('gymE4Opts=2 fights the second unlocked Gym (Elite Bruno)', async () => {
        errors.length = 0;
        await setGymE4Opt(page, 2);

        await page.evaluate(() => window.gymBot());

        expect(await page.evaluate(() => GymRunner.running())).toBe(true);
        expect(await page.evaluate(() => GymRunner.gymObservable().town)).toBe('Elite Bruno');
        expect(errors).toEqual([]);

        await page.evaluate(() => GymRunner.gymWon(GymRunner.gymObservable()));
    });

    test('gymE4Opts=3 fights the third unlocked Gym (Elite Agatha)', async () => {
        errors.length = 0;
        await setGymE4Opt(page, 3);

        await page.evaluate(() => window.gymBot());

        expect(await page.evaluate(() => GymRunner.running())).toBe(true);
        expect(await page.evaluate(() => GymRunner.gymObservable().town)).toBe('Elite Agatha');
        expect(errors).toEqual([]);

        await page.evaluate(() => GymRunner.gymWon(GymRunner.gymObservable()));
    });

    test('gymE4Opts=4 fights the fourth unlocked Gym (Elite Lance)', async () => {
        errors.length = 0;
        await setGymE4Opt(page, 4);

        await page.evaluate(() => window.gymBot());

        expect(await page.evaluate(() => GymRunner.running())).toBe(true);
        expect(await page.evaluate(() => GymRunner.gymObservable().town)).toBe('Elite Lance');
        expect(errors).toEqual([]);

        await page.evaluate(() => GymRunner.gymWon(GymRunner.gymObservable()));
    });

    test('gymE4Opts=5 fights the fifth unlocked Gym (Champion Blue)', async () => {
        errors.length = 0;
        await setGymE4Opt(page, 5);

        await page.evaluate(() => window.gymBot());

        expect(await page.evaluate(() => GymRunner.running())).toBe(true);
        expect(await page.evaluate(() => GymRunner.gymObservable().town)).toBe('Champion Blue');
        expect(errors).toEqual([]);

        await page.evaluate(() => GymRunner.gymWon(GymRunner.gymObservable()));
    });
});
