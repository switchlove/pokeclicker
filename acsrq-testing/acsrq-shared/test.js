// Drop-in for require('@playwright/test') in every suite's specs.
//
// Default: re-exports @playwright/test unchanged, so the suites run in Chromium
// against http://localhost:3000 exactly as before.
//
// ACSRQ_TARGET=electron: runs the same specs inside the installed PokeClicker
// ACSRQ desktop client instead. `browser.newPage()` opens a new BrowserWindow in
// the client, using the client's own webPreferences and an in-memory partition so
// each page gets isolated localStorage (like a fresh browser context). Env:
//   ACSRQ_ELECTRON_EXE  (required) path to the installed client executable
//   ACSRQ_GAME_DOCS     game build to load (default: <pokeclicker>/docs)
//   ACSRQ_BASE_URL      overrides the URL loadGame opens (default: ACSRQ_GAME_DOCS/index.html)

const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');

// Resolve from the suite being run so the runner and the specs share one @playwright/test instance.
const pw = require(require.resolve('@playwright/test', { paths: [process.cwd()] }));

if (process.env.ACSRQ_TARGET !== 'electron') {
    module.exports = pw;
} else {
    const exe = process.env.ACSRQ_ELECTRON_EXE;
    if (!exe || !fs.existsSync(exe)) {
        throw new Error(`ACSRQ_TARGET=electron needs ACSRQ_ELECTRON_EXE to point at the installed client (got: ${exe})`);
    }
    const docs = path.resolve(process.env.ACSRQ_GAME_DOCS || path.join(__dirname, '..', '..', 'docs'));
    process.env.ACSRQ_BASE_URL = process.env.ACSRQ_BASE_URL || pathToFileURL(path.join(docs, 'index.html')).href;

    const test = pw.test.extend({
        browser: [async ({}, use) => {
            const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'acsrq-electron-'));
            // Mark a game as installed so the client doesn't start its first-run download.
            const installedDocs = path.join(userDataDir, 'pokeclicker-new-wave', 'docs');
            fs.mkdirSync(installedDocs, { recursive: true });
            fs.writeFileSync(path.join(installedDocs, 'package.json'), JSON.stringify({ version: '9999.0.0' }));

            // ELECTRON_RUN_AS_NODE (set inside VS Code) would make the client start as plain Node
            const { ELECTRON_RUN_AS_NODE, ...inherited } = process.env;
            const app = await pw._electron.launch({
                executablePath: exe,
                env: {
                    ...inherited,
                    PCD_TEST_USER_DATA: userDataDir,
                    PCD_TEST_VERSION_URL: 'http://127.0.0.1:9/package.json', // unreachable: update checks fail silently
                    PCD_TEST_DOWNLOAD_URL: 'http://127.0.0.1:9/game.zip',
                    PCD_TEST_DIALOG_ANSWERS: '[]',
                    PCD_TEST_UPDATER_FEED: 'off',
                },
            });
            await app.firstWindow();

            let windows = 0;
            await use({
                newPage: async () => {
                    const [page] = await Promise.all([
                        app.waitForEvent('window'),
                        app.evaluate(({ BrowserWindow }, partition) => {
                            new BrowserWindow({
                                width: 1280,
                                height: 900,
                                webPreferences: { webSecurity: false, backgroundThrottling: false, partition },
                            }).loadURL('about:blank');
                        }, `acsrq-test-${++windows}`),
                    ]);
                    return page;
                },
            });

            await app.close().catch(() => {});
            fs.rmSync(userDataDir, { recursive: true, force: true });
        }, { scope: 'worker' }],
    });

    module.exports = { ...pw, test };
}
