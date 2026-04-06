// ============================================
// RTS Multiplayer Game - Input Handler
// ============================================

import type { GridPos, EntityId, EntityType } from '../shared/types';
import { GAME_CONSTANTS } from '../shared/types';
import type { Renderer } from './renderer';
import type { NetworkClient } from './net';
import type { GameClient } from './game';

// Building action definitions
interface BuildingAction {
  id: string;
  label: string;
  icon: string;
  cost: number;
  action: 'train' | 'build';
  type: EntityType;
}

const BUILDING_ACTIONS: Record<string, BuildingAction[]> = {
  base: [
    { id: 'harvester', label: 'Harvester', icon: '🚜', cost: GAME_CONSTANTS.HARVESTER.cost, action: 'train', type: 'harvester' },
    { id: 'barracks', label: 'Barracks', icon: '🏠', cost: GAME_CONSTANTS.BARRACKS.cost, action: 'build', type: 'barracks' },
    { id: 'factory', label: 'Factory', icon: '🏭', cost: GAME_CONSTANTS.FACTORY.cost, action: 'build', type: 'factory' },
    { id: 'turret', label: 'Turret', icon: '🔫', cost: GAME_CONSTANTS.TURRET.cost, action: 'build', type: 'turret' },
    { id: 'tile', label: 'Tile', icon: '🔲', cost: GAME_CONSTANTS.TILE.cost, action: 'build', type: 'tile' },
  ],
  barracks: [
    { id: 'soldier', label: 'Soldier', icon: '🎖️', cost: GAME_CONSTANTS.SOLDIER.cost, action: 'train', type: 'soldier' },
  ],
  factory: [
    { id: 'tank', label: 'Tank', icon: '🛡️', cost: GAME_CONSTANTS.TANK.cost, action: 'train', type: 'tank' },
  ],
};

export class InputHandler {
  private selectedUnitIds: Set<EntityId> = new Set();
  private selectedBuildingId: EntityId | null = null;
  private selectedBuildingType: string | null = null;
  private isSelecting = false;
  private selectionStart: { x: number; y: number } | null = null;
  private selectionBox: HTMLDivElement | null = null;
  private wasDragSelection = false;
  
  // Build mode
  private buildMode: { type: EntityType; cost: number } | null = null;
  
  // Harvest confirmation
  private pendingHarvest: { harvesterId: EntityId; resourceId: EntityId } | null = null;

  constructor(
    private renderer: Renderer,
    private network: NetworkClient,
    private game: GameClient
  ) {
    this.setupEventListeners();
    this.createSelectionBoxElement();
    this.setupHarvestDialog();
  }

  private createSelectionBoxElement(): void {
    this.selectionBox = document.createElement('div');
    this.selectionBox.style.cssText = `
      position: fixed;
      border: 2px solid #00ff00;
      background: rgba(0, 255, 0, 0.1);
      pointer-events: none;
      display: none;
      z-index: 100;
    `;
    document.body.appendChild(this.selectionBox);
  }

  private setupHarvestDialog(): void {
    const confirmBtn = document.getElementById('harvest-confirm-yes');
    const cancelBtn = document.getElementById('harvest-confirm-no');
    
    confirmBtn?.addEventListener('click', () => {
      if (this.pendingHarvest) {
        this.network.harvestResource(this.pendingHarvest.harvesterId, this.pendingHarvest.resourceId);
        console.log(`🚜 Harvester ${this.pendingHarvest.harvesterId} sent to resource ${this.pendingHarvest.resourceId}`);
      }
      this.hideHarvestDialog();
    });
    
    cancelBtn?.addEventListener('click', () => {
      this.hideHarvestDialog();
    });
  }

  private showHarvestDialog(harvesterId: EntityId, resourceId: EntityId): void {
    this.pendingHarvest = { harvesterId, resourceId };
    const dialog = document.getElementById('harvest-confirm-dialog');
    if (dialog) {
      dialog.classList.add('visible');
    }
  }

  private hideHarvestDialog(): void {
    this.pendingHarvest = null;
    const dialog = document.getElementById('harvest-confirm-dialog');
    if (dialog) {
      dialog.classList.remove('visible');
    }
  }

