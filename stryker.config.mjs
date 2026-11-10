/** @type {import('@stryker-mutator/core').PartialStrykerOptions} */
export default {
  testRunner: 'mocha',
  mocha: {
    spec: 'test/unit/**/*.test.js',
    timeout: 10000,
  },
  mutate: [
    'src/**/*.js',
    '!src/server.js',
    '!src/db/**',
  ],
  coverageAnalysis: 'perTest',
  reporters: ['html', 'progress'],
  htmlReporter: { fileName: 'reports/mutation/index.html' },
  thresholds: { high: 80, low: 60, break: null },
  disableTypeChecks: true,
};