import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { ignoreDoubleTaps } from './app/double-tap';

ignoreDoubleTaps(document);
bootstrapApplication(App, appConfig)
  .catch((err) => console.error(err));
