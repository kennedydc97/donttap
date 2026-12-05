import { bootstrapApplication } from '@angular/platform-browser';
import { isDevMode } from '@angular/core';
import { AppComponent } from './app/app.component';
import { provideRouter } from '@angular/router';
import { routes } from './app/app.routes';
import { provideServiceWorker } from '@angular/service-worker';

bootstrapApplication(AppComponent, {
  providers: [
    provideRouter(routes),
    provideServiceWorker('ngsw-worker.js', {
      enabled: !isDevMode(),
      // The default waits for the app to go idle, which a game with a running letter
      // timer never does, so offline support only arrived after a 30 second fallback.
      registrationStrategy: 'registerWithDelay:2000'
    })
  ]
}).catch(err => console.error(err));

