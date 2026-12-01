import * as Phaser from 'phaser';
import { AUTO, Game } from 'phaser';
import { MainMenu } from './scenes/MainMenu';
import { CanyonRun } from './scenes/Game';
import { GameOver } from './scenes/GameOver';
import { Victory } from './scenes/Victory';

const config: Phaser.Types.Core.GameConfig = {
  type: AUTO,
  parent: 'game-container',
  backgroundColor: '#101b26',
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 1024,
    height: 768,
  },
  scene: [MainMenu, CanyonRun, GameOver, Victory],
};

const StartGame = (parent: string) => {
  return new Game({ ...config, parent });
};

document.addEventListener('DOMContentLoaded', () => {
  StartGame('game-container');
});
