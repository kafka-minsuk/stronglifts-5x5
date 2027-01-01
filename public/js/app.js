import { AppStore } from './store.js';
import { BeepAudio, RestTimerDriver } from './audio.js';
import { AuthStore } from './auth.js';
import { AppUI } from './ui.js';

const auth = new AuthStore();
const store = new AppStore(
  typeof window !== 'undefined' ? window.localStorage : null,
  auth.getUsername()
);
const audio = new BeepAudio();
const ui = new AppUI(store, audio, auth);
const timerDriver = new RestTimerDriver(store, audio, (info) => {
  if (auth.isAuthenticated()) {
    ui.updateTimerDock(info);
  }
});

timerDriver.start();

if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {
      // Ignore SW registration failures in non-secure LAN HTTP mode
    });
  });
}
