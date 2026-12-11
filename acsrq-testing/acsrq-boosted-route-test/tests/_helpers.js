// Boosted-Route-suite-local helpers. Kept thin on purpose: loadGame,
// enableAcsrqBotOptions, closeSettings, setBotCheckbox, and
// consoleErrorCollector are imported straight from acsrq-shared in spec
// files with no wrapping - this bot's checkbox lives on the main page (no
// modal stacking like Safari's), so there's nothing bot-specific to wrap
// around them. Only the genuinely boostedRouteBot-specific pieces live here.

// Writes routeNumber directly into the live ko.observable that
// boostedRouteBot reads, for the player's *current* region/subregion group.
// Forces a specific "boosted route" deterministically without needing to
// wait for RoamingPokemonList.generateIncreasedChanceRoutes's hourly reroll.
async function forceBoostedRoute(page, routeNumber) {
    await page.evaluate((number) => {
        const region = player.region;
        const group = RoamingPokemonList.findGroup(region, player.subregion);
        RoamingPokemonList.getIncreasedChanceRouteBySubRegionGroup(region, group)(Routes.getRoute(region, number));
    }, routeNumber);
}

// Finds, at runtime, a route in the player's current region that differs
// from their current route and is actually accessible - so movement tests
// don't depend on hardcoded route numbers tied to this specific save
// fixture. Throws loudly if none exists rather than letting the bot silently
// no-op and the test pass for the wrong reason.
async function pickAccessibleDifferentRoute(page) {
    const route = await page.evaluate(() => {
        const region = player.region;
        const candidate = Routes.getRoutesByRegion(region)
            .find((r) => r.number !== player.route && MapHelper.accessToRoute(r.number, region));
        return candidate ? { number: candidate.number, routeName: candidate.routeName } : null;
    });
    if (!route) {
        throw new Error('No accessible route other than the current one was found in the player\'s region - cannot drive a deterministic movement test.');
    }
    return route;
}

// boostedRouteBot.interval is only assigned ~2s after page load (a 1000ms
// setTimeout wrapping the setInterval registration). Wait for it explicitly
// rather than relying implicitly on loadGame's default 3000ms settle delay.
async function waitForBoostedRouteBotInterval(page) {
    await page.waitForFunction(
        () => typeof boostedRouteBot !== 'undefined' && boostedRouteBot.interval !== undefined,
        undefined,
        { timeout: 10000 },
    );
}

// Pauses the bot's own self-ticking interval so a test can drive exactly one
// deterministic tick via window.boostedRouteBot() without racing the real
// 1000ms interval, mirroring safari-test's pauseSafariBotInterval idiom.
async function pauseBoostedRouteBotInterval(page) {
    await waitForBoostedRouteBotInterval(page);
    await page.evaluate(() => clearInterval(boostedRouteBot.interval));
}

async function resumeBoostedRouteBotInterval(page) {
    await page.evaluate(() => { boostedRouteBot.interval = setInterval(boostedRouteBot, 1000); });
}

module.exports = {
    forceBoostedRoute,
    pickAccessibleDifferentRoute,
    waitForBoostedRouteBotInterval,
    pauseBoostedRouteBotInterval,
    resumeBoostedRouteBotInterval,
};
