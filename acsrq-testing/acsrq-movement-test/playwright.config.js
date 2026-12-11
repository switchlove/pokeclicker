const { defineConfig } = require('@playwright/test');
const base = require('../acsrq-shared/playwright.config.base');
module.exports = defineConfig({ ...base, testDir: './tests' });
