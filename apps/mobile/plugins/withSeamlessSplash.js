const {
  withAndroidColors,
  withAndroidStyles,
  withDangerousMod,
} = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const SPLASH_BG = '#FCFCFB';
const TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

module.exports = function withSeamlessSplash(config) {
  config = withAndroidColors(config, (mod) => {
    const colors = mod.modResults.resources.color ?? [];
    const existing = colors.find(
      (item) => item.$.name === 'splashscreen_background',
    );
    if (existing) {
      existing._ = SPLASH_BG;
    } else {
      colors.push({ $: { name: 'splashscreen_background' }, _: SPLASH_BG });
    }
    mod.modResults.resources.color = colors;
    return mod;
  });

  config = withAndroidStyles(config, (mod) => {
    const styles = mod.modResults.resources.style ?? [];
    const splashStyle = styles.find(
      (style) => style.$.name === 'Theme.App.SplashScreen',
    );
    if (splashStyle) {
      splashStyle.item = [
        {
          $: { name: 'android:windowBackground' },
          _: '@color/splashscreen_background',
        },
        {
          $: { name: 'android:windowSplashScreenBackground', 'tools:targetApi': '31' },
          _: '@color/splashscreen_background',
        },
        {
          $: { name: 'android:windowSplashScreenAnimatedIcon', 'tools:targetApi': '31' },
          _: '@drawable/splashscreen_logo',
        },
      ];
    }
    return mod;
  });

  config = withDangerousMod(config, [
    'android',
    (mod) => {
      const resDir = path.join(
        mod.modRequest.platformProjectRoot,
        'app/src/main/res',
      );
      for (const density of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
        const logoPath = path.join(
          resDir,
          `drawable-${density}`,
          'splashscreen_logo.png',
        );
        if (fs.existsSync(logoPath)) {
          fs.writeFileSync(logoPath, TRANSPARENT_PNG);
        }
      }
      return mod;
    },
  ]);

  return config;
};
