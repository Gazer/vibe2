// ============================================
// RTS Multiplayer Game - Client Game State
// ============================================

import type {
  EntityId,
  PlayerId,
  VisibleGameState,
  UnitState,
  BuildingState,
  ResourceState,
  GameStatus,
} from '../shared/types';

export class GameClient {
  private playerId: PlayerId = '';
  private status: GameStatus = 'LOBBY';
  private connectedPlayers = 0;
  private units: Map<EntityId, UnitState> = new Map();
  private buildings: Map<EntityId, BuildingState> = new Map();
  private resources: Map<EntityId, ResourceState> = new Map();
  private money = 0;

  setPlayerId(id: PlayerId): void {
    this.playerId = id;
  }

  getPlayerId(): PlayerId {
    return this.playerId;
  }

  getStatus(): GameStatus {
    return this.status;
  }

  getConnectedPlayers(): number {
    return this.connectedPlayers;
  }

  updateState(state: VisibleGameState): void {
    this.status = state.status;
    this.connectedPlayers = state.connectedPlayers;
    
    this.units.clear();
    for (const unit of state.units) {
      this.units.set(unit.id, unit);
    }

    // Update buildings
    this.buildings.clear();
    for (const building of state.buildings) {
      this.buildings.set(building.id, building);
    }

    // Update resources
    this.resources.clear();
    for (const resource of state.resources) {
      this.resources.set(resource.id, resource);
    }

    // Update player info
    this.money = state.player.money;
  }

  getUnits(): UnitState[] {
    return Array.from(this.units.values());
  }

  getBuildings(): BuildingState[] {
    return Array.from(this.buildings.values());
  }

  getResources(): ResourceState[] {
    return Array.from(this.resources.values());
  }

  getMoney(): number {
    return this.money;
  }

  isOwnUnit(unitId: EntityId): boolean {
    const unit = this.units.get(unitId);
    return unit ? unit.ownerId === this.playerId : false;
  }

  isOwnBuilding(buildingId: EntityId): boolean {
    const building = this.buildings.get(buildingId);
    return building ? building.ownerId === this.playerId : false;
  }

  getOwnUnitIds(): EntityId[] {
    const ids: EntityId[] = [];
    for (const [id, unit] of this.units) {
      if (unit.ownerId === this.playerId) {
        ids.push(id);
      }
    }
    return ids;
  }

  getOwnBuildingIds(): EntityId[] {
    const ids: EntityId[] = [];
    for (const [id, building] of this.buildings) {
      if (building.ownerId === this.playerId) {
        ids.push(id);
      }
    }
    return ids;
  }

  getUnit(id: EntityId): UnitState | undefined {
    return this.units.get(id);
  }

  getBuilding(id: EntityId): BuildingState | undefined {
    return this.buildings.get(id);
  }
}
