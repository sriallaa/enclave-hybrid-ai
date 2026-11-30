// Windows builds: React Native's C++ codegen produces object paths longer than 260 characters,
// and the ninja bundled with the Android SDK is not long-path aware. Lowering CMAKE_OBJECT_PATH_MAX
// makes CMake hash long object directories so every path stays under the limit.
const { withAppBuildGradle } = require('expo/config-plugins');

module.exports = function withWindowsCmakePaths(config) {
  return withAppBuildGradle(config, (cfg) => {
    const marker = '-DCMAKE_OBJECT_PATH_MAX=';
    if (!cfg.modResults.contents.includes(marker)) {
      cfg.modResults.contents = cfg.modResults.contents.replace(
        /defaultConfig\s*\{/,
        `defaultConfig {\n        externalNativeBuild {\n            cmake {\n                arguments "${marker}128"\n            }\n        }`,
      );
    }
    return cfg;
  });
};
