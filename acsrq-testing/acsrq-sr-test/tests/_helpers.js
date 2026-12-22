// SR-suite-local helpers (not part of the cross-suite acsrq-shared module,
// since these encode srBot-specific mechanics that wouldn't apply to other
// bots).
const {
    loadGame,
    enableAcsrqBotOptions,
    closeSettings,
    setBotCheckbox,
    openBotScriptSection,
} = require('../../acsrq-shared/acsrq-helpers');

// Loads the game, enables the master ACSRQ "bot options" switch, and moves
// the player into the given town. srBot's checkbox has no badge/key-item
// unlock requirement of its own beyond the fixture's existing progression
// (Route 4 Pokémon Center unlocked OR breeding access - both long since true
// on this save), so no prerequisite-granting step is needed here, same as Gym/BF.
async function enterSrTown(page, { savePath, town = 'Vermilion City' } = {}) {
    await loadGame(page, { savePath });
    await enableAcsrqBotOptions(page);
    await closeSettings(page);
    await page.evaluate((t) => MapHelper.moveToTown(t), town);
}

// Unlike Gym/Dungeon/Safari/BF, clickEngagedSR is set synchronously inside
// the botstate.sr Settings subscription (acsrq-ui.js), not via acsrqSettings()'s
// poll loop - so this only needs a short settle wait, not Gym's 3000ms.
async function setSrBotEnabled(page, checked) {
    await setBotCheckbox(page, 'sr', checked);
    await page.waitForTimeout(300);
}

