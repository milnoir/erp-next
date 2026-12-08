/** @type {import('jest').Config} */
module.exports = {
    testEnvironment: 'jest-environment-jsdom',
    testMatch: ['**/tests/jest/**/*.test.js'],
    // setup.js is portable (any CRM Next application copies it); setup-triplan.js first loads Triplan's classic services.
    setupFiles: ['./tests/jest/setup-triplan.js', './tests/jest/setup.js'],
    coverageDirectory: 'tests/coverage/jest',
    collectCoverageFrom: [
        'assets/js/admin/**/*.js',
        'assets/js/util/**/*.js',
        '!assets/js/**/*.min.js',
    ],
    testPathIgnorePatterns: ['/node_modules/', '/vendor/'],
    transform: {},
};
