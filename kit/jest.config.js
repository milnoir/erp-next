/** @type {import('jest').Config} */
module.exports = {
    testEnvironment: 'jest-environment-jsdom',
    testMatch: ['**/tests/jest/**/*.test.js'],
    setupFiles: ['./tests/jest/setup.js'],
    coverageDirectory: 'tests/coverage/jest',
    collectCoverageFrom: [
        'assets/crm-next/**/*.js',
        '!assets/crm-next/vendor/**',
        '!assets/crm-next/assets/**',
    ],
    testPathIgnorePatterns: ['/node_modules/', '/vendor/'],
    transform: {},
};
