module.exports = {
  root: true,
  extends: '@react-native',
  ignorePatterns: ['dist-web/', 'web/sw.js', 'cloud/**/*.mjs', 'cloud/node_modules/', 'cloud/.wrangler/'],
  overrides: [
    { files: ['web/**/*.js'], env: { browser: true, node: true } },
    { files: ['cloud/**/*.{ts,mjs}'], env: { worker: true, node: true, es2022: true } },
  ],
};
