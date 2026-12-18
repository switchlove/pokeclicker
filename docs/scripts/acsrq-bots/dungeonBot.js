window.addEventListener('load', () => {
    setTimeout(() => dungeonBot.interval = setInterval(dungeonBot, 100), 100);

    // Reset boss position
    const initializeDungeon = DungeonRunner.initializeDungeon;
    DungeonRunner.initializeDungeon = function (dungeon) {
        const result = initializeDungeon.call(this, dungeon);
        dungeonBot.boss = undefined;
        return result;
    };
});

function dungeonBot() {
    if (!clickEngagedD) {
        return;
    }

    //Stop once the stop condition is met - but never mid-run: a run in progress is always finished first
    if (player.town instanceof DungeonTown
        && App.game.gameState != GameConstants.GameState.dungeon
        && dungeonBot.stopConditionMet()) {
        clickEngagedD = false;
        Settings.setSettingByName('botstate.dungeon', false);
        notifyBotComplete('Dungeon');
        return;
    }

    if (!dungeonBot.isRunning()) {
        return;
    }

    //Start dungeon if needed. Called directly rather than by clicking a button: towns that also
    //host a temporary battle have more than one green button, and clicking them all starts the fight too
    if (App.game.gameState == GameConstants.GameState.town) {
        dungeonBot.boss = undefined;
        if (DungeonRunner.canStartDungeon(player.town.dungeon)) {
            DungeonRunner.initializeDungeon(player.town.dungeon);
        }
        return;
    }

    //Only drive the map while actually in the dungeon (not in a temporary battle, gym, etc.)
    if (App.game.gameState != GameConstants.GameState.dungeon || !DungeonRunner.map) {
        return;
    }

    //Skip if in combat, catching or if the dungeon is not started yet
    if (DungeonRunner.dungeonFinished() || DungeonRunner.fighting() || DungeonBattle.catching()) {
        return;
    }

    const playerPos = DungeonRunner.map.playerPosition();
    const floor = playerPos.floor;

    //Remember the boss/ladder as soon as it can be seen (flash of any level, chest reveals, etc.)
    dungeonBot.findVisibleBoss(floor);

    //Tiles interaction
    switch (DungeonRunner.currentTileType()()) {
        case GameConstants.DungeonTileType.chest:
            if (Settings.getSetting('chestCollect').value
                && DungeonRunner.chestsOpened() < dungeonBot.chestLimit()
                && Settings.getSetting('chestQualityTiers').value.includes(DungeonRunner.map.currentTile().metadata.tier)) {
                return DungeonRunner.handleInteraction();
            }
            break;
        case GameConstants.DungeonTileType.boss:
        case GameConstants.DungeonTileType.ladder:
            dungeonBot.boss = playerPos;
            if (Settings.getSetting('botRush').value) {
                return DungeonRunner.handleInteraction();
            }
            break;
    }

    //Chest rush - prioritize moving to known, eligible chests
    const chestRushActive = Settings.getSetting('chestRush').value
        && Settings.getSetting('chestCollect').value
        && DungeonRunner.chestsOpened() < dungeonBot.chestLimit();
    if (chestRushActive) {
        const target = dungeonBot.findAccessibleChest(floor) ?? dungeonBot.findVisibleChest(floor);
        if (target && dungeonBot.stepToward(target)) {
            return;
        }
    }

    //Go to boss tile once everything is finished (or boss rush is enabled, or chest rush has nothing left to do)
    const chestRushDone = Settings.getSetting('chestRush').value
        && (!chestRushActive || dungeonBot.noChestsLeftToFind(floor));
    if (dungeonBot.boss?.floor == floor && (Settings.getSetting('botRush').value || chestRushDone || DungeonRunner.map.isFloorComplete())) {
        if (DungeonRunner.map.hasAccessToTile(dungeonBot.boss)) {
            dungeonBot.move(dungeonBot.boss);
            return DungeonRunner.handleInteraction();
        }
        if (dungeonBot.stepToward(dungeonBot.boss)) {
            return;
        }
    }

    //Movement algorythme - move to any accessible, unvisited tile
    if (!DungeonRunner.map.isFloorComplete()) {
        const target = dungeonBot.findAccessibleTile(floor);
        if (target) {
            return dungeonBot.move(target);
        }
    }
}

DungeonMap.prototype.isFloorComplete = function () {
    return this.board()[this.playerPosition().floor].every(row => row.every(tile => tile.isVisited));
};