  private setupEventListeners(): void {
    const canvas = this.renderer.getCanvas();

    // Mouse down - start selection or single click
    canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) { // Left click
        this.selectionStart = { x: e.clientX, y: e.clientY };
        this.isSelecting = true;
      }
    });

    // Mouse move - drag selection
    canvas.addEventListener('mousemove', (e) => {
      const gridPos = this.renderer.screenToGrid(e.clientX, e.clientY);

      if (gridPos) {
        if (this.buildMode) {
          const isValid = this.canBuildAt(gridPos, this.buildMode.type);
          
          let width = 1, height = 1;
          const type = this.buildMode.type.toUpperCase() as keyof typeof GAME_CONSTANTS;
          const config = GAME_CONSTANTS[type] as any;
          if (config && typeof config === 'object' && 'width' in config && 'height' in config) {
            width = config.width as number;
            height = config.height as number;
          }
          
          this.renderer.showSelectionAt(gridPos, isValid, width, height);
        } else {
          this.renderer.showSelectionAt(gridPos);
        }
      } else {
        this.renderer.hideSelection();
      }

      // Selection box drag
      if (this.isSelecting && this.selectionStart && this.selectionBox) {
        const dx = Math.abs(e.clientX - this.selectionStart.x);
        const dy = Math.abs(e.clientY - this.selectionStart.y);
        
        if (dx > 5 || dy > 5) {
          this.selectionBox.style.display = 'block';
          this.selectionBox.style.left = Math.min(e.clientX, this.selectionStart.x) + 'px';
          this.selectionBox.style.top = Math.min(e.clientY, this.selectionStart.y) + 'px';
          this.selectionBox.style.width = dx + 'px';
          this.selectionBox.style.height = dy + 'px';
        }
      }
    });

    // Mouse up - end selection or execute command
    canvas.addEventListener('mouseup', (e) => {
      if (e.button === 0 && this.isSelecting) { // Left click release
        this.isSelecting = false;
        
        if (this.selectionBox) {
          this.selectionBox.style.display = 'none';
        }

        const gridPos = this.renderer.screenToGrid(e.clientX, e.clientY);
        
        if (gridPos && this.selectionStart) {
          const dx = Math.abs(e.clientX - this.selectionStart.x);
          const dy = Math.abs(e.clientY - this.selectionStart.y);
          
          if (dx < 5 && dy < 5) {
            // Check if in build mode
            if (this.buildMode) {
              this.handleBuildPlacement(gridPos);
            } else {
              // Single click - select or move
              this.handleSingleClick(gridPos, e.shiftKey);
            }
          } else {
            // Drag selection - select units in box
            this.handleDragSelection(
              this.selectionStart.x,
              this.selectionStart.y,
              e.clientX,
              e.clientY
            );
          }
        }
        
        this.selectionStart = null;
      }
    });

    // Right click - move/attack command or harvest
    canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      
      const gridPos = this.renderer.screenToGrid(e.clientX, e.clientY);
      if (gridPos && this.selectedUnitIds.size > 0) {
        // First check if there's an enemy unit or building at this position
        const enemyUnitId = this.renderer.getEntityAtGrid(gridPos);
        const enemyBuilding = this.renderer.getBuildingAtGrid(gridPos);
        
        // Check if clicking on enemy unit
        if (enemyUnitId && !this.game.isOwnUnit(enemyUnitId)) {
          // Attack the enemy unit
          this.handleAttackCommand(enemyUnitId);
          return;
        }
        
        // Check if clicking on enemy building
        if (enemyBuilding && !this.game.isOwnBuilding(enemyBuilding.id)) {
          // Attack the enemy building
          this.handleAttackCommand(enemyBuilding.id);
          return;
        }
        
        // Check if we have a harvester selected and clicked on a resource
        const resourceId = this.renderer.getResourceAtGrid(gridPos);
        
        if (resourceId) {
          // Find if any selected unit is a harvester
          const selectedUnits = Array.from(this.selectedUnitIds);
          for (const unitId of selectedUnits) {
            const unit = this.game.getUnit(unitId);
            if (unit && unit.type === 'harvester') {
              // Show confirmation dialog
              this.showHarvestDialog(unitId, resourceId);
              return;
            }
          }
        }
        
        // Regular move command
        this.handleMoveCommand(gridPos);
      }
    });

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      this.handleKeyPress(e);
    });
  }

  private handleSingleClick(gridPos: GridPos, addToSelection: boolean): void {
    // First, check if clicking on own building
    const building = this.renderer.getBuildingAtGrid(gridPos);
    
    if (building && building.ownerId === this.game.getPlayerId()) {
      // Select building
      this.selectedUnitIds.clear();
      this.selectedBuildingId = building.id;
      this.selectedBuildingType = building.type;
      this.showBuildingPanel(building.type, building.id);
      this.updateSelectionUI();
      return;
    }
    
    // Hide building panel if clicking elsewhere
    this.hideBuildingPanel();
    this.selectedBuildingId = null;
    this.selectedBuildingType = null;
    
    // Check if clicking on own unit
    const entityId = this.renderer.getEntityAtGrid(gridPos);
    
    if (entityId && this.game.isOwnUnit(entityId)) {
      if (addToSelection) {
        // Toggle selection
        if (this.selectedUnitIds.has(entityId)) {
          this.selectedUnitIds.delete(entityId);
        } else {
          this.selectedUnitIds.add(entityId);
        }
      } else {
        // Replace selection
        this.selectedUnitIds.clear();
        this.selectedUnitIds.add(entityId);
      }
      this.updateSelectionUI();
    } else if (!addToSelection) {
      // Click on empty space - clear selection
      this.selectedUnitIds.clear();
      this.updateSelectionUI();
    }
  }

  private showBuildingPanel(buildingType: string, buildingId: EntityId): void {
    const panel = document.getElementById('building-panel');
    const title = document.getElementById('building-panel-title');
    const actionsContainer = document.getElementById('building-actions');
    
    if (!panel || !title || !actionsContainer) return;
    
    const actions = BUILDING_ACTIONS[buildingType] || [];
    
    // Set title
    const typeNames: Record<string, string> = {
      base: '🏰 Base Principal',
      barracks: '🏠 Barracas',
      factory: '🏭 Fábrica',
      turret: '🔫 Torreta',
    };
    title.textContent = typeNames[buildingType] || buildingType;
    
    // Clear and populate actions
    actionsContainer.innerHTML = '';
    
    for (const action of actions) {
      const btn = document.createElement('button');
      btn.className = 'action-btn';
      btn.disabled = this.game.getMoney() < action.cost;
      btn.innerHTML = `
        <span class="icon">${action.icon}</span>
        <span class="label">${action.label}</span>
        <span class="cost">💰 ${action.cost}</span>
      `;
      
      btn.addEventListener('click', () => {
        this.handleBuildingAction(action, buildingId);
      });
      
      actionsContainer.appendChild(btn);
    }
    
    panel.classList.add('visible');

    const building = this.game.getBuilding(buildingId);
    if (building && building.constructionStage !== undefined && building.constructionStage < 4 && building.constructionDuration > 0) {
      const constructionBar = document.getElementById('building-construction-bar');
      if (constructionBar) constructionBar.style.display = 'block';
    }
  }

  private hideBuildingPanel(): void {
    const panel = document.getElementById('building-panel');
    if (panel) {
      panel.classList.remove('visible');
    }
    const constructionBar = document.getElementById('building-construction-bar');
    if (constructionBar) constructionBar.style.display = 'none';
  }

  private handleBuildingAction(action: BuildingAction, buildingId: EntityId): void {
    if (this.game.getMoney() < action.cost) {
      console.log('❌ Not enough money!');
      return;
    }
    
    if (action.action === 'train') {
      // Train unit directly
      this.network.trainUnit(buildingId, action.type);
      console.log(`🎓 Training ${action.label}...`);
    } else if (action.action === 'build') {
      // Enter build mode
      this.enterBuildMode(action.type, action.cost);
    }
  }

  private enterBuildMode(type: EntityType, cost: number): void {
    this.buildMode = { type, cost };
    this.hideBuildingPanel();
    
    const indicator = document.getElementById('build-mode-indicator');
    if (indicator) {
      indicator.textContent = `BUILD MODE: Place ${type} - Click to place, ESC to cancel`;
      indicator.classList.add('visible');
    }
    
    console.log(`🏗️ Build mode: ${type}`);
  }

  private exitBuildMode(): void {
    this.buildMode = null;
    
    const indicator = document.getElementById('build-mode-indicator');
    if (indicator) {
      indicator.classList.remove('visible');
    }
  }

  private canBuildAt(gridPos: GridPos, buildingType: EntityType): boolean {
    const isTilePlacement = buildingType === 'tile';
    const playerId = this.game.getPlayerId();
    let isConnected = false;
    let tilesOwned = 0;

    const type = buildingType.toUpperCase() as keyof typeof GAME_CONSTANTS;
    const config = GAME_CONSTANTS[type] as any;
    const width = (config && config.width) ? config.width : 1;
    const height = (config && config.height) ? config.height : 1;

    if (gridPos.x < 0 || gridPos.y < 0) return false;

    // Check all tiles in the footprint
    for (let dx = 0; dx < width; dx++) {
      for (let dy = 0; dy < height; dy++) {
        const checkTile = { x: gridPos.x + dx, y: gridPos.y + dy };
        
        // Check for resources
        for (const resource of this.game.getResources()) {
          if (resource.tile.x === checkTile.x && resource.tile.y === checkTile.y) return false;
        }

        let foundOwnedTile = false;
        for (const building of this.game.getBuildings()) {
          if (building.tile.x === checkTile.x && building.tile.y === checkTile.y) {
            if (!isTilePlacement) {
              // Placing a building: must be on tiles owned by player
              if (building.type === 'tile' && building.ownerId === playerId) {
                foundOwnedTile = true;
              } else {
                return false;
              }
            } else {
              // Placing a tile: cannot place on existing building
              return false;
            }
          }

          // Check connectivity for tile placement
          if (isTilePlacement && building.ownerId === playerId) {
            const bWidth = building.width || 1;
            const bHeight = building.height || 1;
            for (let bdx = 0; bdx < bWidth; bdx++) {
              for (let bdy = 0; bdy < bHeight; bdy++) {
                const bx = building.tile.x + bdx;
                const by = building.tile.y + bdy;
                const dxDist = Math.abs(bx - checkTile.x);
                const dyDist = Math.abs(by - checkTile.y);
                if (dxDist <= 1 && dyDist <= 1) {
                  isConnected = true;
                }
              }
            }
          }
        }

        if (foundOwnedTile) tilesOwned++;
      }
    }

    if (!isTilePlacement && tilesOwned !== width * height) {
      return false;
    }

    if (isTilePlacement && !isConnected) {
      return false;
    }

    return true;
  }

  private handleBuildPlacement(gridPos: GridPos): void {
    if (!this.buildMode) return;

    if (!this.canBuildAt(gridPos, this.buildMode.type)) {
      console.log(`❌ Cannot build ${this.buildMode.type} at (${gridPos.x}, ${gridPos.y})`);
      // Maybe flash a message to user here
      return; // Do not exit build mode, let them try again
    }

    this.network.buildStructure(this.buildMode.type, gridPos);
    console.log(`🏗️ Building ${this.buildMode.type} at (${gridPos.x}, ${gridPos.y})`);

    this.exitBuildMode();
  }

  private handleDragSelection(x1: number, y1: number, x2: number, y2: number): void {
    // Hide building panel when drag selecting
    this.hideBuildingPanel();
    this.selectedBuildingId = null;
    this.selectedBuildingType = null;
    
    // For now, implement simple box selection
    this.selectedUnitIds.clear();
    
    const minX = Math.min(x1, x2);
    const maxX = Math.max(x1, x2);
    const minY = Math.min(y1, y2);
    const maxY = Math.max(y1, y2);
    
    // Sample grid positions within the selection box
    for (let sx = minX; sx <= maxX; sx += 20) {
      for (let sy = minY; sy <= maxY; sy += 20) {
        const gridPos = this.renderer.screenToGrid(sx, sy);
        if (gridPos) {
          const entityId = this.renderer.getEntityAtGrid(gridPos);
          if (entityId && this.game.isOwnUnit(entityId)) {
            this.selectedUnitIds.add(entityId);
          }
        }
      }
    }
    
    this.updateSelectionUI();
  }

  private handleMoveCommand(target: GridPos): void {
    const unitIds = Array.from(this.selectedUnitIds);
    if (unitIds.length > 0) {
      this.network.moveUnits(unitIds, target);
      console.log(`🚶 Moving ${unitIds.length} units to (${target.x}, ${target.y})`);
    }
  }

  private handleAttackCommand(targetId: EntityId): void {
    const unitIds = Array.from(this.selectedUnitIds);
    // Filter out harvesters - they can't attack
    const attackableUnits = unitIds.filter(id => {
      const unit = this.game.getUnit(id);
      return unit && unit.type !== 'harvester';
    });
    
    if (attackableUnits.length > 0) {
      this.network.attackTarget(attackableUnits, targetId);
      console.log(`⚔️ Attacking target ${targetId} with ${attackableUnits.length} units`);
    }
  }

  private handleKeyPress(e: KeyboardEvent): void {
    switch (e.key.toLowerCase()) {
      case 'x':
        // Stop selected units
        if (this.selectedUnitIds.size > 0) {
          this.network.stopUnits(Array.from(this.selectedUnitIds));
          console.log('🛑 Stopping units');
        }
        break;
        
      case 'escape':
        // Cancel harvest dialog first, then build mode, then deselect
        if (this.pendingHarvest) {
          this.hideHarvestDialog();
        } else if (this.buildMode) {
          this.exitBuildMode();
          console.log('🚫 Build mode cancelled');
        } else {
          this.selectedUnitIds.clear();
          this.hideBuildingPanel();
          this.selectedBuildingId = null;
          this.selectedBuildingType = null;
          this.updateSelectionUI();
        }
        break;
    }
  }

  private updateSelectionUI(): void {
    // Update renderer selection visuals
    this.renderer.setSelection(Array.from(this.selectedUnitIds));
    
    const selectionInfo = document.getElementById('selection-info');
    if (selectionInfo) {
      if (this.selectedBuildingId && this.selectedBuildingType) {
        const typeNames: Record<string, string> = {
          base: 'Base',
          barracks: 'Barracks',
          factory: 'Factory',
        };
        selectionInfo.textContent = `Selected: ${typeNames[this.selectedBuildingType] || this.selectedBuildingType}`;
        this.hideUnitInfoPanel();
      } else if (this.selectedUnitIds.size > 0) {
        selectionInfo.textContent = `Selected: ${this.selectedUnitIds.size} unit${this.selectedUnitIds.size > 1 ? 's' : ''}`;
        this.updateUnitInfoPanel();
      } else {
        selectionInfo.textContent = 'No selection';
        this.hideUnitInfoPanel();
      }
    }
  }

  private updateUnitInfoPanel(): void {
    const panel = document.getElementById('unit-info-panel');
    if (!panel) return;

    const selectedIds = Array.from(this.selectedUnitIds);
    if (selectedIds.length === 0) {
      this.hideUnitInfoPanel();
      return;
    }

    // Get the first selected unit for display
    const unit = this.game.getUnit(selectedIds[0]);
    if (!unit) {
      this.hideUnitInfoPanel();
      return;
    }

    // Update unit icon and name
    const iconEl = document.getElementById('unit-icon');
    const nameEl = document.getElementById('unit-name');
    
    const unitInfo: Record<string, { icon: string; name: string }> = {
      soldier: { icon: '🎖️', name: 'Soldier' },
      tank: { icon: '🛡️', name: 'Tank' },
      harvester: { icon: '🚜', name: 'Harvester' },
    };
    
    const info = unitInfo[unit.type] || { icon: '❓', name: unit.type };
    if (iconEl) iconEl.textContent = info.icon;
    if (nameEl) {
      nameEl.textContent = selectedIds.length > 1 
        ? `${info.name} (+${selectedIds.length - 1} more)` 
        : info.name;
    }

    // Update health bar
    const healthFill = document.getElementById('unit-health-fill') as HTMLElement;
    const healthText = document.getElementById('unit-health-text');
    const healthPercent = (unit.health / unit.maxHealth) * 100;
    
    if (healthFill) {
      healthFill.style.width = `${healthPercent}%`;
      healthFill.classList.remove('low', 'medium');
      if (healthPercent <= 25) {
        healthFill.classList.add('low');
      } else if (healthPercent <= 50) {
        healthFill.classList.add('medium');
      }
    }
    if (healthText) {
      healthText.textContent = `${Math.ceil(unit.health)}/${unit.maxHealth}`;
    }

    // Update stats based on unit type
    const statsContent = document.getElementById('unit-stats-content');
    if (statsContent) {
      statsContent.innerHTML = this.getUnitStatsHTML(unit);
    }

    panel.classList.add('visible');
  }

  private getUnitStatsHTML(unit: import('../shared/types').UnitState): string {
    let html = '';

    // Common stats
    html += `<div class="stat-row"><span class="stat-label">Vision</span><span class="stat-value">${unit.visionRadius} tiles</span></div>`;

    switch (unit.type) {
      case 'soldier':
        html += `<div class="stat-row"><span class="stat-label">Damage</span><span class="stat-value damage">${GAME_CONSTANTS.SOLDIER.damage}</span></div>`;
        html += `<div class="stat-row"><span class="stat-label">Range</span><span class="stat-value">${GAME_CONSTANTS.SOLDIER.range} tiles</span></div>`;
        html += `<div class="stat-row"><span class="stat-label">Speed</span><span class="stat-value speed">${GAME_CONSTANTS.SOLDIER.speed} t/s</span></div>`;
        break;
        
      case 'tank':
        html += `<div class="stat-row"><span class="stat-label">Damage</span><span class="stat-value damage">${GAME_CONSTANTS.TANK.damage}</span></div>`;
        html += `<div class="stat-row"><span class="stat-label">Range</span><span class="stat-value">${GAME_CONSTANTS.TANK.range} tiles</span></div>`;
        html += `<div class="stat-row"><span class="stat-label">Speed</span><span class="stat-value speed">${GAME_CONSTANTS.TANK.speed} t/s</span></div>`;
        break;
        
      case 'harvester':
        const harvState = unit.harvesterState;
        const carrying = harvState?.carryingAmount || 0;
        const capacity = GAME_CONSTANTS.HARVESTER.capacity;
        const cargoPercent = (carrying / capacity) * 100;
        
        html += `<div class="stat-row"><span class="stat-label">Capacity</span><span class="stat-value gold">${capacity} gold</span></div>`;
        html += `<div class="stat-row"><span class="stat-label">Speed</span><span class="stat-value speed">${GAME_CONSTANTS.HARVESTER.speed} t/s</span></div>`;
        
        // Status
        let status = 'Idle';
        if (harvState?.isHarvesting) {
          if (harvState.returningToBase) {
            if (harvState.unloadStartTime) {
              status = '📦 Unloading...';
            } else {
              status = '🏠 Returning to base';
            }
          } else if (harvState.harvestStartTime) {
            status = '⛏️ Harvesting...';
          } else {
            status = '🚶 Moving to resource';
          }
        }
        html += `<div class="stat-row"><span class="stat-label">Status</span><span class="stat-value">${status}</span></div>`;
        
        // Cargo bar
        html += `
          <div class="cargo-bar">
            <div class="cargo-fill" style="width: ${cargoPercent}%"></div>
            <span class="cargo-text">Cargo: ${carrying}/${capacity}</span>
          </div>
        `;
        break;
    }

    return html;
  }

  private hideUnitInfoPanel(): void {
    const panel = document.getElementById('unit-info-panel');
    if (panel) {
      panel.classList.remove('visible');
    }
  }

  // Called from main to update button states based on money
  updateBuildingPanelState(): void {
    const actionsContainer = document.getElementById('building-actions');
    if (!actionsContainer || !this.selectedBuildingType || !this.selectedBuildingId) return;
    
    const actions = BUILDING_ACTIONS[this.selectedBuildingType] || [];
    const buttons = actionsContainer.querySelectorAll('.action-btn');
    
    buttons.forEach((btn, index) => {
      if (actions[index]) {
        (btn as HTMLButtonElement).disabled = this.game.getMoney() < actions[index].cost;
      }
    });

    const building = this.game.getBuilding(this.selectedBuildingId);
    const queueContainer = document.getElementById('building-production-queue');
    const queueList = document.getElementById('building-queue-list');
    const progressBarContainer = document.getElementById('building-progress-bar-container');
    const progressFill = document.getElementById('building-progress-fill');

    const constructionBar = document.getElementById('building-construction-bar');
    const constructionFill = document.getElementById('building-construction-fill');
    const constructionText = document.getElementById('building-construction-text');

    if (building && constructionBar && constructionFill && constructionText) {
      if (building.constructionStage !== undefined && building.constructionStage < 4 && building.constructionDuration > 0) {
        constructionBar.style.display = 'block';
        const progressPercent = Math.min(100, Math.max(0, (building.constructionTimer / building.constructionDuration) * 100));
        constructionFill.style.width = `${progressPercent}%`;
        constructionText.textContent = `${Math.floor(progressPercent)}% - Stage ${building.constructionStage}/4`;
      } else {
        constructionBar.style.display = 'none';
        constructionFill.style.width = '0%';
        constructionText.textContent = '';
      }
    }

    if (building && queueContainer && queueList && progressBarContainer && progressFill) {
      if (building.productionQueue && building.productionQueue.length > 0) {
        queueContainer.style.display = 'block';
        progressBarContainer.style.display = 'block';

        // Only recreate DOM if the queue length or contents changed
        const currentQueueState = building.productionQueue.join(',');
        if (queueList.getAttribute('data-last-queue') !== currentQueueState) {
          queueList.innerHTML = '';
          for (let i = 0; i < building.productionQueue.length; i++) {
            const uType = building.productionQueue[i];
            const iconMap: Record<string, string> = { soldier: '🎖️', tank: '🛡️', harvester: '🚜' };
            const el = document.createElement('div');
            el.style.background = i === 0 ? 'rgba(52, 152, 219, 0.4)' : 'rgba(0,0,0,0.5)';
            el.style.padding = '4px 8px';
            el.style.borderRadius = '4px';
            el.style.border = i === 0 ? '1px solid #3498db' : '1px solid rgba(255,255,255,0.2)';
            el.textContent = iconMap[uType] || '❓';
            queueList.appendChild(el);
          }
          queueList.setAttribute('data-last-queue', currentQueueState);
        }

        const activeUnitType = building.productionQueue[0];
        let totalTime = 5000;
        if (activeUnitType === 'soldier') totalTime = GAME_CONSTANTS.SOLDIER.trainTime;
        else if (activeUnitType === 'tank') totalTime = GAME_CONSTANTS.TANK.trainTime;
        else if (activeUnitType === 'harvester') totalTime = GAME_CONSTANTS.HARVESTER.trainTime;

        const progressPercent = Math.min(100, Math.max(0, (building.productionTimer / totalTime) * 100));
        progressFill.style.width = `${progressPercent}%`;
      } else {
        queueContainer.style.display = 'none';
        progressBarContainer.style.display = 'none';
        progressFill.style.width = '0%';
      }
    }
  }

  // Called from main to update unit info panel in real-time
  updateUnitInfoPanelState(): void {
    if (this.selectedUnitIds.size > 0) {
      this.updateUnitInfoPanel();
    }
  }

  getSelectedUnitIds(): EntityId[] {
    return Array.from(this.selectedUnitIds);
  }

  clearSelection(): void {
    this.selectedUnitIds.clear();
    this.hideBuildingPanel();
    this.selectedBuildingId = null;
    this.selectedBuildingType = null;
    this.updateSelectionUI();
  }
}
