const path = require('path');
const config = require('./metro.config');
const resolve = config.resolver.resolveRequest;

module.exports = {
  ...config,
  resolver: {
    ...config.resolver,
    resolveRequest(context, name, platform) {
      if (platform === 'android' && name.endsWith('/config/flags')) {
        return { type: 'sourceFile', filePath: path.join(__dirname, 'maestro', 'flags.e2e.js') };
      }
      return resolve(context, name, platform);
    },
  },
};