//Move like a player would: flag the move so the dungeon timer ticks (DungeonRunner.tick only counts down after playerMoved)
dungeonBot.move = function (point) {
    if (DungeonRunner.map.moveToTile(point)) {
        DungeonRunner.map.playerMoved(true);
        return true;
    }
    return false;
};

//Take one step along the cheapest path to the target: walking over visited tiles is free, so this
//moves to the first unvisited tile on that path (always accessible, since the tile before it is visited)
dungeonBot.stepToward = function (target) {
    if (DungeonRunner.map.hasAccessToTile(target)) {
        return dungeonBot.move(target);
    }
    const path = dungeonBot.findPath(target);
    const next = path.find(p => !DungeonRunner.map.board()[p.floor][p.y][p.x].isVisited);
    return next ? dungeonBot.move(next) : false;
};

//Cheapest path (excluding the start) from the player to the target on the player's floor.
//Visited tiles cost nothing; unvisited ones cost a step, and visible enemies cost more to avoid needless fights.
dungeonBot.findPath = function (target) {
    const start = DungeonRunner.map.playerPosition();
    const board = DungeonRunner.map.board()[start.floor];
    const size = board.length;
    const key = (x, y) => y * size + x;
    const dist = new Array(size * size).fill(Infinity);
    const from = new Array(size * size).fill(-1);
    const done = new Array(size * size).fill(false);
    dist[key(start.x, start.y)] = 0;

    for (;;) {
        let current = -1;
        for (let i = 0; i < dist.length; i++) {
            if (!done[i] && dist[i] < Infinity && (current < 0 || dist[i] < dist[current])) {
                current = i;
            }
        }
        if (current < 0 || current == key(target.x, target.y)) {
            break;
        }
        done[current] = true;
        const cx = current % size;
        const cy = Math.floor(current / size);
        for (const [nx, ny] of [[cx, cy - 1], [cx - 1, cy], [cx + 1, cy], [cx, cy + 1]]) {
            if (nx < 0 || ny < 0 || nx >= size || ny >= size) {
                continue;
            }
            const tile = board[ny][nx];
            const cost = tile.isVisited ? 0
                : tile.isVisible && tile.type() == GameConstants.DungeonTileType.enemy ? 5
                    : 1;
            const n = key(nx, ny);
            if (dist[current] + cost < dist[n]) {
                dist[n] = dist[current] + cost;
                from[n] = current;
            }
        }
    }

    const path = [];
    for (let k = key(target.x, target.y); k >= 0 && k != key(start.x, start.y); k = from[k]) {
        path.unshift({ x: k % size, y: Math.floor(k / size), floor: start.floor });
    }
    return path[0] && dungeonBot.isNextTo(path[0], start) ? path : [];
};

dungeonBot.isNextTo = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) == 1;

//Number of chests the bot should open, based on the chest limit type (count or percent of floor total)
dungeonBot.chestLimit = function () {
    if (Settings.getSetting('chestLimitOpts').value === 'chestLimitPercent') {
        return Math.ceil(DungeonRunner.map.totalChests() * Settings.getSetting('maxChestsPercent').value / 100);
    }
    return Settings.getSetting('maxChests').value;
};

dungeonBot.isEligibleChest = function (tile) {
    return tile.type() == GameConstants.DungeonTileType.chest
        && Settings.getSetting('chestQualityTiers').value.includes(tile.metadata.tier);
};

//Find the first unopened, quality-eligible, accessible chest on the given floor
dungeonBot.findAccessibleChest = function (floor) {
    const board = DungeonRunner.map.board()[floor];
    for (let y = 0; y < board.length; y++) {
        for (let x = 0; x < board[y].length; x++) {
            if (dungeonBot.isEligibleChest(board[y][x]) && DungeonRunner.map.hasAccessToTile({ x, y, floor })) {
                return { x, y, floor };
            }
        }
    }
    return undefined;
};

//Find the closest visible, quality-eligible chest on the given floor that can't be reached in one move yet
dungeonBot.findVisibleChest = function (floor) {
    const pos = DungeonRunner.map.playerPosition();
    const board = DungeonRunner.map.board()[floor];
    let best;
    let bestDistance = Infinity;
    for (let y = 0; y < board.length; y++) {
        for (let x = 0; x < board[y].length; x++) {
            const distance = Math.abs(x - pos.x) + Math.abs(y - pos.y);
            if (board[y][x].isVisible && dungeonBot.isEligibleChest(board[y][x]) && distance < bestDistance) {
                best = { x, y, floor };
                bestDistance = distance;
            }
        }
    }
    return best;
};

