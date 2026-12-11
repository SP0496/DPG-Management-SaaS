const { getDefaultConfig } = require('expo/metro-config');

const config = getDefaultConfig(__dirname);
const resolveRequest = config.resolver.resolveRequest;

config.resolver.resolveRequest = (context, moduleName, platform) => {
  const resolver = resolveRequest ?? context.resolveRequest;
  if (moduleName.startsWith('lucide-react-native/icons/')) {
    return resolver({ ...context, unstable_enablePackageExports: true }, moduleName, platform);
  }
  return resolver(context, moduleName, platform);
};

module.exports = config;