// The SoftReset section's dropdowns/inputs live in the Settings modal, under
// #settings-acsrq-script. srBot's checkbox lives in the plain #acsrqContainer
// sidebar widget (not behind a modal backdrop), so no hide/reopen dance is
// needed here, same as Gym/BF.
async function setSrOpt(page, value) {
    const scope = await openBotScriptSection(page, 'SoftReset');
    await page.selectOption(`${scope} select[name="srOpts"]`, value);
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setMaxEggs(page, value) {
    const scope = await openBotScriptSection(page, 'SoftReset');
    const input = page.locator(`${scope} input[name="maxEggs"]`);
    await input.fill(String(value));
    await input.dispatchEvent('change');
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setEvoOpts(page, value) {
    const scope = await openBotScriptSection(page, 'SoftReset');
    await page.selectOption(`${scope} select[name="evoOpts"]`, value);
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setFossilOpts(page, value) {
    const scope = await openBotScriptSection(page, 'SoftReset');
    await page.selectOption(`${scope} select[name="fossilOpts"]`, value);
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setEvoItemCount(page, value) {
    const scope = await openBotScriptSection(page, 'SoftReset');
    const input = page.locator(`${scope} input[name="evoItemCount"]`);
    await input.fill(String(value));
    await input.dispatchEvent('change');
    await page.waitForTimeout(150);
    await closeSettings(page);
}

async function setTradeItemCount(page, value) {
    const scope = await openBotScriptSection(page, 'SoftReset');
    const input = page.locator(`${scope} input[name="tradeItemCount"]`);
    await input.fill(String(value));
    await input.dispatchEvent('change');
    await page.waitForTimeout(150);
    await closeSettings(page);
}

// srBot.js registers its own self-ticking setInterval(srBot, 3000) once the
// page loads. That live interval races against any test that wants to drive
// a single deterministic tick directly - pause it for the duration of such a
// scenario.
async function pauseSrBotInterval(page) {
    await page.evaluate(() => clearInterval(srBot.interval));
}

async function resumeSrBotInterval(page) {
    await page.evaluate(() => { srBot.interval = setInterval(srBot, 3000); });
}

// Drives one full dispatch tick (reads srOpts and calls the matching srBot.<mode>).
async function tickSrBotOnce(page) {
    await page.evaluate(() => window.srBot());
}

// Calls a specific mode (or hatch/log) directly, bypassing the srOpts Settings
// read - used by the per-mode spec files so each mode can be exercised in
// isolation without also having to drive the srOpts dropdown for every test.
async function tickSrBotMode(page, mode) {
    return page.evaluate((m) => window.srBot[m](), mode);
}

// srBot.hatch's non-shiny path and srBot.mys's already-caught-shiny early
// exit both call location.reload(). Stub it so tests can drive those
// branches deterministically without an actual page navigation, following
// Battle Frontier's precedent of stubbing browser/game-loop calls for
// determinism (stubBattleFrontierAutoProgress).
// Location.reload/assign/replace are spec-mandated "unforgeable" - neither
// plain assignment nor Object.defineProperty can override them from page JS
// (Chromium throws `Cannot redefine property: reload`). The only reliable
// way to prevent the actual navigation is to intercept the request Playwright-side:
// reloading re-requests the current document URL, so aborting that exact
// request keeps the page (and its JS execution context/test state) alive
// while still letting srBot's reload-triggering code run for real.
// Location.reload/assign/replace are spec-mandated "unforgeable" (can't be
// overridden from page JS), and intercepting+aborting the navigation request
// Playwright-side doesn't "silently cancel" it either - Chromium treats an
// aborted top-level navigation as a failed load and replaces the document
// with chrome-error://chromewebdata, which is worse than letting it through.
// So rather than fight the reload, this lets it happen for real and just
// observes whether a navigation occurred - tests that expect a reload should
// use their own isolated page (a real reload leaves the SPA back at the
// save-picker screen, unusable for any later test sharing that page), wrap
// the triggering tick in .catch(() => {}) (page.evaluate rejects with
// "Execution context was destroyed" once the navigation lands), and verify
// the pre-reload side effects via sessionStorage/localStorage, which persist
// across a same-tab reload.
// A 'load'-event listener proved unreliable for detecting this specific
// reload in practice (timing against the test runner's own page wrapping is
// inconsistent) - instead, wait a moment then check directly for the
// save-picker's file input reappearing, which only exists before a save has
// been loaded, i.e. it's a reliable post-condition of the SPA actually having
// reloaded back to its start screen.
async function confirmReloadOccurred(page, timeoutMs = 10000) {
    try {
        await page.waitForSelector('#import-save', { state: 'attached', timeout: timeoutMs });
        return true;
    } catch {
        return false;
    }
}

// Save.key (used to build localStorage keys like `acsrq-${Save.key}`) only
// exists once a save is loaded - capture it before a reload-triggering tick
// so post-reload assertions (run against the fresh, save-less page) can
// still address the right localStorage entries.
async function getSaveKey(page) {
    return page.evaluate(() => Save.key);
}

// Reads localLocal[5] straight out of localStorage by save key, rather than
// through the live `localLocal` global - works even after a real reload has
// torn down the page's JS state (the global won't exist again until a save
// is re-picked, but the raw persisted value is still there).
async function getPersistedLocalLocalSrSlot(page, saveKeyValue) {
    return page.evaluate((sk) => {
        const raw = localStorage.getItem(`acsrq-${sk}`);
        return raw ? JSON.parse(raw)[5] : null;
    }, saveKeyValue);
}

async function getPersistedLocalSettings(page) {
    return page.evaluate(() => {
        const raw = localStorage.getItem('acsrq-settings');
        return raw ? JSON.parse(raw) : null;
    });
}

// localLocal[5] is srBot's own phase-tracking slot: [<unused>, currentMon, srAttemptCount].
// Indices 0-4 belong to other bots - tests must only ever touch index 5, and
// restore it in afterAll so a reused save/profile isn't corrupted.
async function getLocalLocalSrSlot(page) {
    return page.evaluate(() => localLocal[5]);
}

async function setLocalLocalSrSlot(page, slot) {
    await page.evaluate((s) => { localLocal[5] = s; localStorage.setItem(saveKey, JSON.stringify(localLocal)); }, slot);
}

// Marks an already-occupied egg slot as ready to hatch without waiting out
// real steps - same "engineer the board" idiom as Dungeon's placeChestAt.
async function forceEggReady(page, { slot = 0 } = {}) {
    await page.evaluate((i) => {
        const egg = App.game.breeding.eggList[i]();
        egg.steps(egg.totalSteps);
    }, slot);
}

async function grantMysteryEgg(page, amount) {
    await page.evaluate((a) => player.itemList.Mystery_egg(a), amount);
}

async function grantEvolutionStone(page, stoneName, amount) {
    await page.evaluate(({ name, amount: a }) => player.itemList[name](a), { name: stoneName, amount });
}

async function grantFossil(page, fossilItemName, amount) {
    await page.evaluate(({ name, amount: a }) => player.itemList[name](a), { name: fossilItemName, amount });
}

// srBot.mys's first guard is `ItemList.Mystery_egg.getCaughtStatus() == CaughtStatus.CaughtShiny`.
// That status is computed from every hatchable Pokemon across every egg type
// for the player's unlocked regions - not practical to engineer by actually
// catching everything shiny, so stub the method directly instead (same
// "stub for determinism" precedent as stubLocationReload).
async function stubMysteryEggCaughtStatus(page, status) {
    await page.evaluate((s) => {
        window.__srOrigGetCaughtStatus = ItemList.Mystery_egg.getCaughtStatus;
        ItemList.Mystery_egg.getCaughtStatus = () => s;
    }, status);
}

async function restoreMysteryEggCaughtStatus(page) {
    await page.evaluate(() => {
        if (window.__srOrigGetCaughtStatus) {
            ItemList.Mystery_egg.getCaughtStatus = window.__srOrigGetCaughtStatus;
            delete window.__srOrigGetCaughtStatus;
        }
    });
}

// Egg.hatch() rolls shininess via PokemonFactory.generateShiny(this.shinyChance, true).
// Stub it so the shiny-success path in srBot.hatch/srBot.log can be tested
// deterministically instead of relying on (or looping for) real RNG.
async function stubGenerateShiny(page, value) {
    await page.evaluate((v) => {
        window.__srOrigGenerateShiny = PokemonFactory.generateShiny;
        PokemonFactory.generateShiny = () => v;
    }, value);
}

async function restoreGenerateShiny(page) {
    await page.evaluate(() => {
        if (window.__srOrigGenerateShiny) {
            PokemonFactory.generateShiny = window.__srOrigGenerateShiny;
            delete window.__srOrigGenerateShiny;
        }
    });
}

// Forces every shiny/caught check srBot makes (alreadyCaughtPokemonByName) to
// a known answer, so tests don't depend on which real Pokemon a random
// action (e.g. Mystery_egg.use(), a hatch) happened to produce.
async function stubAlreadyCaughtPokemonByName(page, value) {
    await page.evaluate((v) => {
        window.__srOrigAlreadyCaught = App.game.party.alreadyCaughtPokemonByName;
        App.game.party.alreadyCaughtPokemonByName = () => v;
    }, value);
}

async function restoreAlreadyCaughtPokemonByName(page) {
    await page.evaluate(() => {
        if (window.__srOrigAlreadyCaught) {
            App.game.party.alreadyCaughtPokemonByName = window.__srOrigAlreadyCaught;
            delete window.__srOrigAlreadyCaught;
        }
    });
}

// TARGETED version: only intercepts the shiny=true variant of
// alreadyCaughtPokemonByName (which srBot uses to filter out already-shiny-
// caught species from SR targets), while passing non-shiny checks through to
// the real implementation. This is critical for evo/fos tests because
// EvolutionHandler.isSatisfied() internally calls
// ObtainedPokemonRequirement.isCompleted() which calls
// alreadyCaughtPokemonByName(name) (shiny=false), so a global "always false"
// stub would break isSatisfied() for ALL evolutions.
async function stubShinyCaughtToAlwaysFalse(page) {
    await page.evaluate(() => {
        window.__srOrigShinyCaught = App.game.party.alreadyCaughtPokemonByName;
        App.game.party.alreadyCaughtPokemonByName = function (name, shiny = false) {
            if (shiny) {
                return false;
            }
            return window.__srOrigShinyCaught.call(this, name, shiny);
        };
    });
}

async function restoreShinyCaughtStub(page) {
    await page.evaluate(() => {
        if (window.__srOrigShinyCaught) {
            App.game.party.alreadyCaughtPokemonByName = window.__srOrigShinyCaught;
            delete window.__srOrigShinyCaught;
        }
    });
}

// Wraps (rather than replaces) Save.store so tests can assert how many
// times srBot.hatch/srBot.log called it (e.g. the extra call gated by
// srBot.wasWaiting) without losing its real persistence behavior.
async function spySaveStore(page) {
    await page.evaluate(() => {
        window.__srSaveStoreCalls = 0;
        window.__srOrigSaveStore = Save.store;
        // A regular function (not an arrow) so `this` is whatever Save.store
        // is called as (i.e. `Save`), then forwarded explicitly via apply -
        // the original implementation relies on `this` being Save.
        Save.store = function (...args) {
            window.__srSaveStoreCalls += 1;
            return window.__srOrigSaveStore.apply(this, args);
        };
    });
}

async function getSaveStoreCalls(page) {
    return page.evaluate(() => window.__srSaveStoreCalls ?? 0);
}

async function restoreSaveStore(page) {
    await page.evaluate(() => {
        if (window.__srOrigSaveStore) {
            Save.store = window.__srOrigSaveStore;
            delete window.__srOrigSaveStore;
            delete window.__srSaveStoreCalls;
        }
    });
}

// srBot.log is what actually triggers the real (unforgeable, unobservable-
// until-after-the-fact) location.reload() on a non-shiny result. Stubbing it
// out lets tests verify what happens *before* that point (e.g. the
// wasWaiting-gated Save.store() call in srBot.hatch) without having to
// survive an actual navigation to do so.
async function stubSrBotLog(page) {
    await page.evaluate(() => {
        window.__srLogCalls = [];
        window.__srOrigLog = srBot.log;
        srBot.log = (...args) => { window.__srLogCalls.push(args); };
    });
}

async function getSrBotLogCalls(page) {
    return page.evaluate(() => window.__srLogCalls ?? []);
}

async function restoreSrBotLog(page) {
    await page.evaluate(() => {
        if (window.__srOrigLog) {
            srBot.log = window.__srOrigLog;
            delete window.__srOrigLog;
            delete window.__srLogCalls;
        }
    });
}

// The shared fixture is a near-complete "shiny living dex" save (1214/1215
// party Pokemon already shiny-caught) - tests that seed a synthetic shop
// item/berry deal need a Pokemon name that ISN'T already shiny-caught for
// srBot's `!alreadyCaughtPokemonByName(name, true)` filters to treat it as
// SR-worthy. Rather than hardcode a name (fragile - the fixture's one
// remaining non-shiny entry is incidental, not guaranteed), find one live.
async function findNotYetShinyCaughtPokemonName(page) {
    return page.evaluate(() => App.game.party.caughtPokemon.find((p) => !p.shiny)?.name);
}

// Pokemon sprites in this dev build are referenced by numeric ID
// (e.g. assets/images/pokemonSprite/1.png for Bulbasaur) and many are not
// bundled locally, causing 404 console errors whenever the game triggers a
// gainPokemonById notification. These are environmental noise from the local
// dev build's incomplete sprite set, NOT bot logic errors. Tests that
// trigger real Pokemon gain (evo/fos/poke/trade happy paths, real hatches)
// should filter these from the errors assertion rather than failing on them.
function filterResourceErrors(errors) {
    return errors.filter((e) => !e.includes('404') && !e.includes('Failed to load resource'));
}

// Read-only: replicates srBot.evo's own candidate-selection logic against
// the live game state, so tests can know ahead of a tick which stone/Pokemon
// pair (if any) the fixture's huge, all-non-shiny party already makes eligible,
// rather than guessing at specific names that might not hold up as the game's
// data changes over time.
async function findEvoCandidate(page, evoOptsValue = '') {
    return page.evaluate((optsValue) => {
        const option = new RegExp(optsValue);
        const evoItems = Object.values(GameConstants.StoneType).filter((v) => option.test(v) && !Number.isInteger(v) && player.itemList[v]?.());
        const evoIds = evoItems.map((i) => GameConstants.StoneType[i]);
        const needed = evoIds.flatMap(
            (i) => PartyController.getPokemonsWithEvolution(i).flatMap(
                (p) => p.evolutions.filter(
                    (e) => e.stone == i && EvolutionHandler.isSatisfied(e) && !App.game.party.alreadyCaughtPokemonByName(e.evolvedPokemon, true),
                ),
            ),
        );
        if (!needed.length) {
            return null;
        }
        return { stoneName: GameConstants.StoneType[needed[0].stone], evolvedPokemon: needed[0].evolvedPokemon, count: needed.length };
    }, evoOptsValue);
}

// Read-only: replicates the fixed srBot.fos's own candidate-selection logic,
// so tests know ahead of a tick which owned, fossilOpts-matching fossil (if
// any) has a usable, not-yet-shiny-caught revival deal.
async function findFossilCandidate(page, fossilOptsValue = '') {
    return page.evaluate((optsValue) => {
        const option = new RegExp(optsValue);
        const fossils = UndergroundItems.list.filter((i) => i.valueType == UndergroundItemValueType.Fossil && option.test(i.name) && player.itemList[i.itemName]() > 0);
        for (let idx = 0; idx < fossils.length; idx++) {
            const deal = findFossilRevivalDeal(fossils[idx].itemName);
            const pokemonProfit = deal && GenericDeal.list[deal.traderID]?.()[deal.index]?.profits.find((p) => p.type == DealCostOrProfitType.Item);
            if (!pokemonProfit || App.game.party.alreadyCaughtPokemonByName(pokemonProfit.item.name, true)) {
                continue;
            }
            if (GenericDeal.canUse(deal.traderID, deal.index)) {
                return { fossilName: fossils[idx].name, fossilItemName: fossils[idx].itemName, traderID: deal.traderID, index: deal.index, pokemonName: pokemonProfit.item.name };
            }
        }
        return null;
    }, fossilOptsValue);
}

// srBot.poke needs an affordable, uncaught-shiny PokemonItem in a town Shop.
// Rather than depend on which real shop happens to sell a catchable Pokemon
// today, inject a synthetic one into the current town's first Shop for the
// duration of the test (same "engineer the board" idiom used elsewhere).
async function seedShopPokemon(page, { name = 'Bulbasaur', price = 1 } = {}) {
    await page.evaluate(({ name: n, price: p }) => {
        const shop = player.town.content.find((c) => c instanceof Shop);
        const item = new PokemonItem(n, p);
        shop.items.push(item);
        window.__srSeededShopItem = { shop, item };
    }, { name, price });
}

async function removeSeededShopPokemon(page) {
    await page.evaluate(() => {
        const seeded = window.__srSeededShopItem;
        if (seeded) {
            seeded.shop.items = seeded.shop.items.filter((i) => i !== seeded.item);
            delete window.__srSeededShopItem;
        }
    });
}

// srBot.trade needs BerryDeals whose profit is a Pokemon. BerryDeal.list is
// date-seeded (BerryDeal.generateDeals(date)) so today's real deals can't be
// relied on. This REPLACES (not appends to) the town's whole deal list with
// exactly the given deals, rather than mixing in with whatever real deals
// exist today - srBot.trade has its own pre-existing indexing quirk where
// BerryDeal.canUse() is checked against the *filtered* array's index but
// BerryDeal.use() is called with the real (unfiltered) index, so a mix of
// affordable/unaffordable real-and-synthetic deals could make tests flaky
// for reasons unrelated to what's being tested. Replacing the whole list and
// making every seeded deal affordable sidesteps that rather than working
// around it.
// `deals` is an array of { pokemonName } (for a Pokemon-yielding deal) or
// { itemRef } (an ItemList key, for a non-Pokemon deal), plus optional
// berryType/berryAmount. The underlying Item/PokemonItem instance is built
// browser-side since class instances can't cross the page.evaluate boundary.
async function seedBerryDeals(page, town, deals) {
    await page.evaluate(({ town: t, deals: ds }) => {
        const location = GameConstants.BerryTraderLocations[t];
        window.__srOrigBerryDeals = { location, original: BerryDeal.list[location] };
        const built = ds.map(({ pokemonName, itemRef, berryType, berryAmount = 1 }) => {
            const berry = berryType ?? BerryType.Cheri;
            App.game.farming.berryList[berry](Math.max(App.game.farming.berryList[berry](), berryAmount));
            const item = pokemonName ? new PokemonItem(pokemonName, 0) : ItemList[itemRef];
            return new BerryDeal([berry], [berryAmount], item, 1);
        });
        BerryDeal.list[location] = ko.observableArray(built);
    }, { town, deals });
}

async function restoreBerryDeals(page) {
    await page.evaluate(() => {
        const seeded = window.__srOrigBerryDeals;
        if (seeded) {
            BerryDeal.list[seeded.location] = seeded.original;
            delete window.__srOrigBerryDeals;
        }
    });
}

// Hatchery modal filter helpers (same as acsrq-breeding-test's). srBot.egg
// reads the same Settings the modal writes, so setting them directly is
// equivalent to using the modal UI.
async function setHatcheryFilter(page, name, value) {
    await page.evaluate(([n, v]) => Settings.setSettingByName(n, v), [name, value]);
}

// Restores every hatchery filter to its default value.
async function resetHatcheryFilters(page) {
    await page.evaluate(() => {
        ['breedingNameFilter', 'breedingIDFilter', 'breedingRegionFilter', 'breedingType1Filter', 'breedingType2Filter',
            'breedingShinyFilter', 'breedingPokerusFilter', 'breedingCategoryFilter', 'breedingUniqueTransformationFilter', 'breedingHideAltFilter']
            .forEach((key) => {
                const setting = Settings.getSetting(key);
                setting.set(setting.defaultValue);
            });
    });
}

// Returns the party Pokémon held in each filled hatchery slot.
async function getHatcheryPokemon(page) {
    return page.evaluate(() => App.game.breeding.eggList
        .map((e) => e().partyPokemon?.())
        .filter((p) => p)
        .map((p) => ({ name: p.name, shiny: p.shiny, region: PokemonHelper.calcNativeRegion(p.name) })));
}

module.exports = {
    enterSrTown,
    setSrBotEnabled,
    setSrOpt,
    setMaxEggs,
    setEvoOpts,
    setFossilOpts,
    setEvoItemCount,
    setTradeItemCount,
    pauseSrBotInterval,
    resumeSrBotInterval,
    tickSrBotOnce,
    tickSrBotMode,
    confirmReloadOccurred,
    getSaveKey,
    getPersistedLocalLocalSrSlot,
    getPersistedLocalSettings,
    getLocalLocalSrSlot,
    setLocalLocalSrSlot,
    forceEggReady,
    grantMysteryEgg,
    grantEvolutionStone,
    grantFossil,
    findEvoCandidate,
    findFossilCandidate,
    findNotYetShinyCaughtPokemonName,
    stubMysteryEggCaughtStatus,
    restoreMysteryEggCaughtStatus,
    stubSrBotLog,
    getSrBotLogCalls,
    restoreSrBotLog,
    stubAlreadyCaughtPokemonByName,
    restoreAlreadyCaughtPokemonByName,
    stubShinyCaughtToAlwaysFalse,
    restoreShinyCaughtStub,
    filterResourceErrors,
    setHatcheryFilter,
    resetHatcheryFilters,
    getHatcheryPokemon,
    stubGenerateShiny,
    restoreGenerateShiny,
    seedShopPokemon,
    removeSeededShopPokemon,
    seedBerryDeals,
    restoreBerryDeals,
    spySaveStore,
    getSaveStoreCalls,
    restoreSaveStore,
};
