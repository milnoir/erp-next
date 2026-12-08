/** @type {import('jest').Config} */
module.exports = {
    testEnvironment: 'jest-environment-jsdom',
    testMatch: ['**/tests/jest/**/*.test.js'],
    setupFiles: ['./tests/jest/setup.js'],
    coverageDirectory: 'tests/coverage/jest',
    collectCoverageFrom: [
        'assets/js/admin/**/*.js',
        'assets/js/util/**/*.js',
        '!assets/js/**/*.min.js',
    ],
    testPathIgnorePatterns: ['/node_modules/', '/vendor/'],
    transform: {},
};
