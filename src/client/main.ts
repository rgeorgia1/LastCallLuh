import { registerSW } from 'virtual:pwa-register';
import { GameController } from './GameController';
import './styles.css';

// Register Workbox Service Worker with silent autoUpdate for offline PWA play
registerSW({ immediate: true });

const mount = document.getElementById('app');
if (mount) {
  new GameController(mount);
}
