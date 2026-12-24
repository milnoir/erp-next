/**
 * Jest global setup — mocks WordPress/ACF functions that would normally
 * be available as PHP-injected globals on the page.
 */

// ── WordPress/ACF function stubs ───────────────────────────────────────────
global.get_field    = jest.fn(() => null);
global.update_field = jest.fn(() => true);
global.wp_ajax      = jest.fn(() => Promise.resolve({ success: true }));

// ── WordPress globals injected by PHP (admin pages) ───────────────────────
global.currentUserPrefs = JSON.stringify({});
global.currentUser      = 1;
global.triplanAdminData = { nonce: 'test-nonce-12345', ajaxUrl: '/wp-admin/admin-ajax.php' };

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
// Portable (#1096): this file loads only CRM Next bundle files, so any CRM Next application copies it. Triplan's
// classic services are loaded first by setup-triplan.js, which only Triplan's jest.config.js lists.
const bundlePath = name => require('path').resolve(__dirname, '../../assets/crm-next', name);
const bundle = name => window.eval(require('fs').readFileSync(bundlePath(name), 'utf8'));
// CRM Next loads its interface language first (#1047), then the earlier global names when the application has the
// compatibility module legacy-names (#1187), then the shared confirmation service and its hooks and host (#1017);
// suites get them the same way.
bundle('i18n.js');
if (require('fs').existsSync(bundlePath('legacy-names.js'))) bundle('legacy-names.js');
bundle('vendor/confirmations.js');
bundle('hooks.js');
bundle('host.js');
// Every record heading comes from the shared builder (#1727).
bundle('records.js');
