window.addEventListener('load', () => {
    setTimeout(() => safariBot.interval = setInterval(safariBot, 250), 250);
});


// Cap on consecutive Rock throws used to farm XP from an encounter the bot
// has decided not to catch, before giving up and running.
safariBot.maxRockThrows = 3;

function safariBot() {
    if (!clickEngagedS) {
        return;
    }

    if (Safari.inProgress() && safariBot.stopConditionMet()) {
        clickEngagedS = false;
        Settings.setSettingByName('botstate.safari', false);
        notifyBotComplete('Safari');
        return;
    }

    if (!Safari.inProgress()) {
        // check if in safari town
        if (App.game.gameState == GameConstants.GameState.town) {
            let safariIdx = player.town.content.findIndex(o => o instanceof SafariTownContent);
            if (safariIdx >= 0) {
                player.town.content[safariIdx].onclick()
            }
            return;
        }
        // try starting safari
        if (safariBot.canEnter() && Safari.canPay() && Safari.sizeX() && Safari.sizeY()) {
            $('#paySafariButton').click();
            return;
        }
        return;
    } else if (!safariBot.isRunning()) {
        return;
    }


    // Movement algorithm
    if (!Safari.inBattle()) {
        const { x, y } = Safari.playerXY;
        // Head for a shiny, then an item, then grass; fall back to water
        // when no grass can be reached from here (e.g. Alola's water map).
        const grid = [
            safariBot.pokemonGrid(),
            safariBot.itemGrid(),
            safariBot.grassGrid,
            safariBot.waterGrid,
        ].find(g => g?.[y]?.[x] < Infinity);

        const options = safariBot.dirOrder().map(dir => {
            let { x, y } = Safari.directionToXY(dir);
            x += Safari.playerXY.x;
            y += Safari.playerXY.y;

            if (!Safari.canMove(x, y)) {
                return null;
            }
            if (!grid) {
                return { dir, d: 0 };
            }
            if (grid[y][x] == Infinity) {
                return null;
            }
            return { dir, d: grid[Safari.playerXY.y][Safari.playerXY.x] - grid[y][x] };
        }).filter((n) => n);

        if (!options.length) {
            return;
        }

        // Nothing reachable to aim for: wander rather than stand still, since
        // steps are what spawn new items and Pokémon to head for.
        if (!grid) {
            Safari.step(options[Rand.floor(options.length)].dir);
            return;
        }

        options.sort((a, b) => b.d - a.d);
        Safari.step(options[0].dir);
    }
    // Battle algorithm
    else {

        // feed that pokemon
        if (!SafariBattle.enemy.eating) {
            if (App.game.farming.berryList[BerryType.Nanab]() > 25) {
                SafariBattle.selectedBait(BaitList['Nanab']);
                SafariBattle.throwBait();
                return;
            }
            else if (App.game.farming.berryList[BerryType.Razz]() > 25) {
                SafariBattle.selectedBait(BaitList['Razz']);
                SafariBattle.throwBait();
                return;
            }
        }

        // is shiny needed
        let shouldCapture = SafariBattle.enemy.shiny && !App.game.party.alreadyCaughtPokemon(SafariBattle.enemy.id, true);

        // does bot setting allow this capture
        if (!shouldCapture) {
            const id = SafariBattle.enemy.id;
            switch (Settings.getSetting('safariCatch').value) {
                case 'safariCatchE':
                    shouldCapture = true;
                    break;
                case 'safariCatchAC':
                    shouldCapture = App.game.party.alreadyCaughtPokemon(id);
                    break;
                case 'safariCatchEV':
                    // Only catches that award EVs: the species must already be
                    // in the party with contagious Pokérus or better.
                    shouldCapture = (App.game.party.getPokemon(id)?.pokerus ?? 0) >= GameConstants.Pokerus.Contagious;
                    break;
            }
            // Skip low-odds throws. catchFactor already includes bait and
            // anger, so a rock throw can lift a Pokémon over the bar.
            shouldCapture &&= SafariBattle.enemy.catchFactor >= Number(Settings.getSetting('safariMinCatch').value);
        }

        if (shouldCapture) {
            SafariBattle.throwBall();
        } else if (Safari.safariLevel() < Safari.maxSafariLevel && SafariBattle.escapeAttempts < safariBot.maxRockThrows) {
            // Not catching this one - squeeze some free Safari XP out of the
            // encounter by throwing Rocks (worth as much XP as a Ball throw)
            // before letting it go, while there's still level left to gain.
            SafariBattle.escapeAttempts++;
            SafariBattle.throwRock();
        } else {
            SafariBattle.run();
            setTimeout(() => {
                SafariBattle.busy(false);
            }, 1600); // anti soft lock
        }
    }
}

