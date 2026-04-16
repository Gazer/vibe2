// ============================================
// RTS Multiplayer Game - State Diff/Patch System
// ============================================

import type {
  EntityId,
  VisibleGameState,
  StateDiff,
  EntityDiff,
  VisibilityDiff,
  UnitState,
  BuildingState,
  ResourceState,
  PlayerState,
  TileVisibility,
} from './types';

// ============================================
// State Normalization (avoid micro-diffs)
// ============================================

/**
 * Round a number to a specific precision to avoid micro-diffs
 */
function roundTo(value: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(value * factor) / factor;
}

/**
 * Normalize a unit state to avoid micro-diffs
 * Also strips server-internal timestamps that client doesn't need
 */
function normalizeUnit(unit: UnitState): UnitState {
  const normalized: UnitState = {
    ...unit,
    // Round moveProgress to 1 decimal (0.0, 0.1, 0.2, etc.)
    moveProgress: roundTo(unit.moveProgress, 1),
  };
  
  // Normalize combatState - strip internal timestamps
  if (unit.combatState) {
    normalized.combatState = {
      isAttacking: unit.combatState.isAttacking,
      attackTargetId: unit.combatState.attackTargetId,
      attackTargetType: unit.combatState.attackTargetType,
      // Exclude lastAttackTick - internal server timing
    };
  }
  
  // Normalize harvesterState - strip internal timestamps
  if (unit.harvesterState) {
    normalized.harvesterState = {
      isHarvesting: unit.harvesterState.isHarvesting,
      targetResourceId: unit.harvesterState.targetResourceId,
      targetResourceTile: unit.harvesterState.targetResourceTile,
      carryingAmount: Math.floor(unit.harvesterState.carryingAmount),
      returningToBase: unit.harvesterState.returningToBase,
      baseId: unit.harvesterState.baseId,
      // Exclude timestamps - internal server timing:
      // harvestStartTime, lastHarvestTick, unloadStartTime
    };
  }
  
  return normalized;
}

/**
 * Normalize a building state to avoid micro-diffs
 */
function normalizeBuilding(building: BuildingState): BuildingState {
  return {
    ...building,
    // Round production and construction timers to nearest 100ms
    productionTimer: Math.round(building.productionTimer / 100) * 100,
    constructionTimer: Math.round(building.constructionTimer / 100) * 100,
    // Exclude lastAttackTime - internal server timing for turrets
    lastAttackTime: undefined,
  };
}

/**
 * Normalize a state to avoid micro-diffs from floating point values
 */
function normalizeState(state: VisibleGameState): VisibleGameState {
  return {
    ...state,
    units: state.units.map(normalizeUnit),
    buildings: state.buildings.map(normalizeBuilding),
    player: {
      ...state.player,
      money: Math.floor(state.player.money),
    },
  };
}

// ============================================
// Diff Generation (Server-side)
// ============================================

/**
 * Compare two objects and return only the changed fields
 */
function getChangedFields<T extends Record<string, any>>(
  oldObj: T,
  newObj: T,
  idField: string = 'id'
): Partial<T> | null {
  const changes: Partial<T> = {};
  let hasChanges = false;

  // Get all keys from both objects
  const allKeys = new Set([...Object.keys(oldObj), ...Object.keys(newObj)]);

  for (const key of allKeys) {
    if (key === idField) continue; // Skip id field in comparison
    
    const oldVal = oldObj[key];
    const newVal = newObj[key];
    
    // Handle undefined/missing values
    if (oldVal === undefined && newVal === undefined) continue;
    if (oldVal === undefined || newVal === undefined) {
      (changes as any)[key] = newVal;
      hasChanges = true;
      continue;
    }
    
    // Deep comparison for objects
    if (typeof newVal === 'object' && newVal !== null) {
      // Sort keys for consistent comparison
      const oldSorted = JSON.stringify(oldVal, Object.keys(oldVal).sort());
      const newSorted = JSON.stringify(newVal, Object.keys(newVal).sort());
      if (oldSorted !== newSorted) {
        (changes as any)[key] = newVal;
        hasChanges = true;
      }
    } else if (oldVal !== newVal) {
      (changes as any)[key] = newVal;
      hasChanges = true;
    }
  }

  return hasChanges ? changes : null;
}

/**
 * Generate diff for an array of entities
 */
function diffEntities<T extends { id: EntityId }>(
  oldEntities: T[],
  newEntities: T[]
): EntityDiff<T> | null {
  const oldMap = new Map(oldEntities.map(e => [e.id, e]));
  const newMap = new Map(newEntities.map(e => [e.id, e]));
  
  const added: T[] = [];
  const removed: EntityId[] = [];
  const updated: (Partial<T> & { id: EntityId })[] = [];
  
  // Find added and updated
  for (const [id, newEntity] of newMap) {
    const oldEntity = oldMap.get(id);
    if (!oldEntity) {
      // New entity
      added.push(newEntity);
    } else {
      // Check for changes
      const changes = getChangedFields(oldEntity, newEntity);
      if (changes) {
        updated.push({ ...changes, id } as Partial<T> & { id: EntityId });
      }
    }
  }
  
  // Find removed
  for (const id of oldMap.keys()) {
    if (!newMap.has(id)) {
      removed.push(id);
    }
  }
  
  // Return null if no changes
  if (added.length === 0 && removed.length === 0 && updated.length === 0) {
    return null;
  }
  
  return { added, removed, updated };
}

