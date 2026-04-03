// ============================================
// RTS Multiplayer Game - Client Entry Point
// ============================================

import { NetworkClient } from './net';
import { Renderer } from './renderer';
import { InputHandler } from './input';
import { GameClient } from './game';
import { Minimap } from './minimap';

// Game instances
let renderer: Renderer;
let network: NetworkClient;
let input: InputHandler;
let game: GameClient;
let minimap: Minimap;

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

  // Initialize minimap
  minimap = new Minimap();
  
  // Connect minimap to renderer for camera control
  minimap.setCameraMoveCallback((x, y) => {
    renderer.setCameraTarget(x, y);
  });

  // Game loop - check minimap mouse state for camera panning
  setInterval(() => {
    renderer.setMouseOverMinimap(minimap.isMouseOverMinimap());
  }, 50);

  // Initialize network
  const lobbyUI = document.getElementById('lobby-ui');
  const startGameBtn = document.getElementById('start-game-btn');
  const connectedPlayersCount = document.getElementById('connected-players-count');

  if (startGameBtn) {
    startGameBtn.addEventListener('click', () => {
      network.startGame();
    });
  }

  network = new NetworkClient('ws://localhost:3001');

  // Setup controls toggle button
  const controlsToggle = document.getElementById('controls-toggle');
  const controlsContent = document.getElementById('controls-content');
  controlsToggle?.addEventListener('click', () => {
    controlsContent?.classList.toggle('visible');
  });

  // Connect to server
  network.connect(
    // On connect
    (playerId, state, mapSize) => {
      console.log(`🎮 Connected as player ${playerId}`);
      
      game.setPlayerId(playerId);
      renderer.setPlayerId(playerId);
      renderer.setMapSize(mapSize.width, mapSize.height);
      minimap.setPlayerId(playerId);
      minimap.setMapSize(mapSize.width, mapSize.height);
      
      // Initial state update
      game.updateState(state);
      renderer.updateUnits(state.units);
      renderer.updateBuildings(state.buildings);
      renderer.updateResources(state.resources);
      minimap.updateState(state.units, state.buildings, state.resources, state.visibility);
      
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
      minimap.updateState(state.units, state.buildings, state.resources, state.visibility);
      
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

  // Draw minimap
  minimap.draw();

  // Continue loop
  requestAnimationFrame(gameLoop);
}

function updateUI(): void {
  const lobbyUI = document.getElementById("lobby-ui");
  const connectedPlayersCount = document.getElementById("connected-players-count");
  const uiOverlay = document.getElementById("ui-overlay");
  const selectionInfo = document.getElementById("selection-info");
  const unitInfoPanel = document.getElementById("unit-info-panel");
  const buildingPanel = document.getElementById("building-panel");
  const minimapContainer = document.getElementById("minimap-container");
  const controlsHelp = document.getElementById("controls-help");

  if (game.getStatus() === "LOBBY") {
    if (lobbyUI) lobbyUI.style.display = "flex";
    if (uiOverlay) uiOverlay.style.display = "none";
    if (selectionInfo) selectionInfo.style.display = "none";
    if (unitInfoPanel) unitInfoPanel.style.display = "none";
    if (buildingPanel) buildingPanel.style.display = "none";
    const constructionBar = document.getElementById("building-construction-bar");
    if (constructionBar) constructionBar.style.display = "none";
    if (minimapContainer) minimapContainer.style.display = "none";
    if (controlsHelp) controlsHelp.style.display = "none";
    
    if (connectedPlayersCount) {
      connectedPlayersCount.textContent = `Connected Players: ${game.getConnectedPlayers()}`;
    }
    return; // Don't update game UI elements
  } else {
    if (lobbyUI) lobbyUI.style.display = "none";
    if (uiOverlay) uiOverlay.style.display = ""; // Reset to CSS default
    if (selectionInfo) selectionInfo.style.display = "";
    if (unitInfoPanel) unitInfoPanel.style.display = "";
    if (buildingPanel) buildingPanel.style.display = "";
    if (minimapContainer) minimapContainer.style.display = "";
    if (controlsHelp) controlsHelp.style.display = "";
  }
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
