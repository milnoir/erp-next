/**
 * Jest global setup: the browser services the CRM Next page provides before its scripts run.
 * The CRM Next suites (tests/jest/crm-next-*.test.js) are copied from Triplan CRM by scripts/crm-next.mjs.
 */
const fs = require('fs');
const path = require('path');
const load = (file) => window.eval(fs.readFileSync(path.resolve(__dirname, '../../assets/crm-next', file), 'utf8'));

// ── Browser API stubs ──────────────────────────────────────────────────────
// fetch stub — returns success by default; override per-test with jest.spyOn
global.fetch = jest.fn(() =>
    Promise.resolve({
        json: () => Promise.resolve({ success: true, data: {} }),
        ok: true,
    })
);

// navigator.clipboard
Object.defineProperty(global.navigator, 'clipboard', {
    value: { writeText: jest.fn(() => Promise.resolve()) },
    writable: true,
});

// Note: beforeEach/afterEach cannot be used in setupFiles (no framework yet).
// Per-test reset is handled in each test file's beforeEach block.

HTMLDialogElement.prototype.showModal = function () { this.open = true; };
HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
// CRM Next loads its interface language first, then the shared confirmation service, its hooks and host;
// suites get them the same way.
load('i18n.js');
load('vendor/confirmations.js');
load('hooks.js');
load('host.js');
