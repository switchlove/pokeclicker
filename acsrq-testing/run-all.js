// Runs every acsrq-*-test suite sequentially and exits non-zero if any fail.
// Usage:
//   node run-all.js            (headless)
//   node run-all.js --headed   (forwarded to each suite's `npm test`)
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2).join(' ');
const suites = fs
    .readdirSync(__dirname)
    .filter(
        (d) =>
            d.startsWith('acsrq-') &&
            d.endsWith('-test') &&
            fs.statSync(path.join(__dirname, d)).isDirectory(),
    )
    .sort();

const failed = [];
for (const suite of suites) {
    console.log(`\n${'='.repeat(60)}\n  ${suite}\n${'='.repeat(60)}`);
    try {
        execSync(`npm test -- ${args}`, {
            cwd: path.join(__dirname, suite),
            stdio: 'inherit',
        });
    } catch {
        failed.push(suite);
    }
}

console.log('');
if (failed.length) {
    console.error(`Failed suites (${failed.length}/${suites.length}):\n  ${failed.join('\n  ')}`);
    process.exit(1);
}
console.log(`All ${suites.length} suites passed.`);
