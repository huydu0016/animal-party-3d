/// <reference types="vite/client" />
import './style.css';
import { GameController } from './game/GameController';

let appEl = document.getElementById('app');
if (!appEl) {
  appEl = document.createElement('div');
  appEl.id = 'app';
  document.body.appendChild(appEl);
}

new GameController(appEl);