//True once every chest on the floor has been revealed (by flash, chest reveal or exploring) and none of them is still eligible,
//so exploring further can't turn up another chest worth opening
dungeonBot.noChestsLeftToFind = function (floor) {
    const chests = DungeonRunner.map.board()[floor].flat().filter(tile => tile.type() == GameConstants.DungeonTileType.chest);
    return chests.every(tile => tile.isVisible) && !chests.some(dungeonBot.isEligibleChest);
};

//Bookmark the boss/ladder tile if it is visible on the given floor (each floor has only one, so an existing bookmark is kept)
dungeonBot.findVisibleBoss = function (floor) {
    if (dungeonBot.boss?.floor == floor) {
        return dungeonBot.boss;
    }
    const board = DungeonRunner.map.board()[floor];
    for (let y = 0; y < board.length; y++) {
        for (let x = 0; x < board[y].length; x++) {
            const tile = board[y][x];
            if (tile.isVisible
                && (tile.type() == GameConstants.DungeonTileType.boss || tile.type() == GameConstants.DungeonTileType.ladder)) {
                dungeonBot.boss = { x, y, floor };
                return dungeonBot.boss;
            }
        }
    }
    return undefined;
};

//Find the first unvisited, accessible tile on the given floor
dungeonBot.findAccessibleTile = function (floor) {
    const board = DungeonRunner.map.board()[floor];
    for (let y = 0; y < board.length; y++) {
        for (let x = 0; x < board[y].length; x++) {
            const tile = board[y][x];
            if (!tile.isVisited && DungeonRunner.map.hasAccessToTile({ x, y, floor })) {
                return { x, y, floor };
            }
        }
    }
    return undefined;
};

//Whether the configured dungeOpts stop-condition has actually been met (as opposed to
//isRunning's transient "not in a dungeon town" / "not yet in this dungeon" false cases)
dungeonBot.stopConditionMet = () => {
    switch (Settings.getSetting('dungeOpts').observableValue()) {
        case 'dungOptSC':
            return DungeonRunner.dungeonCompleted(player.town.dungeon, true);
        case 'dungOptC':
            return App.game.statistics.dungeonsCleared[GameConstants.getDungeonIndex(player.town.name)]() >= Settings.getSetting('maxClears').observableValue();
        case 'dungOptDT':
            return App.game.wallet.currencies[GameConstants.Currency.dungeonToken]() < Settings.getSetting('minDT').observableValue();
        case 'dungOptPR':
            return RouteHelper.minPokerus(player.town.dungeon.allAvailablePokemon()) >= GameConstants.Pokerus.Resistant;
        case 'dungOptRSC':
            return App.game.party.caughtPokemon.filter(p => p.shiny && pokemonMap[p.name]?.nativeRegion === player.region).length >= Settings.getSetting('maxRegionShinies').observableValue();
        default:
            return false;
    }
};

//Check for dungeon options
dungeonBot.isRunning = ko.pureComputed(() => {
    if (!(player.town instanceof DungeonTown)) {
        return false;
    }
    if (App.game.gameState == GameConstants.GameState.dungeon) {
        return true;
    }

    switch (Settings.getSetting('dungeOpts').observableValue()) {
        case 'dungOptSC':
            return !DungeonRunner.dungeonCompleted(player.town.dungeon, true);
        case 'dungOptC':
            return App.game.statistics.dungeonsCleared[GameConstants.getDungeonIndex(player.town.dungeon.name)]() < Settings.getSetting('maxClears').observableValue();
        case 'dungOptDT':
            return App.game.wallet.currencies[GameConstants.Currency.dungeonToken]() >= Settings.getSetting('minDT').observableValue();
        case 'dungOptPR':
            return RouteHelper.minPokerus(player.town.dungeon.allAvailablePokemon()) < GameConstants.Pokerus.Resistant;
        case 'dungOptRSC':
            return App.game.party.caughtPokemon.filter(p => p.shiny && pokemonMap[p.name]?.nativeRegion === player.region).length < Settings.getSetting('maxRegionShinies').observableValue();
        default:
            return true;
    }
});

const showAllTiles = DungeonMap.prototype.showAllTiles;
DungeonMap.prototype.showAllTiles = function () {
    showAllTiles.call(this);
    const floor = this.playerPosition().floor;

    for (let y = 0; y < this.board()[floor].length; y++) {
        for (let x = 0; x < this.board()[floor][y].length; x++) {
            if (this.board()[floor][y][x].type() == GameConstants.DungeonTileType.boss
                || this.board()[floor][y][x].type() == GameConstants.DungeonTileType.ladder) {
                dungeonBot.boss = { x, y, floor };
            }
        }
    }
};
