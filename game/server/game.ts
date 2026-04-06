// ============================================
// RTS Multiplayer Game - Server Game Logic
// ============================================

import {
  type EntityId,
  type PlayerId,
  type GridPos,
  type EntityType,
  type UnitState,
  type BuildingState,
  type ResourceState,
  type PlayerState,
  type GameState,
  type VisibleGameState,
  type TileVisibility,
  type ServerMessage,
  GAME_CONSTANTS,
  generateEntityId,
  gridPosToKey,
  gridDistance,
} from '../shared/types';

export class Game {
  state: GameState;
  private playerCount = 0;
  private despawnQueue: EntityId[] = [];

  constructor() {
    this.state = {
      status: 'LOBBY',
      units: new Map(),
      buildings: new Map(),
      resources: new Map(),
      players: new Map(),
      mapSize: { width: 40, height: 30 },
    };
    this.generateResources();
  }

  private generateResources(): void {
    const numClusters = 6;
    const clusters: GridPos[] = [];
    const margin = 5;
    const minClusterDistance = 8;
    
    // Always place one cluster near center
    clusters.push({ x: 20, y: 15 });
    
    // Generate random clusters
    for (let i = 1; i < numClusters; i++) {
      let attempts = 0;
      let validPosition = false;
      let clusterPos: GridPos = { x: 0, y: 0 };
      
      while (!validPosition && attempts < 100) {
        clusterPos = {
          x: margin + Math.floor(Math.random() * (this.state.mapSize.width - margin * 2)),
          y: margin + Math.floor(Math.random() * (this.state.mapSize.height - margin * 2)),
        };
        
        // Check distance from other clusters
        validPosition = true;
        for (const existing of clusters) {
          const dist = Math.max(Math.abs(clusterPos.x - existing.x), Math.abs(clusterPos.y - existing.y));
          if (dist < minClusterDistance) {
            validPosition = false;
            break;
          }
        }
        attempts++;
      }
      
      if (validPosition) {
        clusters.push(clusterPos);
      }
    }
    
    for (const cluster of clusters) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const tile = { x: cluster.x + dx, y: cluster.y + dy };
          // Only add if within bounds
          if (tile.x >= 0 && tile.x < this.state.mapSize.width &&
              tile.y >= 0 && tile.y < this.state.mapSize.height) {
            const resource: ResourceState = {
              id: generateEntityId(),
              tile,
              amount: GAME_CONSTANTS.RESOURCE_PER_POINT,
              maxAmount: GAME_CONSTANTS.RESOURCE_PER_POINT,
              stage: 0,
            };
            this.state.resources.set(resource.id, resource);
          }
        }
      }
    }
  }

  addPlayer(playerId: PlayerId): void {
    const color = GAME_CONSTANTS.PLAYER_COLORS[this.playerCount % GAME_CONSTANTS.PLAYER_COLORS.length];
    this.playerCount++;

    const player: PlayerState = {
      id: playerId,
      money: GAME_CONSTANTS.STARTING_MONEY,
      color,
    };
    this.state.players.set(playerId, player);
    console.log(`👤 Player ${playerId} added to lobby`);
  }

  startGame(): void {
    if (this.state.status !== 'LOBBY') return;
    
    this.state.status = 'PLAYING';
    console.log('🚀 Game starting...');

    let index = 0;
    for (const [playerId, player] of this.state.players.entries()) {
      this.spawnPlayerBase(playerId, index);
      index++;
    }
  }

  spawnPlayerBase(playerId: PlayerId, index: number): void {
    const basePos = this.getSpawnPosition(index);

    if (!basePos) {
      console.log(`⚠️ Could not find base position for player ${playerId}`);
      return;
    }

    const baseWidth = GAME_CONSTANTS.BASE.width;
    const baseHeight = GAME_CONSTANTS.BASE.height;

    const base: BuildingState = {
      id: generateEntityId(),
      type: 'base',
      tile: basePos,
      width: baseWidth,
      height: baseHeight,
      ownerId: playerId,
      health: GAME_CONSTANTS.BASE.health,
      maxHealth: GAME_CONSTANTS.BASE.health,
      visionRadius: GAME_CONSTANTS.BASE.visionRadius,
      productionQueue: [],
      productionTimer: 0,
      constructionTimer: 0,
      constructionDuration: 0,
      constructionStage: 4,
    };
    this.state.buildings.set(base.id, base);

    // Create tiles underneath the base footprint
    for (let dx = 0; dx < baseWidth; dx++) {
      for (let dy = 0; dy < baseHeight; dy++) {
        const tx = basePos.x + dx;
        const ty = basePos.y + dy;

        if (tx >= 0 && tx < this.state.mapSize.width && ty >= 0 && ty < this.state.mapSize.height) {
          const tileBuilding: BuildingState = {
            id: generateEntityId(),
            type: 'tile',
            tile: { x: tx, y: ty },
            width: 1,
            height: 1,
            ownerId: playerId,
            health: GAME_CONSTANTS.TILE.health,
            maxHealth: GAME_CONSTANTS.TILE.health,
            visionRadius: GAME_CONSTANTS.TILE.visionRadius,
            productionQueue: [],
            productionTimer: 0,
            constructionTimer: 0,
            constructionDuration: 0,
            constructionStage: 4,
          };
          this.state.buildings.set(tileBuilding.id, tileBuilding);
        }
      }
    }

    // Spawn initial units using findFreeSpawnTile
    for (let i = 0; i < 3; i++) {
      const spawnTile = this.findFreeSpawnTile(base.tile, 'base');
      
      // Fallback: try to find any free tile around base
      const finalTile = spawnTile || this.findAnyFreeTileNear(base.tile);
      
      if (!finalTile) {
        console.log(`⚠️ Could not find spawn tile for player ${playerId}`);
        continue;
      }

      const soldier: UnitState = {
        id: generateEntityId(),
        type: 'soldier',
        tile: finalTile,
        moveProgress: 0,
        ownerId: playerId,
        health: GAME_CONSTANTS.SOLDIER.health,
        maxHealth: GAME_CONSTANTS.SOLDIER.health,
        visionRadius: GAME_CONSTANTS.SOLDIER.visionRadius,
      };
      this.state.units.set(soldier.id, soldier);
    }
  }

  // Find any free tile near a position (fallback)
  private findAnyFreeTileNear(tile: GridPos): GridPos | null {
    for (let r = 1; r <= 10; r++) {
      for (let dx = -r; dx <= r; dx++) {
        for (let dy = -r; dy <= r; dy++) {
          const t = { x: tile.x + dx, y: tile.y + dy };
          if (t.x >= 0 && t.x < this.state.mapSize.width &&
              t.y >= 0 && t.y < this.state.mapSize.height &&
              this.isTileFree(t)) {
            return t;
          }
        }
      }
    }
    return null;
  }

  // Find random base position far from resources and other bases
  private getSpawnPosition(index: number): GridPos {
    const margin = 3;
    const w = this.state.mapSize.width;
    const h = this.state.mapSize.height;
    
    const corners = [
      { x: margin, y: margin },
      { x: w - margin - 2, y: h - margin - 3 },
      { x: w - margin - 2, y: margin },
      { x: margin, y: h - margin - 3 }
    ];
    
    // Fallback to random if more than 4 players
    if (index < corners.length) {
      return corners[index];
    }
    
    return this.findRandomBasePosition() || { x: margin, y: margin };
  }

  private findRandomBasePosition(): GridPos | null {
    const margin = 3;
    const minDistFromResources = 5;
    const minDistFromBases = 12;
    const attempts = 200;
    
    for (let i = 0; i < attempts; i++) {
      const pos = {
        x: margin + Math.floor(Math.random() * (this.state.mapSize.width - margin * 2)),
        y: margin + Math.floor(Math.random() * (this.state.mapSize.height - margin * 2)),
      };
      
      // Check distance from resources
      let tooCloseToResource = false;
      for (const resource of this.state.resources.values()) {
        const dist = Math.max(Math.abs(pos.x - resource.tile.x), Math.abs(pos.y - resource.tile.y));
        if (dist < minDistFromResources) {
          tooCloseToResource = true;
          break;
        }
      }
      if (tooCloseToResource) continue;
      
      // Check distance from existing bases
      let tooCloseToBase = false;
      for (const building of this.state.buildings.values()) {
        if (building.type === 'base') {
          const dist = Math.max(Math.abs(pos.x - building.tile.x), Math.abs(pos.y - building.tile.y));
          if (dist < minDistFromBases) {
            tooCloseToBase = true;
            break;
          }
        }
      }
      if (tooCloseToBase) continue;
      
      return pos;
    }
    
    // Fallback: return any free tile
    return this.findAnyFreeTileNear({ x: 10, y: 10 });
  }

  removePlayer(playerId: PlayerId): void {
    this.state.players.delete(playerId);

    // Remove player's units
    for (const [id, unit] of this.state.units) {
      if (unit.ownerId === playerId) {
        this.state.units.delete(id);
      }
    }

    // Remove player's buildings
    for (const [id, building] of this.state.buildings) {
      if (building.ownerId === playerId) {
        this.state.buildings.delete(id);
      }
    }
  }

  moveUnits(playerId: PlayerId, unitIds: EntityId[], target: GridPos): void {
    // When moving multiple units, assign spread out destinations
    const validUnits: UnitState[] = [];
    
    for (const unitId of unitIds) {
      const unit = this.state.units.get(unitId);
      if (!unit) continue;
      if (unit.ownerId !== playerId) continue;
      // Clear attack state when given a move command
      if (unit.combatState) {
        unit.combatState.isAttacking = false;
        unit.combatState.attackTargetId = undefined;
        unit.combatState.attackTargetType = undefined;
      }
      validUnits.push(unit);
    }
    
    if (validUnits.length === 0) return;
    
    // Validate target is within map bounds
    if (target.x < 0 || target.x >= this.state.mapSize.width ||
        target.y < 0 || target.y >= this.state.mapSize.height) {
      return;
    }
    
    if (validUnits.length === 1) {
      // Single unit - just move to target
      validUnits[0].targetTile = { ...target };
    } else {
      // Multiple units - spread them out around the target in a formation
      const assignedTiles = new Set<string>();
      
      // Generate positions in spiral pattern around target
      const positions = this.generateFormationPositions(target, validUnits.length);
      
      for (let i = 0; i < validUnits.length; i++) {
        const unit = validUnits[i];
        const pos = positions[i];
        unit.targetTile = { ...pos };
        assignedTiles.add(`${pos.x},${pos.y}`);
      }
    }
  }

  // Generate formation positions around a center point
  private generateFormationPositions(center: GridPos, count: number): GridPos[] {
    const positions: GridPos[] = [];
    const usedTiles = new Set<string>();
    
    // Start with the center
    positions.push({ ...center });
    usedTiles.add(`${center.x},${center.y}`);
    
    // Spiral outward
    let radius = 1;
    while (positions.length < count) {
      // Go around the perimeter at this radius
      for (let dx = -radius; dx <= radius && positions.length < count; dx++) {
        for (let dy = -radius; dy <= radius && positions.length < count; dy++) {
          // Only consider the perimeter (not inside)
          if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
          
          const pos = { x: center.x + dx, y: center.y + dy };
          const key = `${pos.x},${pos.y}`;
          
          // Check bounds and not already used
          if (pos.x >= 0 && pos.x < this.state.mapSize.width &&
              pos.y >= 0 && pos.y < this.state.mapSize.height &&
              !usedTiles.has(key)) {
            positions.push(pos);
            usedTiles.add(key);
          }
        }
      }
      radius++;
      
      // Safety limit
      if (radius > 10) break;
    }
    
    return positions;
  }

  // Command units to attack a target (unit or building)
  attackTarget(playerId: PlayerId, unitIds: EntityId[], targetId: EntityId): void {
    const targetUnit = this.state.units.get(targetId);
    const targetBuilding = this.state.buildings.get(targetId);
    
    if (!targetUnit && (!targetBuilding || targetBuilding.type === 'tile')) return;
    
    // Can't attack invulnerable bases
    if (targetBuilding && targetBuilding.type === 'base' && this.isBaseInvulnerable(targetBuilding.ownerId)) return;
    
    const targetType: 'unit' | 'building' = targetUnit ? 'unit' : 'building';
    const targetOwnerId = targetUnit ? targetUnit.ownerId : targetBuilding!.ownerId;
    
    // Can't attack own stuff
    if (targetOwnerId === playerId) return;
    
    for (const unitId of unitIds) {
      const unit = this.state.units.get(unitId);
      if (!unit) continue;
      if (unit.ownerId !== playerId) continue;
      // Harvesters can't attack
      if (unit.type === 'harvester') continue;
      
      // Set combat state
      unit.combatState = {
        attackTargetId: targetId,
        attackTargetType: targetType,
        isAttacking: true,
        lastAttackTick: unit.combatState?.lastAttackTick,
      };
      
      // Get target position to move toward if out of range
      const targetTile = targetUnit ? targetUnit.tile : targetBuilding!.tile;
      const dist = gridDistance(unit.tile, targetTile);
      const range = this.getUnitRange(unit.type);
      
      if (dist > range) {
        // Move toward target
        unit.targetTile = { ...targetTile };
      } else {
        // Already in range, stop moving
        unit.targetTile = undefined;
        unit.moveProgress = 0;
      }
    }
  }

  private getUnitRange(type: EntityType): number {
    switch (type) {
      case 'soldier': return GAME_CONSTANTS.SOLDIER.range;
      case 'tank': return GAME_CONSTANTS.TANK.range;
      default: return 0;
    }
  }

  private getUnitDamage(type: EntityType): number {
    switch (type) {
      case 'soldier': return GAME_CONSTANTS.SOLDIER.damage;
      case 'tank': return GAME_CONSTANTS.TANK.damage;
      default: return 0;
    }
  }

  private getUnitAttackCooldown(type: EntityType): number {
    switch (type) {
      case 'soldier': return GAME_CONSTANTS.SOLDIER.attackCooldown;
      case 'tank': return GAME_CONSTANTS.TANK.attackCooldown;
      default: return 1000;
    }
  }

  buildStructure(playerId: PlayerId, buildingType: EntityType, tile: GridPos): boolean {
    const player = this.state.players.get(playerId);
    if (!player) return false;

    // Check costs
    let cost = 0;
    let health = 0;
    let visionRadius = 4;
    let constructionDuration = 0;
    let isTilePlacement = buildingType === 'tile';

    switch (buildingType) {
      case 'barracks':
        cost = GAME_CONSTANTS.BARRACKS.cost;
        health = GAME_CONSTANTS.BARRACKS.health;
        visionRadius = GAME_CONSTANTS.BARRACKS.visionRadius;
        constructionDuration = GAME_CONSTANTS.BARRACKS.constructionTime;
        break;
      case 'factory':
        cost = GAME_CONSTANTS.FACTORY.cost;
        health = GAME_CONSTANTS.FACTORY.health;
        visionRadius = GAME_CONSTANTS.FACTORY.visionRadius;
        constructionDuration = GAME_CONSTANTS.FACTORY.constructionTime;
        break;
      case 'turret':
        cost = GAME_CONSTANTS.TURRET.cost;
        health = GAME_CONSTANTS.TURRET.health;
        visionRadius = GAME_CONSTANTS.TURRET.visionRadius;
        constructionDuration = GAME_CONSTANTS.TURRET.constructionTime;
        break;
      case 'tile':
        cost = GAME_CONSTANTS.TILE.cost;
        health = GAME_CONSTANTS.TILE.health;
        visionRadius = GAME_CONSTANTS.TILE.visionRadius;
        constructionDuration = GAME_CONSTANTS.TILE.constructionTime;
        break;
      default:
        return false;
    }

    // Get building footprint dimensions
    let width = 1, height = 1;
    if (buildingType === 'barracks') {
      width = GAME_CONSTANTS.BARRACKS.width;
      height = GAME_CONSTANTS.BARRACKS.height;
    } else if (buildingType === 'factory') {
      width = GAME_CONSTANTS.FACTORY.width;
      height = GAME_CONSTANTS.FACTORY.height;
    } else if (buildingType === 'turret') {
      width = GAME_CONSTANTS.TURRET.width;
      height = GAME_CONSTANTS.TURRET.height;
    } else if (buildingType === 'tile') {
      width = GAME_CONSTANTS.TILE.width;
      height = GAME_CONSTANTS.TILE.height;
    }

    if (player.money < cost) return false;

    // Check map bounds - also need to check footprint fits in bounds
    const footprintEndX = tile.x + width;
    const footprintEndY = tile.y + height;
    if (tile.x < 0 || footprintEndX > this.state.mapSize.width ||
        tile.y < 0 || footprintEndY > this.state.mapSize.height) {
      return false;
    }

    // Check for resources - check all tiles in footprint
    for (let dx = 0; dx < width; dx++) {
      for (let dy = 0; dy < height; dy++) {
        const checkTile = { x: tile.x + dx, y: tile.y + dy };
        for (const resource of this.state.resources.values()) {
          if (resource.tile.x === checkTile.x && resource.tile.y === checkTile.y) return false;
        }
      }
    }

    // Connectivity and collision check - check all tiles in footprint
    let isConnected = false;
    let tilesOnOwned: EntityId[] = [];

    for (let dx = 0; dx < width; dx++) {
      for (let dy = 0; dy < height; dy++) {
        const checkTile = { x: tile.x + dx, y: tile.y + dy };
        
        for (const building of this.state.buildings.values()) {
          // Check if this tile is occupied by any building (considering building footprint)
          const bWidth = building.width || 1;
          const bHeight = building.height || 1;
          const isOccupied = 
            checkTile.x >= building.tile.x && checkTile.x < building.tile.x + bWidth &&
            checkTile.y >= building.tile.y && checkTile.y < building.tile.y + bHeight;
          
          if (isOccupied) {
            if (!isTilePlacement) {
              // Placing a regular building: Must be on a tile owned by player
              if (building.type === 'tile' && building.ownerId === playerId) {
                // Avoid duplicates if multiple tiles of footprint overlap same tile
                if (!tilesOnOwned.includes(building.id)) {
                  tilesOnOwned.push(building.id);
                }
              } else {
                return false; // Occupied by something else
              }
            } else {
              // Placing a tile: Cannot place on existing building
              return false;
            }
          }
          
          // Check connectivity for tile placement
          if (isTilePlacement && building.ownerId === playerId) {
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
      }
    }

    if (!isTilePlacement) {
      // For non-tile buildings, all footprint tiles must be on owned tiles
      if (tilesOnOwned.length !== width * height) {
        console.log('Must build on all tiles owned by player');
        return false;
      }
      // Remove all the tiles in the footprint
      for (const tileId of tilesOnOwned) {
        this.state.buildings.delete(tileId);
        this.broadcastDespawn(tileId);
      }
    } else {
      if (!isConnected) {
        console.log('Tile must be connected to existing base or tiles');
        return false;
      }
    }

    // Deduct cost and create building
    player.money -= cost;

    const building: BuildingState = {
      id: generateEntityId(),
      type: buildingType,
      tile,
      width,
      height,
      ownerId: playerId,
      health,
      maxHealth: health,
      visionRadius,
      productionQueue: [],
      productionTimer: 0,
      constructionTimer: 0,
      constructionDuration,
      constructionStage: constructionDuration === 0 ? 4 : 0,
    };
    this.state.buildings.set(building.id, building);

    console.log(`🏗️ Started construction of ${buildingType} at (${tile.x}, ${tile.y}) - Duration: ${constructionDuration}ms`);

    return true;
  }

  trainUnit(playerId: PlayerId, buildingId: EntityId, unitType: EntityType): boolean {
    const player = this.state.players.get(playerId);
    const building = this.state.buildings.get(buildingId);

    if (!player || !building) return false;
    if (building.ownerId !== playerId) return false;
    if (building.constructionStage < 4) return false;

    let cost = 0;
    let health = 0;
    let visionRadius = 5;

    if (unitType === 'soldier' && building.type === 'barracks') {
      cost = GAME_CONSTANTS.SOLDIER.cost;
      health = GAME_CONSTANTS.SOLDIER.health;
      visionRadius = GAME_CONSTANTS.SOLDIER.visionRadius;
    } else if (unitType === 'tank' && building.type === 'factory') {
      cost = GAME_CONSTANTS.TANK.cost;
      health = GAME_CONSTANTS.TANK.health;
      visionRadius = GAME_CONSTANTS.TANK.visionRadius;
    } else if (unitType === 'harvester' && building.type === 'base') {
      cost = GAME_CONSTANTS.HARVESTER.cost;
      health = GAME_CONSTANTS.HARVESTER.health;
      visionRadius = GAME_CONSTANTS.HARVESTER.visionRadius;
    } else {
      return false;
    }

    if (player.money < cost) return false;

    // Add limit to production queue
    if (building.productionQueue.length >= 5) return false;

    player.money -= cost;
    building.productionQueue.push(unitType);

    return true;
  }

  startHarvesting(playerId: PlayerId, harvesterId: EntityId, resourceId: EntityId): boolean {
    const unit = this.state.units.get(harvesterId);
    const resource = this.state.resources.get(resourceId);
    
    if (!unit || !resource) return false;
    if (unit.ownerId !== playerId) return false;
    if (unit.type !== 'harvester') return false;
    
    // Find the player's base
    let baseId: EntityId | undefined;
    for (const building of this.state.buildings.values()) {
      if (building.ownerId === playerId && building.type === 'base') {
        baseId = building.id;
        break;
      }
    }
    
    if (!baseId) {
      console.log('❌ No base found for player');
      return false;
    }
    
    // Initialize or update harvester state
    unit.harvesterState = {
      isHarvesting: true,
      targetResourceId: resourceId,
      targetResourceTile: { ...resource.tile },
      carryingAmount: unit.harvesterState?.carryingAmount || 0,
      returningToBase: false,
      baseId,
    };
    
    // Set target to move to resource
    unit.targetTile = { ...resource.tile };
    
    console.log(`🚜 Harvester ${harvesterId} assigned to resource ${resourceId}`);
    return true;
  }

  private findFreeSpawnTile(buildingTile: GridPos, buildingType: EntityType): GridPos | null {
    // Building sizes (radius from center)
    const buildingSize = buildingType === 'base' ? 2 : buildingType === 'factory' ? 1 : 1;
    
    // Check tiles around the building in a spiral pattern
    const offsets: GridPos[] = [];
    
    // Generate offsets starting from right side, going clockwise
    for (let dist = buildingSize; dist <= buildingSize + 2; dist++) {
      // Right side
      for (let dy = -dist; dy <= dist; dy++) {
        offsets.push({ x: dist, y: dy });
      }
      // Bottom side
      for (let dx = dist - 1; dx >= -dist; dx--) {
        offsets.push({ x: dx, y: dist });
      }
      // Left side
      for (let dy = dist - 1; dy >= -dist; dy--) {
        offsets.push({ x: -dist, y: dy });
      }
      // Top side
      for (let dx = -dist + 1; dx < dist; dx++) {
        offsets.push({ x: dx, y: -dist });
      }
    }
    
    for (const offset of offsets) {
      const tile: GridPos = {
        x: buildingTile.x + offset.x,
        y: buildingTile.y + offset.y,
      };
      
      // Check bounds first
      if (tile.x < 0 || tile.x >= this.state.mapSize.width ||
          tile.y < 0 || tile.y >= this.state.mapSize.height) {
        continue;
      }
      
      if (this.isTileFree(tile)) {
        return tile;
      }
    }
    
    return null;
  }

  private isTileFree(tile: GridPos): boolean {
    // Check bounds
    if (tile.x < 0 || tile.x >= this.state.mapSize.width ||
        tile.y < 0 || tile.y >= this.state.mapSize.height) {
      return false;
    }
    
    // Check for units
    for (const unit of this.state.units.values()) {
      if (unit.tile.x === tile.x && unit.tile.y === tile.y) {
        return false;
      }
    }
    
    // Check for buildings (considering their size using width/height)
    for (const building of this.state.buildings.values()) {
      if (building.type === 'tile') continue;
      const width = building.width || 1;
      const height = building.height || 1;
      
      if (tile.x >= building.tile.x && tile.x < building.tile.x + width &&
          tile.y >= building.tile.y && tile.y < building.tile.y + height) {
        return false;
      }
    }
    
    // Check for resources
    for (const resource of this.state.resources.values()) {
      if (resource.tile.x === tile.x && resource.tile.y === tile.y) {
        return false;
      }
    }
    
    return true;
  }

  // Check if a tile is occupied by another unit (excluding the given unit)
  private isTileOccupiedByUnit(tile: GridPos, excludeUnitId: EntityId): boolean {
    for (const unit of this.state.units.values()) {
      if (unit.id === excludeUnitId) continue;
      if (unit.tile.x === tile.x && unit.tile.y === tile.y) {
        return true;
      }
    }
    return false;
  }

  // Find nearest free tile around a position
  private findNearestFreeTile(center: GridPos, excludeUnitId: EntityId): GridPos | null {
    // Search in expanding squares around center
    for (let radius = 1; radius <= 5; radius++) {
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
          // Only check perimeter at this radius
          if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
          
          const tile = { x: center.x + dx, y: center.y + dy };
          
          // Check bounds
          if (tile.x < 0 || tile.x >= this.state.mapSize.width ||
              tile.y < 0 || tile.y >= this.state.mapSize.height) {
            continue;
          }
          
          // Check if free from units and buildings
          if (!this.isTileOccupiedByUnit(tile, excludeUnitId) && 
              !this.isTileOccupiedByBuilding(tile)) {
            return tile;
          }
        }
      }
    }
    return null;
  }

  // Check if a tile is occupied by a building
  private isTileOccupiedByBuilding(tile: GridPos): boolean {
    for (const building of this.state.buildings.values()) {
      if (building.type === 'tile') continue;
      const width = building.width || 1;
      const height = building.height || 1;
      
      if (tile.x >= building.tile.x && tile.x < building.tile.x + width &&
          tile.y >= building.tile.y && tile.y < building.tile.y + height) {
        return true;
      }
    }
    return false;
  }

  tick(): void {
    // Update passive income
    for (const player of this.state.players.values()) {
      // Income per tick: (5 per minute) / (20 ticks * 60 seconds)
      player.money += GAME_CONSTANTS.PASSIVE_INCOME / (GAME_CONSTANTS.TICK_RATE * 60);
    }

    this.processProduction();

    this.processConstruction();

    const tickSeconds = GAME_CONSTANTS.TICK_MS / 1000; // 0.05 seconds per tick
    
    for (const unit of this.state.units.values()) {
      if (!unit.targetTile) continue;

      const { tile, targetTile } = unit;
      
      // Get unit speed (tiles per second)
      let speed: number;
      switch (unit.type) {
        case 'soldier': speed = GAME_CONSTANTS.SOLDIER.speed; break;
        case 'tank': speed = GAME_CONSTANTS.TANK.speed; break;
        case 'harvester': speed = GAME_CONSTANTS.HARVESTER.speed; break;
        default: speed = 1;
      }
      
      // Calculate direction to target
      const dx = Math.sign(targetTile.x - tile.x);
      const dy = Math.sign(targetTile.y - tile.y);
      
      // Diagonal movement takes longer (sqrt(2) distance)
      const isDiagonal = dx !== 0 && dy !== 0;
      const tileCost = isDiagonal ? 1.414 : 1; // sqrt(2) ≈ 1.414
      
      // Calculate movement this tick
      const moveAmount = speed * tickSeconds; // tiles to move this tick
      unit.moveProgress += moveAmount;
      
      // Move to next tile when progress >= tileCost
      while (unit.moveProgress >= tileCost && (tile.x !== targetTile.x || tile.y !== targetTile.y)) {
        unit.moveProgress -= tileCost;
        
        // Recalculate direction (might change after each step)
        const stepDx = Math.sign(targetTile.x - tile.x);
        const stepDy = Math.sign(targetTile.y - tile.y);
        
        // Move diagonally if both dx and dy are non-zero, otherwise move straight
        if (stepDx !== 0) tile.x += stepDx;
        if (stepDy !== 0) tile.y += stepDy;
      }

      // Check if reached target
      if (tile.x === targetTile.x && tile.y === targetTile.y) {
        // Check if target tile is occupied by another unit
        if (this.isTileOccupiedByUnit(tile, unit.id)) {
          // Find nearest free tile
          const freeTile = this.findNearestFreeTile(tile, unit.id);
          if (freeTile) {
            unit.targetTile = freeTile;
          } else {
            // No free tile found, just stop
            unit.targetTile = undefined;
            unit.moveProgress = 0;
          }
        } else {
          // Tile is free, stop here
          unit.targetTile = undefined;
          unit.moveProgress = 0;
        }
      }
    }

    // Process harvesters
    this.processHarvesters();

    // Process combat - attacks, damage, death
    this.processCombat();
  }

  private processProduction(): void {
    for (const building of this.state.buildings.values()) {
      if (building.productionQueue.length === 0) continue;

      building.productionTimer += GAME_CONSTANTS.TICK_MS;
      const unitType = building.productionQueue[0];

      let trainTime = 5000;
      let health = 100;
      let visionRadius = 5;

      switch (unitType) {
        case 'soldier':
          trainTime = GAME_CONSTANTS.SOLDIER.trainTime;
          health = GAME_CONSTANTS.SOLDIER.health;
          visionRadius = GAME_CONSTANTS.SOLDIER.visionRadius;
          break;
        case 'tank':
          trainTime = GAME_CONSTANTS.TANK.trainTime;
          health = GAME_CONSTANTS.TANK.health;
          visionRadius = GAME_CONSTANTS.TANK.visionRadius;
          break;
        case 'harvester':
          trainTime = GAME_CONSTANTS.HARVESTER.trainTime;
          health = GAME_CONSTANTS.HARVESTER.health;
          visionRadius = GAME_CONSTANTS.HARVESTER.visionRadius;
          break;
      }

      if (building.productionTimer >= trainTime) {
        const spawnTile = this.findFreeSpawnTile(building.tile, building.type);

        // Wait if there's no space, but don't cancel production
        if (spawnTile) {
          const unit: UnitState = {
            id: generateEntityId(),
            type: unitType,
            tile: spawnTile,
            moveProgress: 0,
            ownerId: building.ownerId,
            health,
            maxHealth: health,
            visionRadius,
            ...(unitType === 'harvester' ? {
              harvesterState: {
                isHarvesting: false,
                carryingAmount: 0,
                returningToBase: false,
              }
            } : {}),
          };
          this.state.units.set(unit.id, unit);

          building.productionQueue.shift();
          building.productionTimer = 0;
          console.log(`🏭 ${unitType} trained at ${building.type} (${building.id})`);
        }
      }
    }
  }

  private processConstruction(): void {
    const completedBuildings: EntityId[] = [];

    for (const building of this.state.buildings.values()) {
      if (building.constructionStage >= 4) continue;
      if (building.constructionDuration === 0) continue;

      building.constructionTimer += GAME_CONSTANTS.TICK_MS;

      const stageDuration = building.constructionDuration / 4;
      const newStage = Math.min(4, Math.floor(building.constructionTimer / stageDuration));

      if (newStage !== building.constructionStage) {
        building.constructionStage = newStage;
        console.log(`🏗️ ${building.type} at stage ${building.constructionStage}/4`);
      }

      if (building.constructionStage >= 4) {
        completedBuildings.push(building.id);
        console.log(`✅ ${building.type} construction complete!`);
      }
    }
  }

  private processHarvesters(): void {
    const now = Date.now();
    
    for (const unit of this.state.units.values()) {
      if (unit.type !== 'harvester' || !unit.harvesterState?.isHarvesting) continue;
      
      const harvState = unit.harvesterState;
      
      // If returning to base
      if (harvState.returningToBase) {
        const base = this.state.buildings.get(harvState.baseId!);
        if (!base) {
        // Base destroyed, stop harvesting
        harvState.isHarvesting = false;
        continue;
      }
      
      // Check if at base unloading area
      const unloadTile = this.getBaseUnloadTile(base);
      const distToBase = gridDistance(unit.tile, unloadTile);
      if (distToBase <= 1) {
          // Start unloading if not already
          if (!harvState.unloadStartTime) {
            harvState.unloadStartTime = now;
            console.log(`📦 Harvester started unloading at base`);
          }
          
          // Check if unload complete
          const unloadDuration = now - harvState.unloadStartTime;
          if (unloadDuration >= GAME_CONSTANTS.HARVESTER.unloadTime) {
            // Unload complete - transfer resources to player
            const player = this.state.players.get(unit.ownerId);
            if (player) {
              player.money += harvState.carryingAmount;
              console.log(`💰 Harvester delivered ${harvState.carryingAmount} gold. Player now has ${Math.floor(player.money)}`);
            }
            
            harvState.carryingAmount = 0;
            harvState.returningToBase = false;
            harvState.unloadStartTime = undefined;
            
            // Check if target resource still exists
            const targetResource = this.state.resources.get(harvState.targetResourceId!);
            if (targetResource && targetResource.amount > 0) {
              // Go back to same resource
              unit.targetTile = { ...targetResource.tile };
            } else {
              // Resource depleted - look for another resource in the same cluster
              const nearbyResource = this.findNearbyResource(harvState.targetResourceTile!);
              if (nearbyResource) {
                // Found another resource in the cluster
                harvState.targetResourceId = nearbyResource.id;
                harvState.targetResourceTile = { ...nearbyResource.tile };
                unit.targetTile = { ...nearbyResource.tile };
                console.log(`🔄 Harvester switching to nearby resource at (${nearbyResource.tile.x}, ${nearbyResource.tile.y})`);
              } else {
                // No more resources in cluster - go idle outside the base
                harvState.isHarvesting = false;
                harvState.targetResourceId = undefined;
                harvState.targetResourceTile = undefined;
                
                // Find a spot outside the base to park
                const base = this.state.buildings.get(harvState.baseId!);
                if (base) {
                  const parkingSpot = this.findParkingSpotNearBase(base.tile, unit.id);
                  if (parkingSpot) {
                    unit.targetTile = parkingSpot;
                  }
                }
                console.log('⚠️ Cluster depleted. Harvester going idle.');
              }
            }
          }
        } else if (!unit.targetTile) {
          // Not at base and no target, navigate to base unload area
          unit.targetTile = this.getBaseUnloadTile(base);
        }
        continue;
      }
      
      // Moving to or at resource
      const resource = this.state.resources.get(harvState.targetResourceId!);
      if (!resource) {
        // Resource gone - look for another in the same cluster
        const nearbyResource = this.findNearbyResource(harvState.targetResourceTile!);
        if (nearbyResource) {
          // Found another resource in the cluster
          harvState.targetResourceId = nearbyResource.id;
          harvState.targetResourceTile = { ...nearbyResource.tile };
          unit.targetTile = { ...nearbyResource.tile };
          harvState.harvestStartTime = undefined;
          harvState.lastHarvestTick = undefined;
          console.log(`🔄 Harvester switching to nearby resource at (${nearbyResource.tile.x}, ${nearbyResource.tile.y})`);
        } else if (harvState.carryingAmount > 0) {
          // No more resources, but have cargo - return to base
          this.sendHarvesterToBase(unit);
        } else {
          // No cargo and no resources - go idle outside base
          harvState.isHarvesting = false;
          harvState.targetResourceId = undefined;
          harvState.targetResourceTile = undefined;
          
          const base = this.state.buildings.get(harvState.baseId!);
          if (base) {
            const parkingSpot = this.findParkingSpotNearBase(base.tile, unit.id);
            if (parkingSpot) {
              unit.targetTile = parkingSpot;
            }
          }
          console.log('⚠️ Cluster depleted. Harvester going idle.');
        }
        continue;
      }
      
      // Check if at resource (adjacent tile is fine)
      const distToResource = gridDistance(unit.tile, resource.tile);
      if (distToResource <= 1) {
        // At resource, start or continue harvesting
        if (!harvState.harvestStartTime) {
          harvState.harvestStartTime = now;
          harvState.lastHarvestTick = now;
          console.log(`🚜 Harvester started harvesting at resource`);
        }
        
        // Calculate time per unit (e.g., 10 seconds / 5 capacity = 2 seconds per unit)
        const timePerUnit = GAME_CONSTANTS.HARVESTER.harvestTime / GAME_CONSTANTS.HARVESTER.capacity;
        const timeSinceLastTick = now - (harvState.lastHarvestTick || now);
        
        // Harvest one unit at a time
        if (timeSinceLastTick >= timePerUnit && harvState.carryingAmount < GAME_CONSTANTS.HARVESTER.capacity && resource.amount > 0) {
          // Harvest 1 unit
          resource.amount -= 1;
          harvState.carryingAmount += 1;
          harvState.lastHarvestTick = now;
          
          // Update visual stage based on remaining amount
          const percentRemaining = resource.amount / resource.maxAmount;
          const newStage = percentRemaining > 0.75 ? 0 : percentRemaining > 0.5 ? 1 : percentRemaining > 0.25 ? 2 : 3;
          if (newStage !== resource.stage) {
            resource.stage = newStage;
          }
          
          console.log(`🚜 Harvested 1 gold. Carrying: ${harvState.carryingAmount}/${GAME_CONSTANTS.HARVESTER.capacity}. Resource remaining: ${resource.amount}`);
          
          // Remove depleted resource
          if (resource.amount <= 0) {
            this.state.resources.delete(resource.id);
            console.log(`⛏️ Resource depleted and removed`);
          }
        }
        
        // Check if fully loaded or resource depleted
        if (harvState.carryingAmount >= GAME_CONSTANTS.HARVESTER.capacity || resource.amount <= 0) {
          harvState.harvestStartTime = undefined;
          harvState.lastHarvestTick = undefined;
          
          // Return to base
          this.sendHarvesterToBase(unit);
        }
      } else if (!unit.targetTile) {
        // Not at resource and no movement target
        unit.targetTile = { ...resource.tile };
      }
    }
  }

  // Get the tile where harvesters should unload at the base (garage area)
  private getBaseUnloadTile(base: BuildingState): GridPos {
    // Base is 2x3, garage is at the front-right
    // Return tile at (base.tile.x + 1, base.tile.y + 1) - front of the garage
    return { x: base.tile.x + 1, y: base.tile.y + 1 };
  }

  private sendHarvesterToBase(unit: UnitState): void {
    if (!unit.harvesterState) return;
    
    const base = this.state.buildings.get(unit.harvesterState.baseId!);
    if (base) {
      unit.harvesterState.returningToBase = true;
      unit.targetTile = this.getBaseUnloadTile(base);
    } else {
      unit.harvesterState.isHarvesting = false;
    }
  }

  // Find a resource near a position (within same cluster - adjacent tiles only)
  private findNearbyResource(originalTile: GridPos): ResourceState | null {
    let closestResource: ResourceState | null = null;
    let closestDistance = Infinity;
    
    for (const resource of this.state.resources.values()) {
      if (resource.amount <= 0) continue;
      
      // Only check adjacent tiles (max 1 tile away = same 3x3 cluster)
      const dx = Math.abs(resource.tile.x - originalTile.x);
      const dy = Math.abs(resource.tile.y - originalTile.y);
      
      // Must be within 1 tile in both X and Y (same 3x3 cluster)
      if (dx <= 1 && dy <= 1) {
        const dist = dx + dy;
        if (dist < closestDistance) {
          closestDistance = dist;
          closestResource = resource;
        }
      }
    }
    
    return closestResource;
  }

  // Find a parking spot outside the base for idle harvesters (avoid the garage area)
  private findParkingSpotNearBase(baseTile: GridPos, excludeUnitId: EntityId): GridPos | null {
    // Base is 2x3, garage is at (baseTile.x + 1, baseTile.y + 1)
    const garageTile = { x: baseTile.x + 1, y: baseTile.y + 1 };
    
    // Start at distance 3 to avoid the garage and base footprint
    for (let radius = 3; radius <= 6; radius++) {
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dy = -radius; dy <= radius; dy++) {
          // Only check perimeter at this radius
          if (Math.abs(dx) !== radius && Math.abs(dy) !== radius) continue;
          
          const tile = { x: baseTile.x + dx, y: baseTile.y + dy };
          
          // Skip the garage tile
          if (tile.x === garageTile.x && tile.y === garageTile.y) continue;
          
          // Check bounds
          if (tile.x < 0 || tile.x >= this.state.mapSize.width ||
              tile.y < 0 || tile.y >= this.state.mapSize.height) {
            continue;
          }
          
          // Check if free from units and buildings
          if (!this.isTileOccupiedByUnit(tile, excludeUnitId) && 
              !this.isTileOccupiedByBuilding(tile)) {
            return tile;
          }
        }
      }
    }
    return null;
  }

  private broadcastDespawn(entityId: EntityId): void {
    this.despawnQueue.push(entityId);
  }

  getAndClearDespawnQueue(): EntityId[] {
    const ids = [...this.despawnQueue];
    this.despawnQueue = [];
    return ids;
  }

  private processCombat(): void {
    const now = Date.now();
    
    // First pass: process attacks from units with combat state
    for (const unit of this.state.units.values()) {
      if (!unit.combatState?.isAttacking) continue;
      
      const targetId = unit.combatState.attackTargetId;
      if (!targetId) continue;
      
      let targetUnit = this.state.units.get(targetId);
      let targetBuilding = this.state.buildings.get(targetId);
      
      if (!targetUnit && (!targetBuilding || targetBuilding.type === 'tile')) {
        unit.combatState.isAttacking = false;
        unit.combatState.attackTargetId = undefined;
        unit.combatState.attackTargetType = undefined;
        continue;
      }
      
      // Cancel attack if target is an invulnerable base
      if (targetBuilding && targetBuilding.type === 'base' && this.isBaseInvulnerable(targetBuilding.ownerId)) {
        unit.combatState.isAttacking = false;
        unit.combatState.attackTargetId = undefined;
        unit.combatState.attackTargetType = undefined;
        continue;
      }
      
      const targetTile = targetUnit ? targetUnit.tile : targetBuilding!.tile;
      const dist = gridDistance(unit.tile, targetTile);
      const range = this.getUnitRange(unit.type);
      
      if (dist > range) {
        unit.targetTile = { ...targetTile };
      } else {
        const cooldown = this.getUnitAttackCooldown(unit.type);
        const lastAttack = unit.combatState.lastAttackTick || 0;
        
        if (now - lastAttack >= cooldown) {
          const damage = this.getUnitDamage(unit.type);
          
          if (targetUnit) {
            targetUnit.health -= damage;
            console.log(`⚔️ ${unit.type} attacks ${targetUnit.type} for ${damage} damage. Target HP: ${targetUnit.health}`);
          } else if (targetBuilding) {
            if (targetBuilding.type === 'base' && this.isBaseInvulnerable(targetBuilding.ownerId)) {
              console.log(`🛡️ Base ${targetBuilding.id} is invulnerable (other buildings exist)`);
            } else {
              targetBuilding.health -= damage;
              console.log(`⚔️ ${unit.type} attacks ${targetBuilding.type} for ${damage} damage. Building HP: ${targetBuilding.health}`);
            }
          }
          
          unit.combatState.lastAttackTick = now;
        }
        
        unit.targetTile = undefined;
        unit.moveProgress = 0;
      }
    }
    
    // Second pass: remove dead units and buildings
    const deadUnitIds: EntityId[] = [];
    for (const [id, unit] of this.state.units) {
      if (unit.health <= 0) {
        deadUnitIds.push(id);
      }
    }
    for (const id of deadUnitIds) {
      console.log(`💀 Unit ${id} destroyed`);
      this.state.units.delete(id);
      this.broadcastDespawn(id);
    }
    
    const deadBuildingIds: EntityId[] = [];
    for (const [id, building] of this.state.buildings) {
      if (building.health <= 0) {
        deadBuildingIds.push(id);
      }
    }
    for (const id of deadBuildingIds) {
      const building = this.state.buildings.get(id);
      console.log(`💀 Building ${building?.type} (${id}) destroyed`);
      this.state.buildings.delete(id);
      this.broadcastDespawn(id);
      
      if (building?.type === 'base') {
        this.checkWinCondition(building.ownerId);
      }
    }
    
    // Third pass: turrets auto-attack nearby enemy units (not buildings)
    for (const building of this.state.buildings.values()) {
      if (building.type === 'turret' && building.constructionStage >= 4) {
        this.processTurretAttack(building, now);
      }
    }
  }

  private processTurretAttack(turret: BuildingState, now: number): void {
    const range = GAME_CONSTANTS.TURRET.range;
    const damage = GAME_CONSTANTS.TURRET.damage;
    const cooldown = GAME_CONSTANTS.TURRET.attackCooldown;
    
    // Find closest enemy unit in range
    let closestEnemy: UnitState | null = null;
    let closestDist = Infinity;
    
    for (const unit of this.state.units.values()) {
      if (unit.ownerId === turret.ownerId) continue;
      
      const dist = gridDistance(turret.tile, unit.tile);
      if (dist <= range && dist < closestDist) {
        closestDist = dist;
        closestEnemy = unit;
      }
    }
    
    if (!closestEnemy) return;
    
    // Check cooldown
    const lastAttack = turret.lastAttackTime || 0;
    if (now - lastAttack < cooldown) return;
    
    // Attack!
    closestEnemy.health -= damage;
    turret.lastAttackTime = now;
    console.log(`🔫 Turret attacks ${closestEnemy.type} for ${damage} damage. Target HP: ${closestEnemy.health}`);
    
    // Check if enemy died
    if (closestEnemy.health <= 0) {
      console.log(`💀 ${closestEnemy.type} destroyed by turret`);
      this.state.units.delete(closestEnemy.id);
      this.broadcastDespawn(closestEnemy.id);
    }
  }

  private isBaseInvulnerable(playerId: PlayerId): boolean {
    let nonBaseCount = 0;
    for (const building of this.state.buildings.values()) {
      if (building.ownerId === playerId && building.type !== 'base' && building.type !== 'tile') {
        nonBaseCount++;
      }
    }
    return nonBaseCount > 0;
  }

  private checkWinCondition(deadBaseOwnerId: PlayerId): void {
    const playerIds = Array.from(this.state.players.keys());
    
    let winnerId: PlayerId | null = null;
    for (const playerId of playerIds) {
      if (playerId !== deadBaseOwnerId) {
        let hasBase = false;
        for (const building of this.state.buildings.values()) {
          if (building.ownerId === playerId && building.type === 'base') {
            hasBase = true;
            break;
          }
        }
        if (hasBase) {
          winnerId = playerId;
          break;
        }
      }
    }
    
    if (winnerId) {
      console.log(`🏆 GAME OVER! Player ${winnerId} wins!`);
    }
  }

  getVisibleStateForPlayer(playerId: PlayerId): VisibleGameState {
    const player = this.state.players.get(playerId);
    if (!player) {
      return {
        status: this.state.status,
        connectedPlayers: this.state.players.size,
        units: [],
        buildings: [],
        resources: [],
        player: { id: playerId, money: 0, color: 0xffffff },
        visibility: {},
      };
    }

    const visibility: Record<string, TileVisibility> = {};

    const ownedEntities: (UnitState | BuildingState)[] = [];

    for (const unit of this.state.units.values()) {
      if (unit.ownerId === playerId) {
        ownedEntities.push(unit);
      }
    }

    for (const building of this.state.buildings.values()) {
      if (building.ownerId === playerId) {
        ownedEntities.push(building);
      }
    }

    for (const entity of ownedEntities) {
      const radius = entity.visionRadius || 4;
      const xStart = Math.max(0, entity.tile.x - radius);
      const xEnd = Math.min(this.state.mapSize.width - 1, entity.tile.x + radius);
      const yStart = Math.max(0, entity.tile.y - radius);
      const yEnd = Math.min(this.state.mapSize.height - 1, entity.tile.y + radius);

      for (let x = xStart; x <= xEnd; x++) {
        for (let y = yStart; y <= yEnd; y++) {
          const dx = x - entity.tile.x;
          const dy = y - entity.tile.y;
          if (dx * dx + dy * dy <= radius * radius) {
            const key = `${x},${y}`;
            visibility[key] = { visible: true, discovered: true };
          }
        }
      }
    }

    const visibleUnits: UnitState[] = [];
    for (const unit of this.state.units.values()) {
      const key = `${unit.tile.x},${unit.tile.y}`;
      if (unit.ownerId === playerId || visibility[key]?.visible) {
        visibleUnits.push(unit);
      }
    }

    const visibleBuildings: BuildingState[] = [];
    for (const building of this.state.buildings.values()) {
      const key = `${building.tile.x},${building.tile.y}`;
      if (building.ownerId === playerId || visibility[key]?.visible) {
        visibleBuildings.push(building);
      }
    }

    const visibleResources: ResourceState[] = [];
    for (const resource of this.state.resources.values()) {
      const key = `${resource.tile.x},${resource.tile.y}`;
      if (visibility[key]?.visible) {
        visibleResources.push(resource);
      }
    }

    return {
      status: this.state.status,
      connectedPlayers: this.state.players.size,
      units: visibleUnits,
      buildings: visibleBuildings,
      resources: visibleResources,
      player,
      visibility,
    };
  }
}
