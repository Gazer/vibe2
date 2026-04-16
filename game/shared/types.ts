// ============================================
// RTS Multiplayer Game - Shared Types
// ============================================

export type EntityId = string;
export type PlayerId = string;

// Grid position (tile-based)
export type GridPos = {
  x: number;
  y: number;
};

// Entity types
export type EntityType = 'base' | 'barracks' | 'factory' | 'turret' | 'harvester' | 'soldier' | 'tank' | 'resource' | 'tile';

// Harvester state for automatic harvesting
export type HarvesterState = {
  isHarvesting: boolean;
  targetResourceId?: EntityId;
  targetResourceTile?: GridPos;  // Remember where the resource was (for finding nearby)
  carryingAmount: number;
  returningToBase: boolean;
  baseId?: EntityId;
  harvestStartTime?: number;  // timestamp when harvesting started
  lastHarvestTick?: number;   // timestamp of last unit harvested
  unloadStartTime?: number;   // timestamp when unloading started
};

// Combat state for units
export type CombatState = {
  attackTargetId?: EntityId;       // Unit or building being attacked
  attackTargetType?: 'unit' | 'building'; // What kind of target
  lastAttackTick?: number;         // Timestamp of last attack
  isAttacking: boolean;            // Currently in combat
};

// Base unit state
export type UnitState = {
  id: EntityId;
  type: EntityType;
  tile: GridPos;
  targetTile?: GridPos;
  moveProgress: number;  // 0-1 progress toward next tile
  ownerId: PlayerId;
  health: number;
  maxHealth: number;
  visionRadius: number;
  // Combat
  combatState?: CombatState;
  // Harvester specific
  harvesterState?: HarvesterState;
};

// Building state
export type BuildingState = {
  id: EntityId;
  type: EntityType;
  tile: GridPos;
  width: number;  // footprint width in tiles
  height: number; // footprint height in tiles
  ownerId: PlayerId;
  health: number;
  maxHealth: number;
  visionRadius: number;
  productionQueue: EntityType[];
  productionTimer: number; // elapsed time in ms
  constructionTimer: number; // elapsed time in ms (construction progress)
  constructionDuration: number; // total time to build in ms
  constructionStage: number; // 0-4, 4 = complete
  lastAttackTime?: number; // timestamp of last attack (for turrets)
};

// Resource node
export type ResourceState = {
  id: EntityId;
  tile: GridPos;
  amount: number;
  maxAmount: number;
  stage: number; // 0=full, 1=75%, 2=50%, 3=25%, 4=empty
};

// Player state
export type PlayerState = {
  id: PlayerId;
  money: number;
  color: number; // hex color
};

// Full game state (server-side)
export type GameState = {
  status: GameStatus;
  units: Map<EntityId, UnitState>;
  buildings: Map<EntityId, BuildingState>;
  resources: Map<EntityId, ResourceState>;
  players: Map<PlayerId, PlayerState>;
  mapSize: { width: number; height: number };
};

// Fog of War
export type TileVisibility = {
  visible: boolean;    // Currently visible
  discovered: boolean; // Was seen before
};

// Visible state sent to client (filtered by FoW)
export type GameStatus = 'LOBBY' | 'PLAYING' | 'GAME_OVER';

export type VisibleGameState = {
  status: GameStatus;
  connectedPlayers: number;
  units: UnitState[];
  buildings: BuildingState[];
  resources: ResourceState[];
  player: PlayerState;
  visibility: Record<string, TileVisibility>; // "x,y" -> visibility
};

// ============================================
// Server -> Client Messages
// ============================================

// Diff types for incremental updates
export type EntityDiff<T> = {
  added: T[];           // New entities
  removed: EntityId[];  // Removed entity IDs
  updated: (Partial<T> & { id: EntityId })[]; // Changed entities (only changed fields + id)
};

export type VisibilityDiff = {
  added: Record<string, TileVisibility>;    // Newly visible tiles
  removed: string[];                         // No longer visible tiles
};

export type StateDiff = {
  seq: number;                              // Sequence number for ordering
  status?: GameStatus;                      // Only if changed
  connectedPlayers?: number;                // Only if changed
  units?: EntityDiff<UnitState>;
  buildings?: EntityDiff<BuildingState>;
  resources?: EntityDiff<ResourceState>;
  player?: Partial<PlayerState>;            // Only changed player fields
  visibility?: VisibilityDiff;
};

