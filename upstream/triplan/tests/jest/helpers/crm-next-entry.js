/**
 * The application entry of the generated shell (#1094): index.html loads the core workspace (workspace-host.js),
 * the generic modules' kinds and pages, then Triplan's app.js. Suites evaluate the same files in the same order.
 */
const fs = require('fs');
const path = require('path');

const BUNDLE = path.resolve(__dirname, '../../../assets/crm-next');
const scripts = [...fs.readFileSync(path.join(BUNDLE, 'index.html'), 'utf8').matchAll(/<script defer src="([^"]+)"/g)].map(match => match[1]);
const APP_ENTRY = scripts.slice(scripts.indexOf('workspace-host.js'), scripts.indexOf('app.js') + 1);

function loadApp() {
  APP_ENTRY.forEach(name => window.eval(fs.readFileSync(path.join(BUNDLE, name), 'utf8')));
}

module.exports = { APP_ENTRY, loadApp };
