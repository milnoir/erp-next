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

// The CRM shell loads this shared confirmation service before page scripts.
HTMLDialogElement.prototype.showModal = function () { this.open = true; };
HTMLDialogElement.prototype.close = function () { this.open = false; this.dispatchEvent(new Event('close')); };
window.eval(require('fs').readFileSync(require('path').resolve(__dirname, '../../assets/js/admin/confirmations.js'), 'utf8'));
// Match the CRM shell: page modules share one notification service.
window.eval(require('fs').readFileSync(require('path').resolve(__dirname, '../../assets/js/admin/alerts.js'), 'utf8'));
// CRM Next loads its interface language first (#1047), then its shared hooks and host (#1017); suites get them the same way.
window.eval(require('fs').readFileSync(require('path').resolve(__dirname, '../../assets/crm-next/i18n.js'), 'utf8'));
window.eval(require('fs').readFileSync(require('path').resolve(__dirname, '../../assets/crm-next/hooks.js'), 'utf8'));
window.eval(require('fs').readFileSync(require('path').resolve(__dirname, '../../assets/crm-next/host.js'), 'utf8'));