export type ServerMessage =
  | { type: 'init'; playerId: PlayerId; state: VisibleGameState; mapSize: { width: number; height: number } }
  | { type: 'update'; state: VisibleGameState }
  | { type: 'updateDiff'; diff: StateDiff }
  | { type: 'spawn'; entity: UnitState | BuildingState }
  | { type: 'despawn'; entityId: EntityId }
  | { type: 'playerJoined'; playerId: PlayerId }
  | { type: 'playerLeft'; playerId: PlayerId }
  | { type: 'gameOver'; winnerId: PlayerId }
  | { type: 'pong'; timestamp: number };

// ============================================
// Client -> Server Messages
// ============================================

export type ClientMessage =
  | { type: 'join'; playerId?: PlayerId }
  | { type: 'start_game' }
  | { type: 'move'; unitIds: EntityId[]; target: GridPos }
  | { type: 'attack'; unitIds: EntityId[]; targetId: EntityId }
  | { type: 'build'; buildingType: EntityType; tile: GridPos }
  | { type: 'train'; buildingId: EntityId; unitType: EntityType }
  | { type: 'stop'; unitIds: EntityId[] }
  | { type: 'harvest'; harvesterId: EntityId; resourceId: EntityId }
  | { type: 'ping'; timestamp: number };

// ============================================
// Game Constants
// ============================================

export const GAME_CONSTANTS = {
  TICK_RATE: 20, // ticks per second
  TICK_MS: 50,   // ms per tick
  
  MAP_WIDTH: 40,
  MAP_HEIGHT: 30,
  
  // Starting resources
  STARTING_MONEY: 500,
  PASSIVE_INCOME: 5, // per minute
  
  // Unit stats
  SOLDIER: {
    cost: 50,
    health: 100,
    damage: 10,
    range: 2,
    attackCooldown: 1000, // ms between attacks
    speed: 2, // tiles per second (doubled)
    visionRadius: 5,
    trainTime: 3000, // ms
  },
  TANK: {
    cost: 150,
    health: 300,
    damage: 30,
    range: 3,
    attackCooldown: 2000, // ms between attacks (slower but harder hitting)
    speed: 1, // tiles per second (doubled)
    visionRadius: 4,
    trainTime: 6000,
  },
  HARVESTER: {
    cost: 100,
    health: 150,
    speed: 0.8, // tiles per second
    capacity: 25,        // Carries 25 gold per trip (was 5)
    harvestTime: 4000, // 4 seconds to fully load (was 10s)
    unloadTime: 2000,   // 2 seconds to unload at base (was 5s)
    visionRadius: 3,
    trainTime: 5000,
  },
  
  // Building stats
  BASE: {
    health: 1000,
    visionRadius: 8,
    constructionTime: 0, // instant (spawns at game start)
    width: 2,
    height: 3,
  },
  BARRACKS: {
    cost: 200,
    health: 500,
    visionRadius: 4,
    constructionTime: 8000, // 8 seconds to build
    width: 2,
    height: 2,
  },
  FACTORY: {
    cost: 400,
    health: 600,
    visionRadius: 4,
    constructionTime: 12000, // 12 seconds to build
    width: 2,
    height: 2,
  },
  TURRET: {
    cost: 150,
    health: 200,
    visionRadius: 5,
    constructionTime: 6000, // 6 seconds to build
    width: 1,
    height: 1,
    damage: 15,
    attackCooldown: 800, // ms between attacks
    range: 2, // shorter range - soldiers are at range 2, tanks at range 3
  },
  TILE: {
    cost: 10,
    health: 9999,
    visionRadius: 2,
    constructionTime: 3000, // 3 seconds to build
    width: 1,
    height: 1,
  },

  RESOURCE_PER_POINT: 100,   // Each resource point has 100 gold (was 10)
  RESOURCE_POINTS_PER_CLUSTER: 9, // 3x3 cluster = 9 points = 900 gold total
  HARVEST_RATE: 10, // per trip (legacy, use HARVESTER.capacity)
  
  // Colors for players
  PLAYER_COLORS: [0x3498db, 0xe74c3c, 0x2ecc71, 0xf39c12],
} as const;

// Helper functions
export function gridPosToKey(pos: GridPos): string {
  return `${pos.x},${pos.y}`;
}

export function keyToGridPos(key: string): GridPos {
  const [x, y] = key.split(',').map(Number);
  return { x, y };
}

export function gridDistance(a: GridPos, b: GridPos): number {
  return Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
}

export function generateEntityId(): EntityId {
  return Math.random().toString(36).substring(2, 15);
}
