const fs = require('fs');
const path = require('path');
const source = fs.readFileSync(path.resolve(__dirname, '../../../assets/js/admin/alerts.js'), 'utf8');

module.exports = function installAlerts({reducedMotion = false} = {}) {
  window.matchMedia = jest.fn(() => ({matches: reducedMotion}));
  new Function(source)();
  return window.TriplanAlerts;
};
