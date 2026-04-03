// ============================================
// RTS Multiplayer Game - Client Entry Point
// ============================================

import { NetworkClient } from './net';
import { Renderer } from './renderer';
import { InputHandler } from './input';
import { GameClient } from './game';

// Game instances
let renderer: Renderer;
let network: NetworkClient;
let input: InputHandler;
let game: GameClient;

// Timing
let lastTime = 0;

function init(): void {
  console.log('🎮 RTS Client starting...');

  // Get container
  const container = document.getElementById('game-container');
  if (!container) {
    console.error('Game container not found!');
    return;
  }

  // Initialize game client
  game = new GameClient();

  // Initialize renderer
  renderer = new Renderer(container);

  // Initialize network
  network = new NetworkClient('ws://localhost:3001');

  // Connect to server
  network.connect(
    // On connect
    (playerId, state, mapSize) => {
      console.log(`🎮 Connected as player ${playerId}`);
      
      game.setPlayerId(playerId);
      renderer.setPlayerId(playerId);
      renderer.setMapSize(mapSize.width, mapSize.height);
      
      // Initial state update
      game.updateState(state);
      renderer.updateUnits(state.units);
      renderer.updateBuildings(state.buildings);
      renderer.updateResources(state.resources);
      
      // Update UI
      updateUI();
    },
    // On update
    (state) => {
      game.updateState(state);
      renderer.updateUnits(state.units);
      renderer.updateBuildings(state.buildings);
      renderer.updateResources(state.resources);
      renderer.updateVisibility(state.visibility);
      
      // Update UI
      updateUI();
    }
  );

  // Initialize input (needs game reference)
  input = new InputHandler(renderer, network, game);

  // Start game loop
  requestAnimationFrame(gameLoop);
}

function gameLoop(timestamp: number): void {
  const deltaTime = (timestamp - lastTime) / 1000;
  lastTime = timestamp;

  // Update renderer (interpolation)
  renderer.update(deltaTime);

  // Continue loop
  requestAnimationFrame(gameLoop);
}

function updateUI(): void {
  // Update money display
  const moneyDisplay = document.getElementById('money-display');
  if (moneyDisplay) {
    moneyDisplay.textContent = `💰 ${Math.floor(game.getMoney())}`;
  }

  // Update unit count
  const unitCount = document.getElementById('unit-count');
  if (unitCount) {
    const ownUnits = game.getOwnUnitIds().length;
    unitCount.textContent = `🎖️ Units: ${ownUnits}`;
  }

  // Update building count
  const buildingCount = document.getElementById('building-count');
  if (buildingCount) {
    const ownBuildings = game.getOwnBuildingIds().length;
    buildingCount.textContent = `🏠 Buildings: ${ownBuildings}`;
  }

  // Update building panel button states (based on current money)
  input.updateBuildingPanelState();
  
  // Update unit info panel (real-time harvester cargo, etc.)
  input.updateUnitInfoPanelState();
}

// Start when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}
