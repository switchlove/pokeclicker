window.addEventListener('load', () => {
    // execute once save is fully loaded
    const gameStart = Game.prototype.start;
    Game.prototype.start = function() {
        // Save.load() (called from `new Game()`, before start()) already ran Settings.fromJSON
        // against the saved settings, but our custom settings below didn't exist yet, so any
        // saved values for them were silently dropped. Track what's registered so far, then
        // re-apply the saved values for whatever we add below.
        const preAcsrqSettingNames = new Set(Settings.list.map((setting) => setting.name));

        // First, define all custom settings. This must be done before they are used.
        //#region ACSRQ Settings
        Settings.add(new BooleanSetting('hideNoti', 'Hide all notifications', false));
        Settings.add(new Setting('botCompleteNotifyDuration', 'Bot completion notification duration (seconds)', [], 5));
        Settings.add(new BooleanSetting('disableSave', 'Prevent AutoSave', false));
        Settings.add(new BooleanSetting('disEvent', 'Disable special events', false));
        Settings.add(new BooleanSetting('noWander', 'Hide normal Wander log entries', false));
        Settings.add(new BooleanSetting('showShiny', 'Show needed shinies', false));
        Settings.add(new BooleanSetting('showLoot', 'Show possible dungeon loot', false));
        Settings.add(new BooleanSetting('trackPhases', 'Track shiny phases and display below', false));
        Settings.add(new Setting('phaseCount', 'phaseCount', [], 100));
        //#endregion
        //#region Scriped Settings
        Settings.add(new BooleanSetting('botOptions', 'Enable bot options', false));
        Settings.add(new BooleanSetting('botRush', 'Boss rush in dungeons', false));
        Settings.add(new BooleanSetting('chestCollect', 'Open chests in dungeons', false));
        Settings.add(new BooleanSetting('chestRush', 'Chest rush (prioritize chests)', false));
        Settings.add(new Setting('chestLimitOpts', 'Chest limit type', [
            new SettingOption('Count', 'chestLimitCount'),
            new SettingOption('Percent', 'chestLimitPercent'),
        ], 'chestLimitCount'));
        Settings.add(new RangeSetting('maxChestsPercent', 'Percent of chests to open', 0, 100, 5, 100));
        Settings.add(new Setting('chestQualityTiers', 'Chest qualities to open', [], ['common', 'rare', 'epic', 'legendary', 'mythic']));
        Settings.add(new Setting('dungeOpts', 'Dungeon bot stop options', [
            new SettingOption('None', 'dungOptN'),
            new SettingOption('Clears', 'dungOptC'),
            new SettingOption('Shiny Check', 'dungOptSC'),
            new SettingOption('Dungeon Tokens Left', 'dungOptDT'),
            new SettingOption('Pokérus Resistance', 'dungOptPR'),
            new SettingOption('Region Shiny Count', 'dungOptRSC'),
        ], 'dungOptN'));
        Settings.add(new Setting('gymOpts', 'Gym bot stop options', [
            new SettingOption('Clears', 'gymOptC'),
            new SettingOption('None', 'gymOptN'),
        ], 'gymOptN'));
        Settings.add(new Setting('gymE4Opts', 'E4 Boss to fight', [
            new SettingOption('First', '1'),
            new SettingOption('Second', '2'),
            new SettingOption('Third', '3'),
            new SettingOption('Fourth', '4'),
            new SettingOption('Fifth', '5'),
        ], '1'));
        Settings.add(new Setting('bfOpts', 'Battle Frontier stop options', [
            new SettingOption('None', 'bfOptN'),
            new SettingOption('Time', 'bfOptT'),
            new SettingOption('Level', 'bfOptL'),
        ], 'bfOptN'));
        Settings.add(new Setting('maxChests', 'Number of chests to open', [], 1));
        Settings.add(new Setting('maxClears', 'Maximum Clears', [], 1000));
        Settings.add(new Setting('maxClearsGym', 'Maximum Clears', [], 1000));
        Settings.add(new Setting('minDT', 'Minimum DT to retain', [], 10000));
        Settings.add(new Setting('maxRegionShinies', 'Region shinies to stop at', [], 10));
        Settings.add(new Setting('maxLvl', 'Battle Frontier stop Options', [], 100));
        Settings.add(new Setting('maxTime', 'Time remaining to quit Battle Frontier at', [], 10));
        Settings.add(new Setting('srOpts', 'Soft Reset Type', [
            new SettingOption('None', 'none'),
            new SettingOption('Mystery Eggs', 'mys'),
            new SettingOption('Evo Items', 'evo'),
            new SettingOption('Fossils', 'fos'),
            new SettingOption('Shop Mon', 'poke'),
            new SettingOption('Trades', 'trade'),
            new SettingOption('Regular Eggs', 'egg'),
        ], 'none'));
        Settings.add(new RangeSetting('maxEggs', 'Max Eggs', 1, 4, 1, 1));
        Settings.add(new Setting('evoOpts', 'Soft Reset Evo Item', [
            new SettingOption('All', ''),
            ...Object.values(ItemList).filter(i => i instanceof EvolutionStone).map(e => new SettingOption(e.displayName, e.name)),
        ], ''));
        Settings.add(new Setting('breedingOpts', 'Breeding options',[
            new SettingOption('None', 'none'),
            new SettingOption('Upto Attack', 'attack'),
            new SettingOption('Mystery Eggs', 'mystery'),
            new SettingOption('Typed Eggs', 'typed'),
            new SettingOption('Fossils', 'fossil'),
        ], 'none'));
        Settings.add(new Setting('minBreedAttack', 'Breed each Pokemon up to this attack power', [], 1000));
        Settings.add(new Setting('typedEggOpts', 'Typed egg to use', [
            new SettingOption('Fire', 'fire'),
            new SettingOption('Water', 'water'),
            new SettingOption('Grass', 'grass'),
            new SettingOption('Electric', 'electric'),
            new SettingOption('Fighting', 'fighting'),
            new SettingOption('Dragon', 'dragon'),
        ], 'fire'));
        Settings.add(new Setting('fossilOpts', 'Fossil to use',[
            new SettingOption('All', ''),
            ...UndergroundItems.list.filter(i => i.valueType == UndergroundItemValueType.Fossil).map(f => new SettingOption(f.displayName, f.name)),
        ], ''));
        Settings.add(new Setting('evoItemCount', 'Evo items to use', [], 1));
        Settings.add(new Setting('tradeItemCount', 'Number of trades to do', [], 1));
        Settings.add(new Setting('ballBuyOpts', 'Auto-purchase pokeballs?', [
            new SettingOption('None', GameConstants.Pokeball.None),
            new SettingOption('Pokeball', GameConstants.Pokeball.Pokeball),
            new SettingOption('Greatball', GameConstants.Pokeball.Greatball),
            new SettingOption('Ultraball', GameConstants.Pokeball.Ultraball),
        ], GameConstants.Pokeball.None));
        Settings.add(new Setting('minBallAmount', 'Minimum amount of Pokéballs to keep', [], 0));
        Settings.add(new Setting('ballPurAmount', 'Amount of Pokéballs to purchase', [], 1000));
        Settings.add(new Setting('safariOpts', 'Safari bot stop options', [
            new SettingOption('None', 'safariOptN'),
            new SettingOption('Shiny Check', 'safariOptSC'),
            new SettingOption('Level Check', 'safariOptLvl'),
        ], 'safariOptSC'));
        Settings.add(new Setting('maxSafariLvl', 'Safari Level to stop at', [], 40));
        Settings.add(new Setting('safariCatch', 'Safari bot catch options', [
            new SettingOption('None', 'safariCatchN'),
            new SettingOption('Already Caught', 'safariCatchAC'),
            new SettingOption('Everything', 'safariCatchE'),
        ], 'safariCatchN'));
        //#endregion
        //#region Bot state Settings
        Settings.add(new BooleanSetting('botstate.breeding', 'Breeding Bot', false));
        Settings.add(new BooleanSetting('botstate.dungeon', 'Dungeon Bot', false));
        Settings.add(new BooleanSetting('botstate.gym', 'Gym Bot', false));
        Settings.add(new BooleanSetting('botstate.safari', 'Safari Bot', false));
        Settings.add(new BooleanSetting('botstate.bf', 'BF Bot', false));
        Settings.add(new BooleanSetting('botstate.sr', 'SR Bot', false));
        Settings.add(new BooleanSetting('botstate.boostedRoute', 'Wander Bot', false));
        Settings.add(new Setting('botstate.plant', 'Farm Bot', [new SettingOption('N/A', 'N/A')], 'N/A'));
        Settings.add(new Setting('botstate.mutate', 'Mutate Bot', [new SettingOption('N/A', 'N/A')], 'N/A'));
        Settings.add(new BooleanSetting('botstate.mutateMulch', 'Mutate Bot: Use Mulch', true));
        //#endregion

        //#region Prevent AutoSave
        // The game's own save() already skips when its 'disableAutoSave' setting is on;
        // also skip when ACSRQ's 'disableSave' is on (the SR bot turns it on so its
        // page reloads don't save). Covers the tick autosave and the onbeforeunload save.
        // Manual saves call Save.store() directly and still go through.
        const originalGameSave = Game.prototype.save;
        Game.prototype.save = function () {
            if (Settings.getSetting('disableSave')?.value) {
                return;
            }
            return originalGameSave.call(this);
        };
        //#endregion

        // Now that settings are defined, we can define the functions that use them.
        // These functions are now local to the Game.prototype.start override.
        
        //#region Info / Bot menu
        // Exposed on window because the generated data-bind strings below
        // reference `acsrqInfo.*` and are evaluated by Knockout in global scope.
        window.acsrqInfo = function () {
            document.getElementById('pokeballSelector').insertAdjacentHTML('afterend', `
                <div id="acsrqContainer" class="card sortable border-secondary mb-3">
                    <!-- ko if: Settings.getSetting('botOptions').observableValue -->
                    <div class="card-header p-0" data-toggle="collapse" href="#acsrqScriptingBody" style="position: relative">
                        <span>ACSRQ - Scripts</span>
                        <button class="btn btn-sm btn-primary" style="position: absolute; right: 0px; top: 0px; width: auto; height: 40px;"
                            data-bind="click: (_,e) => {
                            $('#settingsModal').modal('show');
                            $('a[href=\\'#settings-acsrq-script\\']').tab('show');
                            e.stopPropagation();
                        }">⏣</button>
                    </div>
                    <div id="acsrqScriptingBody" class="card-body p-0 collapse show" style="">
                        <table class="table table-bordered m-0">
                            <tbody></tbody>
                        </table>
                    </div>
                    <!-- /ko -->

                    <div class="card-header p-0" data-toggle="collapse" href="#acsrqInfoBody" style="position: relative">
                        <span>ACSRQ - Info</span>
                        <button class="btn btn-sm btn-primary" style="position: absolute; right: 0px; top: 0px; width: auto; height: 40px;"
                            data-bind="click: (_,e) => {
                            $('#settingsModal').modal('show');
                            $('a[href=\\'#settings-acsrq\\']').tab('show');
                            e.stopPropagation();
                        }">⏣</button>
                    </div>
                    <div id="acsrqInfoBody" class="card-body p-0 collapse show" style="">
                        <table class="table table-bordered m-0">
                            <tbody></tbody>
                        </table>
                    </div>
                </div>
            `);

            const infoBody = [
                `<tr>${acsrqInfo.Row('<a class="btn btn-link p-0 border-0" href="#phaseModal" data-toggle="modal">Phase</a>', '<input type="text" size=7 id="phaseCount" style="text-align: center;height: 100%">')}</tr>`,
                `<tr id="lastEncounterPoke">${acsrqInfo.Row('Last Shiny')}</tr>`,
                `<tr id="areaClears">${acsrqInfo.Row('Clears')}</tr>`,
                `<tr id="lastEncounter">${acsrqInfo.Row('Since Last Shiny')}</tr>`,
                `<tr>${acsrqInfo.Row('Boosted Route', '<knockout data-bind="text: acsrqInfo.boostedRoute"></knockout>')}</tr>`,
                `<tr>${acsrqInfo.Row('Region Shinies', '<knockout data-bind="text: acsrqInfo.regionShiny"></knockout>')}</tr>`,
                `<tr>${acsrqInfo.Row('Region Uniques', '<knockout data-bind="text: acsrqInfo.uniqueRegion"></knockout>')}</tr>`,
                `<tr>${acsrqInfo.Row('Event Uniques', '<knockout data-bind="text: acsrqInfo.uniqueEvent"></knockout>')}</tr>`,
            ];
            $('#acsrqInfoBody tbody')[0].insertAdjacentHTML('beforeend', infoBody.join(''));

            //#region Farm Bot
            let berries = Object.values(BerryType).filter(t => !Number.isInteger(t)).map(b => new SettingOption(b, b));
            berries.pop(); // remove None entry
            berries.pop(); // remove Enigma entry

            Settings.getSetting('botstate.mutate').options.push(...berries.slice(8));
            Settings.getSetting('botstate.plant').options.push(
                new SettingOption('Unlock Plots', 'Unlock'),
                ...berries,
                new SettingOption('S+C', 'S+C'),
                new SettingOption('S+C+P','S+C+P'),
                new SettingOption('S+L', 'S+L'),
                new SettingOption('S+L+P', 'S+L+P'),
                new SettingOption('S+L+C', 'S+L+C'),
                new SettingOption('S+L+C+P', 'S+L+C+P')
                // new SettingOption('Perp. P', 'Perp. P')
            );
            //#endregion
            const scriptingBody = [
                acsrqInfo.Checkbox('botstate.bf', 'TownList[\'Battle Frontier\'].isUnlocked()', '!player.route && player.town.name === \'Battle Frontier\''),
                acsrqInfo.Checkbox('botstate.breeding', 'App.game.breeding.canAccess() && App.game.party.hasMaxLevelPokemon()'),
                acsrqInfo.Checkbox('botstate.dungeon', 'App.game.keyItems.hasKeyItem(KeyItemType.Dungeon_ticket)', '!player.route && player.town?.dungeon'),
                acsrqInfo.Checkbox('botstate.gym', true, '!player.route && player.town?.content?.find(c => c instanceof Gym)'),
                acsrqInfo.Checkbox('botstate.safari', 'App.game.keyItems.hasKeyItem(KeyItemType.Safari_ticket)', 'Safari.inProgress()'),
                acsrqInfo.Checkbox('botstate.sr','TownList[\'Route 4 Pokémon Center\'].isUnlocked() || App.game.breeding.canAccess()'),
                acsrqInfo.Checkbox('botstate.boostedRoute'),
                acsrqInfo.PokeballPicker('ballBuyOpts'),
                acsrqInfo.Select('botstate.mutate'),
                acsrqInfo.Select('botstate.plant'),
            ];
            $('#acsrqScriptingBody tbody')[0].insertAdjacentHTML('beforeend', scriptingBody.join(''));
            ko.applyBindingsToDescendants(ko.contextFor(document.getElementById('acsrqContainer').parentNode), document.getElementById('acsrqContainer'));
        };

        acsrqInfo.boostedRoute = ko.pureComputed(() => {
            return RoamingPokemonList.getIncreasedChanceRouteBySubRegionGroup(player.region, RoamingPokemonList.findGroup(player.region, player.subregion))().routeName;
        });

        acsrqInfo.regionShiny = ko.pureComputed(() => {
            const regionPoke = App.game.party.caughtPokemon.filter(p => p.id > 0 && PokemonHelper.calcNativeRegion(p.name) === player.region);
            const shinyPoke = regionPoke.filter(p => p.shiny);
            return `${shinyPoke.length} / ${regionPoke.length}`;
        });
        acsrqInfo.uniqueRegion = ko.pureComputed(() => {
            const achievement = AchievementHandler.findByName(`${GameConstants.camelCaseToString(GameConstants.Region[player.region])} Master`);

            return `${achievement.getProgressText()}`;
        });
        acsrqInfo.uniqueEvent = ko.pureComputed(() => {
            const eventPoke = [
                //Lunar New Year
                'Vivillon (Fancy)',
                //Easter
                'Surprise Togepi',
                //Golden Week
                'Bulbasaur (Rose)',
                'Ivysaur (Rose)',
                'Venusaur (Rose)',
                //Flying Pikachu
                'Flying Pikachu',
                'Red Spearow',
                //Armored Mewtwo
                'Armored Mewtwo',
                'Bulbasaur (clone)',
                'Ivysaur (clone)',
                'Venusaur (clone)',
                'Charmander (clone)',
                'Charmeleon (clone)',
                'Charizard (clone)',
                'Squirtle (clone)',
                'Wartortle (clone)',
                'Blastoise (clone)',
                //Halloween
                'Spooky Togepi',
                'Spooky Togetic',
                'Spooky Togekiss',
                'Spooky Bulbasaur',
                'Spooky Ivysaur',
                'Spooky Venusaur',
                'Pikachu (Gengar)',
                //Let's GO!
                'Let\'s Go Pikachu',
                'Let\'s Go Eevee',
                //Christmas
                'Santa Snorlax',
                'Elf Munchlax',
                'Grinch Celebi',
                //Discord
                'Unown (D)',
                'Unown (I)',
                'Unown (S)',
                'Unown (C)',
                'Unown (O)',
                'Unown (R)',
                'Surfing Pikachu',
                'Rotom (discord)',
            ];
            const eventCaught = eventPoke.filter(p => App.game.party.alreadyCaughtPokemonByName(p));
            return `${eventCaught.length} / ${eventPoke.length}`;
        });

        acsrqInfo.Row = (label, item = '') => `
    <td class="p-0 align-middle">${item}</td>
    <td class="p-1">${label}</td>
`;

        acsrqInfo.Checkbox = (bot, visible = true, enable = true) => `
    <tr data-bind="visible: ${visible}, template: {data: Settings.getSetting('${bot}')}">
    ${acsrqInfo.Row(
        '<label class="m-0" style="font-size: 14px;" data-bind="attr: { for: \'checkbox-\' + $data.name }, text: $data.displayName"></label>',
        `<input class="clickable" type="checkbox"
                data-bind="checked: $data.observableValue(), attr: {name, id: 'checkbox-' + $data.name}, enable: ${enable}"
                onchange="Settings.setSettingByName(this.name, this.checked)"/>`
    )}
    </tr>
`;

        acsrqInfo.Select = (bot) => `
    <tr data-bind="visible: App.game.farming.canAccess(), template: {data: Settings.getSetting('${bot}')}">
    ${acsrqInfo.Row(
        '<knockout data-bind="text: $data.displayName"></knockout>',
        `<select style="width: 100px;" onchange="Settings.setSettingByName(this.name, this.value)" data-bind="foreach: $data.options, attr: {name, id: 'select-' + $data.name}">
            <option data-bind="text: $data.text, value: $data.value, attr:{ selected: $parent.observableValue() == $data.value}"></option>
        </select>`
    )}
    </tr>
`;

        acsrqInfo.PokeballPicker = (setting) => `
    <tr data-bind="template: {data: Settings.getSetting('${setting}')}">
    ${acsrqInfo.Row(
        'Pokeball',
        `<span data-bind="foreach: $data.getValidOptions()">
            <img class="pokeball-small clickable" style="height:27px;"
                data-bind="
                    attr: {src: 'assets/images/pokeball/' + (GameConstants.Pokeball[$data.value] ?? 'None') + '.svg'},
                    css: {'pokeball-selected': $parent.observableValue() == $data.value},
                    click: function(){ Settings.setSettingByName('${setting}', $data.value); },
                    tooltip: {title: $data.text, trigger: 'hover', animation: false}
                "/>
        </span>`
    )}
    </tr>
`;
        //#endregion
        //#region Setting Modal
        const acsrqSettings = function () {
            const acsrq = [
                acsrqSettings.Section(
                    null, [
                        acsrqSettings.Template('BooleanSettingTemplate', 'botOptions'),
                        acsrqSettings.Template('BooleanSettingTemplate', 'disableSave'),
                        acsrqSettings.Template('BooleanSettingTemplate', 'disEvent'),
                    ]),
                acsrqSettings.Section(
                    'UI', [
                        acsrqSettings.Template('BooleanSettingTemplate', 'hideNoti'),
                        acsrqSettings.Number('botCompleteNotifyDuration'),
                        acsrqSettings.Template('BooleanSettingTemplate', 'showLoot'),
                        acsrqSettings.Template('BooleanSettingTemplate', 'showShiny'),
                        acsrqSettings.Template('BooleanSettingTemplate', 'noWander'),
                    ]),
                acsrqSettings.Section(
                    'Phases', [
                        acsrqSettings.Template('BooleanSettingTemplate', 'trackPhases'),
                        acsrqSettings.Number('phaseCount'),
                    ]),
                acsrqSettings.Section(
                    'Debug', [
                        acsrqSettings.Template2('Remote Script Version', `${rVer}`),
                        acsrqSettings.Template2('Local Script Version', `${lVer}`),
                    ], false),
            ];
            $('#settingsModal .nav-tabs')[0].insertAdjacentHTML('beforeend', '<li class="nav-item"><a class="nav-link" href="#settings-acsrq" data-toggle="tab">ACSRQ</a></li>');
            $('#settingsModal .tab-content')[0].insertAdjacentHTML('beforeend', `<div class="tab-pane" id="settings-acsrq">${acsrq.join('')}</div>`);
            ko.applyBindingsToDescendants(ko.contextFor($('#settingsModal .tab-content')[0]), document.getElementById('settings-acsrq'));

            const acsrqScripting = [
                acsrqSettings.Section(
                    'BattleFrontier', [
                        acsrqSettings.Template('MultipleChoiceSettingTemplate', 'bfOpts'),
                        acsrqSettings.Number('maxTime', 'Settings.getSetting(\'bfOpts\').observableValue() === \'bfOptT\''),
                        acsrqSettings.Number('maxLvl', 'Settings.getSetting(\'bfOpts\').observableValue() === \'bfOptL\''),
                    ], false),
                acsrqSettings.Section(
                    'Breeding', [
                        acsrqSettings.Template('MultipleChoiceSettingTemplate', 'breedingOpts'),
                        acsrqSettings.Number('minBreedAttack', 'Settings.getSetting(\'breedingOpts\').observableValue() === \'attack\''),
                        acsrqSettings.Template('MultipleChoiceSettingTemplate', 'typedEggOpts', 'Settings.getSetting(\'breedingOpts\').observableValue() === \'typed\''),
                        acsrqSettings.Template('MultipleChoiceSettingTemplate', 'fossilOpts', 'Settings.getSetting(\'breedingOpts\').observableValue() === \'fossil\''),
                    ], false),
                acsrqSettings.Section(
                    'Dungeons', [
                        acsrqSettings.Template('BooleanSettingTemplate', 'botRush'),
                        acsrqSettings.Template('BooleanSettingTemplate', 'chestCollect'),
                        acsrqSettings.Template('BooleanSettingTemplate', 'chestRush', 'Settings.getSetting(\'chestCollect\').observableValue'),
                        acsrqSettings.Template('MultipleChoiceSettingTemplate', 'chestLimitOpts', 'Settings.getSetting(\'chestCollect\').observableValue'),
                        acsrqSettings.Number('maxChests', 'Settings.getSetting(\'chestCollect\').observableValue() && Settings.getSetting(\'chestLimitOpts\').observableValue() === \'chestLimitCount\''),
                        acsrqSettings.Range('maxChestsPercent', 'Settings.getSetting(\'chestCollect\').observableValue() && Settings.getSetting(\'chestLimitOpts\').observableValue() === \'chestLimitPercent\''),
                        acsrqSettings.MultiSelect('chestQualityTiers', [
                            { text: 'Common', value: 'common' },
                            { text: 'Rare', value: 'rare' },
                            { text: 'Epic', value: 'epic' },
                            { text: 'Legendary', value: 'legendary' },
                            { text: 'Mythic', value: 'mythic' },
                        ], 'Settings.getSetting(\'chestCollect\').observableValue'),
                        acsrqSettings.Template('MultipleChoiceSettingTemplate', 'dungeOpts'),
                        acsrqSettings.Number('maxClears', 'Settings.getSetting(\'dungeOpts\').observableValue() === \'dungOptC\''),
                        acsrqSettings.Number('minDT', 'Settings.getSetting(\'dungeOpts\').observableValue() === \'dungOptDT\''),
                        acsrqSettings.Number('maxRegionShinies', 'Settings.getSetting(\'dungeOpts\').observableValue() === \'dungOptRSC\''),
                    ], false),
                acsrqSettings.Section(
                    'Gym', [
                        acsrqSettings.Template('MultipleChoiceSettingTemplate', 'gymOpts'),
                        acsrqSettings.Template('MultipleChoiceSettingTemplate', 'gymE4Opts'),
                        acsrqSettings.Number('maxClearsGym', 'Settings.getSetting(\'gymOpts\').observableValue() === \'gymOptC\''),
                    ], false),
                acsrqSettings.Section(
                    'Mutate', [
                        acsrqSettings.Template('BooleanSettingTemplate', 'botstate.mutateMulch'),
                    ], false),
                acsrqSettings.Section(
                    'Pokeball', [
                        acsrqSettings.Number('minBallAmount'),
                        acsrqSettings.Number('ballPurAmount'),
                    ], false),
                acsrqSettings.Section('Safari', [
                    acsrqSettings.Template('MultipleChoiceSettingTemplate', 'safariOpts'),
                    acsrqSettings.Number('maxSafariLvl', 'Settings.getSetting(\'safariOpts\').observableValue() === \'safariOptLvl\''),
                    acsrqSettings.Template('MultipleChoiceSettingTemplate', 'safariCatch'),
                ], false),
                acsrqSettings.Section(
                    'SoftReset', [
                        acsrqSettings.Template('MultipleChoiceSettingTemplate', 'srOpts'),
                        acsrqSettings.Template('MultipleChoiceSettingTemplate', 'fossilOpts', 'Settings.getSetting(\'srOpts\').observableValue() === \'fos\''),
                        acsrqSettings.Template('MultipleChoiceSettingTemplate', 'evoOpts', 'Settings.getSetting(\'srOpts\').observableValue() === \'evo\''),
                        acsrqSettings.Number('evoItemCount', 'Settings.getSetting(\'srOpts\').observableValue() === \'evo\''),
                        acsrqSettings.Number('tradeItemCount', 'Settings.getSetting(\'srOpts\').observableValue() === \'trade\''),
                        acsrqSettings.Range('maxEggs', 'Settings.getSetting(\'srOpts\').observableValue() === \'egg\''),
                    ], false),
            ];
            $('#settingsModal .nav-tabs')[0].insertAdjacentHTML('beforeend', '<li class="nav-item" data-bind="visible: Settings.getSetting(\'botOptions\').observableValue"><a class="nav-link" href="#settings-acsrq-script" data-toggle="tab">ACSRQ Scripting</a></li>');
            ko.applyBindings(App.game, $('#settingsModal .nav-tabs')[0].lastElementChild);
            $('#settingsModal .tab-content')[0].insertAdjacentHTML('beforeend', `<div class="tab-pane" id="settings-acsrq-script">${acsrqScripting.join('')}</div>`);
            ko.applyBindingsToDescendants(ko.contextFor($('#settingsModal .tab-content')[0]), document.getElementById('settings-acsrq-script'));
        };

        acsrqSettings.Template = (template, setting, visible = true) => `<tr data-bind="template: { name: '${template}', data: Settings.getSetting('${setting}')}, visible: ${visible}"></tr>`;
        acsrqSettings.Template2 = (template, setting, visible = true) => `<tr><td>${template}</td><td>${setting}</td></tr>`;

        acsrqSettings.Number = (setting, visible = true) => `
    <tr data-bind="template: { data: Settings.getSetting('${setting}') }, visible: ${visible}">
        <td class="p-2" data-bind="text: $data.displayName + ':'">setting name</td>
        <td class="p-0">
            <input class="form-control" type="number" min=0 step=1
                data-bind="value: $data.observableValue(), attr: {name}"
                onchange="Settings.setSettingByName(this.name, this.value)"/>
        </td>
    </tr>
`;

        acsrqSettings.Range = (setting, visible = true) => `
    <tr data-bind="visible: ${visible}">
        <td colspan="2" data-bind="template: { name: 'RangeSettingTemplate', data: Settings.getSetting('${setting}')}">
    </tr>
`;

        acsrqSettings.MultiSelect = (setting, options, visible = true) => {
            // The data-bind attribute is HTML-double-quote-delimited, so the options
            // literal must not contain double quotes - use single quotes instead of JSON.stringify.
            const optionsLiteral = JSON.stringify(options).replace(/"/g, '\'');
            return `
    <tr data-bind="visible: ${visible}">
        <td class="p-2" data-bind="text: Settings.getSetting('${setting}').displayName + ':'">setting name</td>
        <td class="p-0" data-bind="template: { name: 'multiSelectDropdownTemplate', data: {
            id: '${setting}',
            options: ${optionsLiteral},
            optionsText: 'text',
            optionsValue: 'value',
            bindingField: Settings.getSetting('${setting}').observableValue,
            buttonText: () => Settings.getSetting('${setting}').observableValue().map(v => (${optionsLiteral}.find(o => o.value === v) || {}).text).join(', ') || 'None',
            buttonClass: 'btn-secondary btn-sm',
            showSelectAll: true,
            selectAllClick: () => Settings.getSetting('${setting}').observableValue(${optionsLiteral}.map(o => o.value)),
        }}"></td>
    </tr>
`;
        };

        acsrqSettings.Section = (title, content, showByDefault = true) => {
            const table = `<table class="table table-striped table-hover m-0 mb-1" style="table-layout: fixed"><tbody>${content.join('')}</tbody></table>`;
            return !title ? table : `
        <span class="btn btn-block btn-dark clickable" data-toggle="collapse" href="#settingsAcsrq${title}" >${title}</span>
        <div class="collapse ${showByDefault ? 'show' : ''}" id="settingsAcsrq${title}">${table}</div>`;
        };
        //#endregion
        //#region Footer
        // Exposed on window because the generated data-bind strings below
        // reference `acsrqFooter.*` and are evaluated by Knockout in global scope.
        window.acsrqFooter = function () {
            $('#battleContainer')[0].insertAdjacentHTML('beforeend', `
        <div class="card-footer p-0" data-bind="visible: acsrqFooter.showLoot() || acsrqFooter.showShiny()">
            <table width="100%" class="table table-sm m-0">
                <colgroup>
                    <col width="40%">
                </colgroup>
                <tbody>
                    <tr data-bind="visible: acsrqFooter.showLoot">
                        <td>Possible Loot</td>
                        <td data-bind="text: acsrqFooter.missingLoot"></td>
                    </tr>
                    <tr data-bind="visible: acsrqFooter.showShiny">
                        <td>Needed Shiny</td>
                        <td data-bind="html: acsrqFooter.missingShinies"></td>
                    </tr>
                </tbody>
            </table>
        </div>
    `);
            ko.applyBindings(App.game, $('#battleContainer')[0].lastElementChild);
        };

        acsrqFooter.showLoot = ko.pureComputed(() => Settings.getSetting('showLoot').observableValue() && !player?.route && player?.town?.dungeon);
        acsrqFooter.showShiny = ko.pureComputed(() => Settings.getSetting('showShiny').observableValue() && (
            player?.route || //is route
            player?.town?.dungeon || //is dungeon
            player.town.content.some(content => content instanceof Shop && content.items.some(item => item instanceof PokemonItem)) //does town have shop
        ));

        acsrqFooter.missingLoot = ko.pureComputed(() => {
            const dungeon = player.town.dungeon;
            let loots = [];

            for (let key in dungeon?.lootTable) {
                loots.push(...dungeon.lootTable[key].map(({loot}) => GameConstants.humanifyString(loot)));
            }

            return [...new Set(loots)].join(', ');
        });

        acsrqFooter.missingShinies = ko.pureComputed(() => {
            const town = player.town;
            const route = player.route;
            const shops = town.content.filter(c => c instanceof Shop && c.items.some(i => i instanceof PokemonItem));
            let missing = [];

            if (route) { //Route poke
                const poke = RouteHelper.getAvailablePokemonList(route, player.region);
                missing.push(
                    ...poke.filter(p => !App.game.party.alreadyCaughtPokemonByName(p, true)).sort()
                );
            } else {
                if (shops.length) { //Shop poke
                    missing.push(
                        ...shops.map(({items}) => items
                            .filter(i => i instanceof PokemonItem && !App.game.party.alreadyCaughtPokemonByName(i.name, true))
                            .map(({name}) => name)
                        ).flat()
                    );
                }
                if (town.dungeon) { //Dungeon poke
                    const poke = town.dungeon.allAvailablePokemon();
                    missing.push(
                        ...poke.filter(p => !App.game.party.alreadyCaughtPokemonByName(p, true))
                    );

                    for (let key in town.dungeon.lootTable) {
                        for (let {loot} of town.dungeon.lootTable[key]) {
                            if (PokemonHelper.getPokemonByName(loot).id && !App.game.party.alreadyCaughtPokemonByName(loot, true)) {
                                missing.push(`<span style="line-height: normal; color:#D4AC0D;">${loot}</span>`);
                            }
                        }
                    }

                    missing.sort((a, b) => {
                        if (a.startsWith('<')) {
                            a = a.replace(/<[^\>]*>/g, '');
                        }
                        if (b.startsWith('<')) {
                            b = b.replace(/<[^\>]*>/g, '');
                        }
                        return a.localeCompare(b);
                    });
                }
            }

            return missing.length
                ? [...new Set(missing)].join(', ')
                : 'N/A';
        });

        //#endregion
        //#region Phase
        const phaseModal = function() {
            $('#logBookModal')[0].insertAdjacentHTML('afterend', `
        <!-- Phase Tracker Modal -->
        <div class="modal noselect fade show" id="phaseModal" tabindex="-1" role="dialog" aria-labelledby="phaseModalLabel">
            <div class="modal-dialog modal-dialog-scrollable modal-lg" role="document">
                <div class="modal-content">
                    <div class="modal-header" style='justify-content: space-between; align-items: center'>
                        <h5 class="modal-title">Phase Tracker</h5>
                        <div>
                            <button class="btn btn-secondary" type="button" onclick="removeAllPhases()">Remove All</button>
                            <button class="btn btn-secondary" type="button">Export</button>
                        </div>
                    </div>

                    <div class="modal-body p-0">
                        <table class="table table-striped table-hover m-0" id="phaseTable">
                            <thead>
                                <tr>
                                    <td>Phase Count</td>
                                    <td>Location</td>
                                    <td>Encounter Type</td>
                                    <td>Pokemon Name</td>
                                    <td>Capture Status</td>
                                    <td>Clear Count</td>
                                    <td>Remove Phase?</td>
                                </tr>
                            </thead>
                            <tbody>
                            </tbody>
                        </table>
                    </div>

                    <div class="modal-footer">
                        <button type="button" class="btn btn-primary" data-dismiss="modal">Close</button>
                    </div>
                </div>
            </div>
        </div>
    `);

            $('#phaseModal .modal-header button')[1].addEventListener('click', (event) => {
                if (!event.detail || event.detail == 1) {
                    if (hasExported == 0) {
                        setTimeout(() => {
                            acsrqExport();
                        }, 2000);
                        hasExported = 1;
                    }
                    return true;
                } else {
                    return false;
                }
            });
        };
        //#endregion

        //#region Menu position
        // The game puts its sortable cards back in their saved order in SortModules(),
        // called from Save.load() before start(), when #acsrqContainer doesn't exist yet.
        // acsrqInfo() always inserts it after the pokeball selector, so move it to where
        // the saved 'modules.<column>' order says it was.
        const restoreAcsrqContainerPosition = function () {
            const container = document.getElementById('acsrqContainer');
            if (!container) {
                return;
            }
            for (const setting of Settings.list) {
                if (!setting.name.startsWith('modules.')) {
                    continue;
                }
                const order = String(setting.value || '').split('|');
                const index = order.indexOf(container.id);
                const column = document.getElementById(setting.name.slice('modules.'.length));
                if (index < 0 || !column) {
                    continue;
                }
                const inColumn = (id) => {
                    const el = document.getElementById(id);
                    return el && el !== container && el.parentNode === column ? el : null;
                };
                const prev = order.slice(0, index).reverse().map(inColumn).find(Boolean);
                const next = order.slice(index + 1).map(inColumn).find(Boolean);
                if (prev) {
                    prev.after(container);
                } else if (next) {
                    next.before(container);
                } else {
                    column.appendChild(container);
                }
                return;
            }
        };
        //#endregion

        // UI and Modal Setup
        acsrqSettings();
        acsrqFooter();
        phaseModal();
        acsrqInfo();
        restoreAcsrqContainerPosition();

        // Set up notification hiding
        $('#toaster')[0].setAttribute('data-bind', 'hidden: Settings.getSetting(\'hideNoti\').observableValue');

        // Set up event disabling logic
        Settings.getSetting('disEvent').observableValue.subscribe((disable) => {
            for (let event of (App.game.specialEvents?.events ?? [])) {
                if (disable && event.hasStarted()) {
                    event.endFunction();
                    event.status = 2;
                } else if (!disable && event.hasEnded()) {
                    event.startFunction();
                    event.status = 1;
                }
            }
        });

        const originalEventStart = SpecialEvent.prototype.start;
        SpecialEvent.prototype.start = function() {
            originalEventStart.call(this);
            if (Settings.getSetting('disEvent').value) {
                this.endFunction();
                this.status = 2;
            }
        };

        // Set up other subscriptions and overrides
        //#region Settings Subscriptions
        Settings.getSetting('botOptions').observableValue.subscribe((value) => {
            if (!value) {
                Settings.list.filter(s => s.name.startsWith('botstate.')).forEach(s => s.set(s.defaultValue));
            }
        });

        Settings.getSetting('botstate.sr').observableValue.subscribe((value) => {
            clickEngagedSR = +value;
            if (!value) {
                localSettings({key:'', state: 0});
            } else {
                Settings.setSettingByName('disableSave', true);
            }
            localStorage.setItem(`settings${Save.key}`, JSON.stringify(Settings.toJSON()));
        });
        //#endregion

        //#region Dungeon Shortcut
        const originalDungeonInit = DungeonRunner.initializeDungeon;
        DungeonRunner.initializeDungeon = function(dungeon) {
            originalDungeonInit.call(this, dungeon);

            const setupDungeonShortcuts = () => {
                const chestSpan = $('#dungeonMap img[src*=\'chest\'] ~ span')[0];
                const encounterSpan = $('#dungeonMap img[src*=\'encounter\'] ~ span')[0];
                if (!chestSpan || !encounterSpan) {
                    // The #dungeonMap view hasn't been rendered yet, try again next frame
                    requestAnimationFrame(setupDungeonShortcuts);
                    return;
                }

                ko.applyBindingsToNode(chestSpan, { hidden: Settings.getSetting('botOptions').observableValue });
                chestSpan.insertAdjacentHTML('afterend', `
                    <button type="button"
                        class="btn badge badge-pill"
                        style="margin-top: 8px;font-size: 100%;margin-left: 2px;"
                        title='<chest opened>/<chest to open>/<chest in dungeon>'
                    ></button>
                `);

                ko.applyBindingsToNode($('#dungeonMap img[src*=\'chest\'] ~ button')[0], {
                    visible: Settings.getSetting('botOptions').observableValue,
                    click: () => Settings.getSetting('chestCollect').toggle(),
                    class: ko.pureComputed(() => Settings.getSetting('chestCollect').observableValue() ? 'btn-outline-success' : 'btn-outline-danger'),
                    text: ko.pureComputed(() => {
                        const chestToOpen = Settings.getSetting('chestCollect').observableValue()
                            ? dungeonBot.chestLimit()
                            : 0;
                        return `${DungeonRunner.chestsOpened()}/${chestToOpen}/${DungeonRunner.map.totalChests()}`;
                    }),
                });

                $('#dungeonMap img[src*=\'encounter\'] ~ span')[0].insertAdjacentHTML('afterend', `
                    <img type="button" src="assets/images/dungeons/boss.svg" height="25px">
                `);
                ko.applyBindingsToNode($('#dungeonMap img[src*=\'encounter\'] ~ img')[0], {
                    visible: Settings.getSetting('botOptions').observableValue,
                    click: () => Settings.getSetting('botRush').toggle(),
                    attr: {
                        title:  ko.pureComputed(() => Settings.getSetting('botRush').observableValue()
                            ? 'BossRush - enabled'
                            : 'BossRush - disabled'
                        ),
                    },
                    style: {
                        filter: ko.pureComputed(() => Settings.getSetting('botRush').observableValue()
                            ? 'invert(44%) sepia(21%) saturate(1163%) hue-rotate(235deg) brightness(93%) contrast(100%)'
                            : 'invert(14%) sepia(5%) saturate(8%) hue-rotate(314deg) brightness(93%) contrast(81%)'
                        ),
                    },
                });
            };

            requestAnimationFrame(setupDungeonShortcuts);
        };
        //#endregion

        //#region BreedingSearchFilter
        Settings.add(new Setting('breedingSearchFilter', 'breedingSearchFilter', [], ''));
        Settings.getSetting('breedingSearchFilter').observableValue.subscribe((newValue) => {
            const field = document.querySelector('#breeding-filter > div.form-group.col-md-6.col-6 > input');
            if (field && `/(${field.value})/i` != newValue) {
                field.value = newValue.slice(1,-1);
                if (typeof BreedingFilters !== 'undefined') {
                    BreedingFilters.search.value(new RegExp(newValue, 'i'));
                }
            }
        });
        if (typeof BreedingFilters !== 'undefined') {
            BreedingFilters.search.value.subscribe((newValue) => {
                Settings.getSetting('breedingSearchFilter').set(newValue.source);
            });
        }
        //#endregion

        // Restore saved values for the custom settings registered above, since they weren't
        // present in Settings.list yet when Save.load() applied the saved settings.
        const savedSettings = JSON.parse(localStorage.getItem(`settings${Save.key}`) || localStorage.getItem('settings') || '{}');
        Settings.list
            .filter((setting) => !preAcsrqSettingNames.has(setting.name))
            .forEach((setting) => {
                if (Object.prototype.hasOwnProperty.call(savedSettings, setting.name)) {
                    setting.set(savedSettings[setting.name]);
                }
            });

        // Finally, call the original game start function to complete the loading process
        gameStart.call(this);
    };
});
