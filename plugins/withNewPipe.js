// NewPipeExtractor comes from JitPack and needs core library desugaring in the app module.
const { withAppBuildGradle, withProjectBuildGradle } = require('expo/config-plugins');

module.exports = (config) => {
  config = withProjectBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes('jitpack.io')) {
      c.modResults.contents += "\nallprojects { repositories { maven { url 'https://www.jitpack.io' } } }\n";
    }
    return c;
  });
  return withAppBuildGradle(config, (c) => {
    if (!c.modResults.contents.includes('desugar_jdk_libs_nio')) {
      c.modResults.contents += `
android { compileOptions { coreLibraryDesugaringEnabled true } }
dependencies { coreLibraryDesugaring 'com.android.tools:desugar_jdk_libs_nio:2.1.5' }
`;
    }
    return c;
  });
};