/**
 * Generate diff for visibility map
 */
function diffVisibility(
  oldVis: Record<string, TileVisibility>,
  newVis: Record<string, TileVisibility>
): VisibilityDiff | null {
  const added: Record<string, TileVisibility> = {};
  const removed: string[] = [];
  let hasChanges = false;
  
  // Find added or changed tiles
  for (const [key, newTile] of Object.entries(newVis)) {
    const oldTile = oldVis[key];
    if (!oldTile || oldTile.visible !== newTile.visible || oldTile.discovered !== newTile.discovered) {
      added[key] = newTile;
      hasChanges = true;
    }
  }
  
  // Find removed tiles (tiles that were visible but aren't anymore)
  for (const key of Object.keys(oldVis)) {
    if (!newVis[key]) {
      removed.push(key);
      hasChanges = true;
    }
  }
  
  return hasChanges ? { added, removed } : null;
}

/**
 * Generate a diff between two game states
 */
export function generateStateDiff(
  oldState: VisibleGameState,
  newState: VisibleGameState,
  seq: number
): StateDiff {
  // Normalize states to avoid micro-diffs from floating point values
  const normalizedOld = normalizeState(oldState);
  const normalizedNew = normalizeState(newState);
  
  const diff: StateDiff = { seq };
  
  // Status change
  if (normalizedOld.status !== normalizedNew.status) {
    diff.status = normalizedNew.status;
  }
  
  // Connected players change
  if (normalizedOld.connectedPlayers !== normalizedNew.connectedPlayers) {
    diff.connectedPlayers = normalizedNew.connectedPlayers;
  }
  
  // Units diff
  const unitsDiff = diffEntities(normalizedOld.units, normalizedNew.units);
  if (unitsDiff) {
    diff.units = unitsDiff;
  }
  
  // Buildings diff
  const buildingsDiff = diffEntities(normalizedOld.buildings, normalizedNew.buildings);
  if (buildingsDiff) {
    diff.buildings = buildingsDiff;
  }
  
  // Resources diff
  const resourcesDiff = diffEntities(normalizedOld.resources, normalizedNew.resources);
  if (resourcesDiff) {
    diff.resources = resourcesDiff;
  }
  
  // Player state diff (using normalized player)
  const playerChanges = getChangedFields(normalizedOld.player, normalizedNew.player);
  if (playerChanges) {
    diff.player = playerChanges;
  }
  
  // Visibility diff
  const visDiff = diffVisibility(normalizedOld.visibility, normalizedNew.visibility);
  if (visDiff) {
    diff.visibility = visDiff;
  }
  
  return diff;
}

/**
 * Check if a diff is empty (no changes)
 */
export function isDiffEmpty(diff: StateDiff): boolean {
  return !diff.status &&
    !diff.connectedPlayers &&
    !diff.units &&
    !diff.buildings &&
    !diff.resources &&
    !diff.player &&
    !diff.visibility;
}

// ============================================
// Patch Application (Client-side)
// ============================================

/**
 * Apply entity diff to an array of entities
 */
function applyEntityDiff<T extends { id: EntityId }>(
  entities: T[],
  diff: EntityDiff<T>
): T[] {
  // Create a map for efficient lookup
  const entityMap = new Map(entities.map(e => [e.id, e]));
  
  // Remove entities
  for (const id of diff.removed) {
    entityMap.delete(id);
  }
  
  // Add new entities
  for (const entity of diff.added) {
    entityMap.set(entity.id, entity);
  }
  
  // Apply updates
  for (const update of diff.updated) {
    const existing = entityMap.get(update.id);
    if (existing) {
      // Merge the update into existing entity
      entityMap.set(update.id, { ...existing, ...update });
    }
  }
  
  return Array.from(entityMap.values());
}

/**
 * Apply visibility diff to visibility map
 */
function applyVisibilityDiff(
  visibility: Record<string, TileVisibility>,
  diff: VisibilityDiff
): Record<string, TileVisibility> {
  const result = { ...visibility };
  
  // Remove old tiles
  for (const key of diff.removed) {
    delete result[key];
  }
  
  // Add/update tiles
  for (const [key, tile] of Object.entries(diff.added)) {
    result[key] = tile;
  }
  
  return result;
}

/**
 * Apply a state diff to produce a new state
 */
export function applyStateDiff(
  state: VisibleGameState,
  diff: StateDiff
): VisibleGameState {
  const newState: VisibleGameState = {
    status: diff.status ?? state.status,
    connectedPlayers: diff.connectedPlayers ?? state.connectedPlayers,
    units: diff.units ? applyEntityDiff(state.units, diff.units) : state.units,
    buildings: diff.buildings ? applyEntityDiff(state.buildings, diff.buildings) : state.buildings,
    resources: diff.resources ? applyEntityDiff(state.resources, diff.resources) : state.resources,
    player: diff.player ? { ...state.player, ...diff.player } : state.player,
    visibility: diff.visibility ? applyVisibilityDiff(state.visibility, diff.visibility) : state.visibility,
  };
  
  return newState;
}

/**
 * Deep clone a game state (for storing last sent state)
 * Also normalizes the state to ensure consistent comparisons
 */
export function cloneState(state: VisibleGameState): VisibleGameState {
  const normalized = normalizeState(state);
  return JSON.parse(JSON.stringify(normalized));
}
