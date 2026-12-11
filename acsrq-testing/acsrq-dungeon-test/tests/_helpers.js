// Dungeon-suite-local helpers (not part of the cross-suite acsrq-shared module,
// since these encode dungeon-specific mechanics that wouldn't apply to other
// bots). Unlike the Safari suite, nothing in the main layout ever covers
// #acsrqContainer while in a dungeon town/dungeon (the Safari Zone is a
// Bootstrap modal; dungeons render inline), so there's no hide/show-modal
// dance needed here.
const {
    loadGame,
    enableAcsrqBotOptions,
    closeSettings,
    setBotCheckbox,
    openBotScriptSection,
} = require('../../acsrq-shared/acsrq-helpers');

const DEFAULT_DUNGEON = 'Viridian Forest';

// Loads the game, enables the master ACSRQ "bot options" switch, grants the
// Dungeon Ticket, tops up Dungeon Tokens (so every spec is independent of the
// fixture's actual balance and never blocked by initializeDungeon's token
// check), clears any hired dungeon guide (so its autonomous movement can't
// compete with the bot during a test), and teleports the player into a
// DungeonTown via MapHelper.moveToTown. Leaves the bot checkbox
// enabled-but-unchecked and the player in town view, mirroring how
// enterSafariZone leaves Safari open-but-unchecked.
async function enterDungeonTown(page, { savePath, dungeonName = DEFAULT_DUNGEON, dungeonTokens = 1000000 } = {}) {
    await loadGame(page, { savePath });
    await enableAcsrqBotOptions(page);
    await closeSettings(page);
    await page.evaluate(({ dungeonName, dungeonTokens }) => {
        // The shared fixture is a heavily-progressed save (huge currency/stats/
        // Pokedex), and Game.prototype.save() runs a full JSON.stringify of the
        // entire player + game state to localStorage on every ~10s autosave
        // tick - confirmed via src/scripts/Game.ts/Save.ts. That blocking
        // serialization occasionally colliding with an in-flight
        // page.evaluate() reproducibly surfaced as "Execution context was
        // destroyed, most likely because of a navigation" in one suite file.
        // Tests reload the save fresh every run anyway, so disable autosave
        // entirely rather than tolerate that risk suite-wide.
        Settings.setSettingByName('disableAutoSave', true);
        App.game.keyItems.gainKeyItem(KeyItemType.Dungeon_ticket, true);
        App.game.wallet.currencies[GameConstants.Currency.dungeonToken](dungeonTokens);
        DungeonGuides.hired(null);
        MapHelper.moveToTown(dungeonName);
    }, { dungeonName, dungeonTokens });
    await page.waitForFunction(() => App.game.gameState === GameConstants.GameState.town, undefined, { timeout: 10000 });
}

// enterDungeonTown, then starts the run directly via
// DungeonRunner.initializeDungeon(dungeonList[dungeonName]) - the same
// function the town's "Start Dungeon" button calls - bypassing the click so
// tests don't depend on the button's affordability styling. By default also
// scrubs every `enemy` tile on the starting floor to `empty`, since the board
// is randomly generated per run (DungeonMap.generateMap shuffles tiles) and
// DungeonMap.moveToTile auto-triggers DungeonBattle.generateNewEnemy() when
// stepping onto one - bot-driven movement tests need a clean board to reason
// about so they aren't derailed by an unplanned battle. Also tops up
// DungeonRunner.timeLeft() generously, since the dungeon clock ticks down in
// real time and a test that takes more than DUNGEON_TIME (60s) of wall-clock
// time across its evaluate() round-trips would otherwise risk a
// timeout-driven dungeonLost()/returnToTown() mid-test.
async function enterDungeonRun(page, { savePath, dungeonName = DEFAULT_DUNGEON, dungeonTokens = 1000000, scrubEnemyTilesOnEntry = true } = {}) {
    await enterDungeonTown(page, { savePath, dungeonName, dungeonTokens });
    await freshDungeonBoard(page, dungeonName);
    if (scrubEnemyTilesOnEntry) {
        await scrubEnemyTiles(page);
    }
}

// Re-rolls a brand-new board for the given (already-entered) dungeon via
// DungeonRunner.initializeDungeon, and tops up the dungeon clock. Used both
// by enterDungeonRun and by any test/beforeEach that needs to discard
// whatever a still-live bot interval did to the board during an earlier
// setup step (e.g. the few real seconds spent waiting for clickEngagedD to
// sync can be enough time for the bot to fully explore Viridian Forest's
// tiny 5x5 floor on its own).
async function freshDungeonBoard(page, dungeonName = DEFAULT_DUNGEON) {
    await page.evaluate((name) => DungeonRunner.initializeDungeon(dungeonList[name]), dungeonName);
    await page.waitForFunction(() => App.game.gameState === GameConstants.GameState.dungeon && !!DungeonRunner.map, undefined, { timeout: 10000 });
    // initializeDungeon resets fightingBoss/dungeonFinished but NOT
    // DungeonRunner.fighting or DungeonBattle.catching - if a previous test
    // (in the same file/page) engaged an enemy or the boss, those observables
    // stay true into the new run, and dungeonBot() has its own top-level
    // `if (fighting() || catching()) return;` guard that would then silently
    // no-op every tick. Force a clean combat state on every fresh board.
    await page.evaluate(() => { DungeonRunner.fighting(false); DungeonBattle.catching(false); });
    await page.evaluate(() => DungeonRunner.timeLeft(GameConstants.DUNGEON_TIME * 100));
}