//Whether the configured safariOpts stop-condition has actually been met (as opposed to
//isRunning's transient "balls empty"/"battle busy"/"modal closed" false cases)
safariBot.stopConditionMet = () => {
    switch (Settings.getSetting('safariOpts').observableValue()) {
        case 'safariOptSC':
            return Safari.completed(true);
        case 'safariOptLvl':
            return Safari.safariLevel() >= Settings.getSetting('maxSafariLvl').value;
        default:
            return false;
    }
};

//Whether the bot should pay for a new run: the entrance modal is open and the
//stop condition isn't met. Unlike isRunning this ignores Safari.balls(), which
//stays at 0 after a run ends on "out of balls" until the next run loads.
safariBot.canEnter = () => {
    return App.game.gameState == GameConstants.GameState.safari &&
        $('#safariModal').hasClass('show') &&
        !safariBot.stopConditionMet();
};

//Check for safariBot options. A plain function rather than a ko.pureComputed:
//it reads the modal's DOM classes, which knockout can't track, so a computed
//could return a stale value.
safariBot.isRunning = () => {
    // prevent balls to become negative and lock safari
    if (Safari.balls() < 1) {
        return false;
    }

    // wait while battle is busy since action can't be performed
    if (SafariBattle.busy()) {
        return false;
    }

    // if safari close while in battle wait for the battle to finish
    if (Safari.inBattle()) {
        return true;
    }

    // check if modal open
    if (App.game.gameState != GameConstants.GameState.safari || !$('#safariModal')[0].classList.contains('show')) {
        return false;
    }

    switch (Settings.getSetting('safariOpts').observableValue()) {
        case 'safariOptSC':
            return !Safari.completed(true);
        case 'safariOptLvl':
            return Safari.safariLevel() < Settings.getSetting('maxSafariLvl').value;
        default:
            return true;
    }
};

safariBot.dirOrder = () => {
    const lastDir = Safari.lastDirection;
    switch (lastDir) {
        case 'left': priority = 'right'; break;
        case 'up': priority = 'down'; break;
        case 'right': priority = 'left'; break;
        case 'down': priority = 'up'; break;
    }
    return [...new Set([priority, lastDir, 'up', 'down', 'left', 'right'])];
}

// Brackets are used to not expose walkGrid as function accessible from everywhere
{
    const walkGrid = function (grid, origin) {
        let points = [origin];

        while (points.length) {
            const p = points.shift();
            const baseCost = grid[p.y][p.x];
            const next = [
                { x: p.x - 1, y: p.y },
                { x: p.x + 1, y: p.y },
                { x: p.x, y: p.y - 1 },
                { x: p.x, y: p.y + 1 }
            ]

            for (const { x, y } of next) {
                if (y < 0 || y >= grid.length || x < 0 || x >= grid[y].length)
                    continue;

                let cost = safariBot.grid[y][x]
                if (baseCost + cost < grid[y][x]) {
                    grid[y][x] = baseCost + cost;
                    points.push({ x, y })
                }
            }
        }
    }

    safariBot.pokemonPos = ko.pureComputed(() => {
        return Safari.pokemonGrid().filter(p => p.shiny).map(({ x, y }) => ({ x, y }))
    })

    safariBot.pokemonGrid = ko.pureComputed(() => {
        let grid = Safari.grid.map(_ => _.map(_ => Infinity));
        for (const pkm of safariBot.pokemonPos()) {
            grid[pkm.y][pkm.x] = 0;
            walkGrid(grid, pkm);
        }
        return grid;
    })

    safariBot.itemGrid = ko.pureComputed(() => {
        let grid = Safari.grid.map(_ => _.map(_ => Infinity));
        for (const item of Safari.itemGrid()) {
            grid[item.y][item.x] = 0;
            walkGrid(grid, item);
        }
        return grid;
    })

    // Distance grid to the nearest tile matching isTarget
    const targetGrid = function (isTarget) {
        const grid = Safari.grid.map(row => row.map(c => isTarget(c) ? 0 : Infinity));
        grid.forEach((row, y) => row.forEach((d, x) => {
            if (d === 0) {
                walkGrid(grid, { x, y });
            }
        }));
        return grid;
    }

    safariBot.load = function () {
        const isGrass = c => c === GameConstants.SafariTile.grass;
        const isWater = c => GameConstants.SAFARI_WATER_BLOCKS.includes(c);

        // Movement cost grid. Walkable tiles are exactly the ones the game
        // lets the player step on, including water and tree tops (the bot
        // used to treat those as walls and could get boxed in by them).
        // Encounter tiles cost more so paths avoid needless battles.
        safariBot.grid = Safari.grid.map(row => row.map(c => {
            if (!GameConstants.SAFARI_LEGAL_WALK_BLOCKS.includes(c)) {
                return Infinity;
            }
            return isGrass(c) || isWater(c) ? 2 : 1;
        }));

        safariBot.grassGrid = targetGrid(isGrass);
        safariBot.waterGrid = targetGrid(isWater);
    }
}

// Brackets are used to not expose constants as global variable
{
    const safariLoad = Safari.load;
    Safari.load = function () {
        safariLoad.call(this);
        safariBot.load();
    }
}
