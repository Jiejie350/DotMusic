import React from 'react';
import { registerRootComponent } from 'expo';

// App is loaded inside try/catch so an error at import time shows on screen instead of closing the app.
let Root: React.ComponentType;
try {
  const App = require('./App').default;
  const { Boundary } = require('./src/Boundary');
  Root = () => React.createElement(Boundary, null, React.createElement(App));
} catch (e: any) {
  const { CrashScreen } = require('./src/Boundary');
  Root = () => React.createElement(CrashScreen, { title: 'dot. failed to start:', text: String(e?.stack || e) });
}
registerRootComponent(Root);
