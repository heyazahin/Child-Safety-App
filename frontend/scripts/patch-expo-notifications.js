const fs = require('fs');
const path = require('path');

const baseDir = path.join(__dirname, '..', 'node_modules', 'expo-notifications');

// 1. Patch warnOfExpoGoPushUsage
[
  path.join(baseDir, 'build', 'warnOfExpoGoPushUsage.js'),
  path.join(baseDir, 'src', 'warnOfExpoGoPushUsage.ts')
].forEach((filePath) => {
  if (fs.existsSync(filePath)) {
    let content = fs.readFileSync(filePath, 'utf8');
    if (content.includes("throw new Error(message);")) {
      content = content.replace("throw new Error(message);", "didWarn = true; console.warn(message);");
      fs.writeFileSync(filePath, content, 'utf8');
      console.log(`[Patch] Successfully patched ${path.basename(filePath)} to prevent fatal crash in Expo Go.`);
    }
  }
});

// 2. Patch TopicSubscriptionModule.android.js
const topicPath = path.join(baseDir, 'build', 'TopicSubscriptionModule.android.js');
if (fs.existsSync(topicPath)) {
  let content = fs.readFileSync(topicPath, 'utf8');
  if (content.includes("requireNativeModule('ExpoTopicSubscriptionModule')")) {
    content = `import { requireOptionalNativeModule } from 'expo-modules-core';
import defaultModule from './TopicSubscriptionModule';

let nativeModule = null;
try {
  nativeModule = requireOptionalNativeModule('ExpoTopicSubscriptionModule');
} catch (_) {}

export default nativeModule || defaultModule;
`;
    fs.writeFileSync(topicPath, content, 'utf8');
    console.log('[Patch] Successfully patched TopicSubscriptionModule.android.js.');
  }
}

// 3. Patch ServerRegistrationModule.native.js
const serverRegPath = path.join(baseDir, 'build', 'ServerRegistrationModule.native.js');
if (fs.existsSync(serverRegPath)) {
  let content = fs.readFileSync(serverRegPath, 'utf8');
  if (content.includes("requireNativeModule('NotificationsServerRegistrationModule')")) {
    content = `import { requireOptionalNativeModule } from 'expo-modules-core';
import defaultModule from './ServerRegistrationModule';

let nativeModule = null;
try {
  nativeModule = requireOptionalNativeModule('NotificationsServerRegistrationModule');
} catch (_) {}

export default nativeModule || defaultModule;
`;
    fs.writeFileSync(serverRegPath, content, 'utf8');
    console.log('[Patch] Successfully patched ServerRegistrationModule.native.js.');
  }
}

// 4. Patch PushTokenManager.native.js
const pushTokenPath = path.join(baseDir, 'build', 'PushTokenManager.native.js');
if (fs.existsSync(pushTokenPath)) {
  let content = fs.readFileSync(pushTokenPath, 'utf8');
  if (content.includes("requireNativeModule('ExpoPushTokenManager')")) {
    content = `import { requireOptionalNativeModule } from 'expo-modules-core';
import defaultModule from './PushTokenManager';

let nativeModule = null;
try {
  nativeModule = requireOptionalNativeModule('ExpoPushTokenManager');
} catch (_) {}

export default nativeModule || defaultModule;
`;
    fs.writeFileSync(pushTokenPath, content, 'utf8');
    console.log('[Patch] Successfully patched PushTokenManager.native.js.');
  }
}

// 5. Patch tsconfig.json in expo-notifications to prevent IDE language server errors
const tsconfigPath = path.join(baseDir, 'tsconfig.json');
if (fs.existsSync(tsconfigPath)) {
  let content = fs.readFileSync(tsconfigPath, 'utf8');
  if (content.includes('"extends": "expo-module-scripts/tsconfig.base"')) {
    content = content.replace('"extends": "expo-module-scripts/tsconfig.base",', '');
    fs.writeFileSync(tsconfigPath, content, 'utf8');
    console.log('[Patch] Successfully patched expo-notifications tsconfig.json.');
  }
}