// Converts every `enemy`-type tile on the given floor (default: the player's
// current floor) of the live dungeon board to `empty`, in place. Exposed
// separately from enterDungeonRun so a test that moves to a new (fresh,
// unscrubbed) floor mid-run can re-scrub without re-entering the whole
// dungeon.
async function scrubEnemyTiles(page, floor) {
    await page.evaluate((floor) => {
        const f = floor ?? DungeonRunner.map.playerPosition().floor;
        DungeonRunner.map.board()[f].forEach((row) => row.forEach((tile) => {
            if (tile.type() === GameConstants.DungeonTileType.enemy) {
                tile.type(GameConstants.DungeonTileType.empty);
            }
        }));
    }, floor);
}

// Toggles the dungeon bot's enable checkbox. acsrqSettings() (acsrq.js) reads
// the live DOM checkbox's `disabled`/`checked` state on its own poll cycle to
// derive `clickEngagedD`, exactly the same mechanism the Safari suite already
// relies on for `clickEngagedS` - so checking/unchecking the box takes a few
// seconds to be reflected, same as Safari.
async function setDungeonBotEnabled(page, checked) {
    await setBotCheckbox(page, 'dungeon', checked);
}

// Real-UI setter for the dungeOpts dropdown, for the subset of tests that
// verify the settings UI wiring itself rather than just the underlying
// isRunning() logic (which most tests should drive via setDungeonSetting
// instead).
async function setDungeonOpt(page, value) {
    const scope = await openBotScriptSection(page, 'Dungeons');
    await page.selectOption(`${scope} select[name="dungeOpts"]`, value);
    await page.waitForTimeout(150);
    await closeSettings(page);
}

// Generic scenario-setup helper for settings that aren't themselves under
// test in a given spec. Calls the exact same Settings.setSettingByName(...)
// the UI's own onchange/oninput handlers call, so it's a legitimate
// (non-cheating) shortcut rather than a bypass of real game logic - confirmed
// safe for all of chestCollect/chestRush/botRush/maxChests/maxClears/minDT/
// maxRegionShinies/chestQualityTiers/chestLimitOpts since Setting.set()
// always succeeds for empty-`options` settings and chestLimitOpts/dungeOpts's
// option lists include every value these helpers pass.
async function setDungeonSetting(page, name, value) {
    await page.evaluate(({ name, value }) => Settings.setSettingByName(name, value), { name, value });
}

// Deterministic-scenario helper: overwrites a specific board tile to be a
// chest of a given quality tier. Needed because the dungeon board is randomly
// generated per run, so tests can't rely on a chest of a particular tier
// existing at a particular, reachable coordinate naturally.
async function placeChestAt(page, { x, y, floor = 0, tier = 'common' } = {}) {
    await page.evaluate(({ x, y, floor, tier }) => {
        const tile = DungeonRunner.map.board()[floor][y][x];
        tile.type(GameConstants.DungeonTileType.chest);
        tile.metadata = { tier, loot: { loot: 'Pokeball' } };
    }, { x, y, floor, tier });
}

// Deterministic-scenario helper paralleling placeChestAt, for engineering
// exactly where the boss/ladder tile is when a test needs to control
// distance/adjacency to the player rather than scan-and-discover it.
async function placeBossOrLadderAt(page, { x, y, floor = 0, type = 'ladder' } = {}) {
    await page.evaluate(({ x, y, floor, type }) => {
        DungeonRunner.map.board()[floor][y][x].type(GameConstants.DungeonTileType[type]);
    }, { x, y, floor, type });
}

// Test-setup convenience: stages the player directly at a specific tile
// rather than walking there for real, which would be slow/flaky given the
// dungeon's randomized layout. Marks the tile visited so
// DungeonMap.hasAccessToTile allows moving away from it afterward.
async function movePlayerTo(page, { x, y, floor = 0 } = {}) {
    await page.evaluate(({ x, y, floor }) => {
        const map = DungeonRunner.map;
        map.currentTile().hasPlayer = false;
        map.playerPosition(new Point(x, y, floor));
        map.currentTile().hasPlayer = true;
        map.currentTile().isVisible = true;
        map.currentTile().isVisited = true;
    }, { x, y, floor });
}

// Drives exactly one deterministic invocation of the bot's tick function via
// page.evaluate(() => window.dungeonBot()), for tests that want precise
// control rather than waiting on the live 100ms setInterval. Pair with
// pause/resumeDungeonBotInterval to stop the live interval from racing a
// manually-driven tick (same idiom as Safari's pause/resumeSafariBotInterval).
async function tickDungeonBotOnce(page) {
    await page.evaluate(() => window.dungeonBot());
}

async function pauseDungeonBotInterval(page) {
    await page.evaluate(() => clearInterval(dungeonBot.interval));
}

async function resumeDungeonBotInterval(page) {
    await page.evaluate(() => { dungeonBot.interval = setInterval(dungeonBot, 100); });
}

module.exports = {
    enterDungeonTown,
    enterDungeonRun,
    freshDungeonBoard,
    scrubEnemyTiles,
    setDungeonBotEnabled,
    setDungeonOpt,
    setDungeonSetting,
    placeChestAt,
    placeBossOrLadderAt,
    movePlayerTo,
    tickDungeonBotOnce,
    pauseDungeonBotInterval,
    resumeDungeonBotInterval,
};
