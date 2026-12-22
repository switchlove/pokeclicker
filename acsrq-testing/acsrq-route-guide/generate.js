#!/usr/bin/env node
// Builds the ACSRQ route order from the live game's Shiny Movement requirements, checks
// acsrq-movement.js against this game version, diffs the order against the published route
// guide, and writes a regenerated route-guide.html.
//
// Prerequisite: pokeclicker served on http://localhost:3000 (`npm start` in the repo root).
//
// Usage:
//   node generate.js --guide "<saved route-guide.html>" [--out out] [--base-url http://localhost:3000/]
//   node generate.js --guide <file> --offline     (reuse out/graph.json + out/rules-check.json)

const fs = require('fs');
const path = require('path');
const { buildOrder } = require('./order');
const { parseGuide, matchGuide } = require('./parse-guide');
const { scanRules, checkRefs } = require('./check-rules');
const { buildDiff, renderDiffMarkdown, renderGuideHtml, neverListed } = require('./render');
const { prepareGuideRows } = require('./guide-rows');

const RULES_FILE = path.resolve(__dirname, '../../src/acsrq/acsrq-challenges/acsrq-movement.js');

function parseArgs(argv) {
    const args = { out: path.join(__dirname, 'out'), baseUrl: process.env.ACSRQ_BASE_URL || 'http://localhost:3000/' };
    for (let i = 0; i < argv.length; i++) {
        const key = argv[i].replace(/^--/, '').replace(/-(\w)/g, (_, c) => c.toUpperCase());
        args[key] = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : true;
    }
    if (!args.guide) {
        console.error('Missing --guide <path to saved route-guide.html>');
        process.exit(1);
    }
    return args;
}

async function readGame(baseUrl, refs) {
    const { chromium } = require('playwright');
    const { loadGame } = require('../acsrq-shared/acsrq-helpers');
    const extractGraph = require('./extract-graph');
    const browser = await chromium.launch();
    try {
        const page = await browser.newPage();
        const pageErrors = [];
        page.on('pageerror', (e) => pageErrors.push(e.message));
        await loadGame(page, { baseURL: baseUrl });
        if (pageErrors.length) {
            // An exception in acsrq-movement.js stops every rule after it from applying
            console.warn(`Page errors during load (rules after a crash are not applied):\n  ${pageErrors.join('\n  ')}`);
        }
        const graph = await page.evaluate(extractGraph);
        const rulesCheck = await page.evaluate(checkRefs, refs);
        return { graph, rulesCheck };
    } finally {
        await browser.close();
    }
}

const readJson = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));

async function main() {
    const args = parseArgs(process.argv.slice(2));
    fs.mkdirSync(args.out, { recursive: true });
    const outFile = (name) => path.join(args.out, name);

    let graph;
    let rulesCheck;
    if (args.offline) {
        graph = readJson(outFile('graph.json'));
        rulesCheck = readJson(outFile('rules-check.json'));
    } else {
        ({ graph, rulesCheck } = await readGame(args.baseUrl, scanRules(fs.readFileSync(RULES_FILE, 'utf8'))));
        fs.writeFileSync(outFile('graph.json'), JSON.stringify(graph, null, 2));
        fs.writeFileSync(outFile('rules-check.json'), JSON.stringify(rulesCheck, null, 2));
    }
    graph.version = require('../../package.json').version;
    const overrides = readJson(path.join(__dirname, 'overrides.json'));
    const notRequired = (overrides.notRequiredPokemon ?? []).map((re) => new RegExp(re));
    for (const n of graph.nodes) {
        n.pokemon = (n.pokemon ?? []).filter((p) => !notRequired.some((re) => re.test(p)));
    }
    // Quest steps the extractor couldn't place: questSteps maps "<quest line>#<step>" to the
    // node ids it stands for, or [] for a step with no area
    const questSteps = overrides.questSteps ?? {};
    const mapStep = (e) => {
        if (!e) return e;
        const ids = e.key && (questSteps[e.key] ?? questSteps[e.key.replace(/#\d+$/, '#*')]);
        if (ids) return ids.length ? { all: ids.map((id) => ({ node: id })) } : { goal: e.unresolved };
        if (e.all) return { all: e.all.map(mapStep) };
        if (e.any) return { any: e.any.map(mapStep) };
        return e;
    };
    graph.nodes.forEach((n) => { n.req = mapStep(n.req); });

    const guideHtml = fs.readFileSync(args.guide, 'utf8');
    const guide = matchGuide(parseGuide(guideHtml), graph, readJson(path.join(__dirname, 'aliases.json')));

    // Position of each area in the current guide: picks which member of a cycle to force, and breaks ties
    const guideIndex = new Map();
    guide.sections.flatMap((s) => s.rows).forEach((r, i) => {
        if (r.match.type === 'node') r.match.ids.forEach((id) => guideIndex.set(id, i));
    });
    const order = buildOrder(graph, { overrides, guideIndex });
    fs.writeFileSync(outFile('order.json'), JSON.stringify(order, null, 2));

    const guideRows = prepareGuideRows(graph, guide, overrides.guideRows);
    const html = renderGuideHtml(guideHtml, graph, order, guide, guideRows);
    fs.writeFileSync(outFile('route-guide.html'), html);

    const diff = buildDiff(graph, order, guide, rulesCheck, guideRows, neverListed(html, graph, overrides));
    fs.writeFileSync(outFile('diff.json'), JSON.stringify(diff, null, 2));
    fs.writeFileSync(outFile('diff.md'), renderDiffMarkdown(diff, graph));

    const s = diff.summary;
    console.log(`Game v${graph.version} vs guide v${guide.version}: ${order.steps.length} steps generated.`);
    console.log(`Rules-file problems: ${s.rulesProblems} | cycles: ${s.cycles} | order violations: ${s.violations} | missing from guide: ${s.missing} | moved: ${s.moved} | unmatched guide rows: ${s.unmatched} | unmapped requirements: ${s.unresolved} | never reachable: ${s.blocked} | guideRows problems: ${s.guideRows} | Pokémon never listed: ${s.neverListed}`);
    console.log(`Wrote ${outFile('diff.md')} and ${outFile('route-guide.html')}`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
