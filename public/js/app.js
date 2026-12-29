import { AppStore } from './store.js';
import { BeepAudio, RestTimerDriver } from './audio.js';
import { AuthStore } from './auth.js';
import { AppUI } from './ui.js';

const store = new AppStore();
const audio = new BeepAudio();
const auth = new AuthStore();
const ui = new AppUI(store, audio, auth);
const timerDriver = new RestTimerDriver(store, audio, (info) => {
  if (auth.isUnlocked()) {
    ui.updateTimerDock(info);
  }
});

timerDriver.start();
