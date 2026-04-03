// ============================================
// RTS Multiplayer Game - Minimap
// ============================================

import type {
  PlayerId,
  UnitState,
  BuildingState,
  ResourceState,
  TileVisibility,
  GridPos,
} from '../shared/types';

type CameraMoveCallback = (x: number, y: number) => void;

export class Minimap {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private mapWidth = 40;
  private mapHeight = 30;
  private myPlayerId: PlayerId = '';
  private onCameraMove: CameraMoveCallback | null = null;
  private isMouseOver = false;

  // Cached state for drawing
  private units: UnitState[] = [];
  private buildings: BuildingState[] = [];
  private resources: ResourceState[] = [];
  private visibility: Record<string, TileVisibility> = {};
  private discoveredTiles = new Set<string>();

  // Pixel scale: canvas pixels per tile
  private get scaleX(): number {
    return this.canvas.width / this.mapWidth;
  }
  private get scaleY(): number {
    return this.canvas.height / this.mapHeight;
  }

  // Colors
  private readonly COLOR_UNEXPLORED = '#000000';
  private readonly COLOR_FOG = '#1a1a2e';
  private readonly COLOR_TERRAIN = '#3a4a2a';
  private readonly COLOR_MY_UNIT = '#4fc3f7';      // bright blue
  private readonly COLOR_ENEMY_UNIT = '#ef5350';    // red
  private readonly COLOR_MY_BUILDING = '#2196F3';   // blue
  private readonly COLOR_ENEMY_BUILDING = '#f44336'; // red
  private readonly COLOR_RESOURCE = '#f1c40f';       // gold
  private readonly COLOR_BORDER = 'rgba(255,255,255,0.15)';

  constructor() {
    this.canvas = document.getElementById('minimap') as HTMLCanvasElement;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Could not get minimap 2d context');
    this.ctx = ctx;
    
    // Load discovered tiles from localStorage
    this.loadDiscoveredTiles();
    
    // Mouse enter/leave - control camera panning
    this.canvas.addEventListener('mouseenter', () => {
      this.isMouseOver = true;
    });
    this.canvas.addEventListener('mouseleave', () => {
      this.isMouseOver = false;
    });
    
    // Click - move camera
    this.canvas.addEventListener('click', (e) => {
      const rect = this.canvas.getBoundingClientRect();
      const x = e.clientX - rect.left;
      const y = e.clientY - rect.top;
      
      // Convert pixel to map position
      const mapX = Math.floor(x / this.scaleX);
      const mapY = Math.floor(y / this.scaleY);
      
      if (this.onCameraMove && mapX >= 0 && mapX < this.mapWidth && mapY >= 0 && mapY < this.mapHeight) {
        this.onCameraMove(mapX, mapY);
      }
    });
  }

  setCameraMoveCallback(callback: CameraMoveCallback): void {
    this.onCameraMove = callback;
  }

  isMouseOverMinimap(): boolean {
    return this.isMouseOver;
  }

  // Save discovered tiles to localStorage
  private saveDiscoveredTiles(): void {
    try {
      localStorage.setItem('rts_minimap_discovered', JSON.stringify([...this.discoveredTiles]));
    } catch (e) {
      console.warn('Could not save minimap discovered tiles:', e);
    }
  }

  // Load discovered tiles from localStorage
  private loadDiscoveredTiles(): void {
    try {
      const stored = localStorage.getItem('rts_minimap_discovered');
      if (stored) {
        const tiles = JSON.parse(stored);
        this.discoveredTiles = new Set(tiles);
      }
    } catch (e) {
      console.warn('Could not load minimap discovered tiles:', e);
      this.discoveredTiles = new Set();
    }
  }

  setMapSize(width: number, height: number): void {
    this.mapWidth = width;
    this.mapHeight = height;
    // Keep aspect ratio: 5px per tile as base
    const scale = 5;
    this.canvas.width = width * scale;
    this.canvas.height = height * scale;
  }

  setPlayerId(playerId: PlayerId): void {
    this.myPlayerId = playerId;
  }

  updateState(
    units: UnitState[],
    buildings: BuildingState[],
    resources: ResourceState[],
    visibility: Record<string, TileVisibility>,
  ): void {
    this.units = units;
    this.buildings = buildings;
    this.resources = resources;
    this.visibility = visibility;

    // Track discovered tiles persistently
    let newDiscovery = false;
    for (const [key, vis] of Object.entries(visibility)) {
      if (vis.visible || vis.discovered) {
        if (!this.discoveredTiles.has(key)) {
          this.discoveredTiles.add(key);
          newDiscovery = true;
        }
      }
    }
    
    // Save to localStorage when new tiles are discovered
    if (newDiscovery) {
      this.saveDiscoveredTiles();
    }
  }

  draw(): void {
    const { ctx, scaleX, scaleY } = this;
    const w = this.canvas.width;
    const h = this.canvas.height;

    // Clear
    ctx.fillStyle = this.COLOR_UNEXPLORED;
    ctx.fillRect(0, 0, w, h);

    // Draw terrain + fog per tile
    for (let x = 0; x < this.mapWidth; x++) {
      for (let y = 0; y < this.mapHeight; y++) {
        const key = `${x},${y}`;
        const vis = this.visibility[key];
        const discovered = this.discoveredTiles.has(key);

        const px = x * scaleX;
        const py = y * scaleY;

        if (vis?.visible) {
          // Currently visible - bright terrain
          ctx.fillStyle = this.COLOR_TERRAIN;
          ctx.fillRect(px, py, scaleX, scaleY);
        } else if (discovered) {
          // Discovered but not visible - dim terrain
          ctx.fillStyle = this.COLOR_FOG;
          ctx.fillRect(px, py, scaleX, scaleY);
        }
        // Else: stays black (unexplored)
      }
    }

    // Draw discovered resources (only in discovered tiles)
    for (const resource of this.resources) {
      const key = `${resource.tile.x},${resource.tile.y}`;
      if (this.discoveredTiles.has(key)) {
        const px = resource.tile.x * scaleX;
        const py = resource.tile.y * scaleY;
        ctx.fillStyle = this.COLOR_RESOURCE;
        ctx.fillRect(px, py, scaleX, scaleY);
      }
    }

    // Draw discovered buildings (only in discovered tiles)
    for (const building of this.buildings) {
      const key = `${building.tile.x},${building.tile.y}`;
      if (this.discoveredTiles.has(key)) {
        const isMine = building.ownerId === this.myPlayerId;
        ctx.fillStyle = isMine ? this.COLOR_MY_BUILDING : this.COLOR_ENEMY_BUILDING;

        // Buildings are bigger - draw 2x2 for base, 1.5x1.5 for others
        const size = building.type === 'base' ? 2 : 1.5;
        const halfSize = size / 2;
        const px = (building.tile.x + 0.5 - halfSize) * scaleX;
        const py = (building.tile.y + 0.5 - halfSize) * scaleY;
        ctx.fillRect(px, py, size * scaleX, size * scaleY);
      }
    }

    // Draw own units (always visible since they're ours)
    // Draw enemy units only if in currently visible tiles
    for (const unit of this.units) {
      const key = `${unit.tile.x},${unit.tile.y}`;
      const isMine = unit.ownerId === this.myPlayerId;

      if (isMine || this.visibility[key]?.visible) {
        ctx.fillStyle = isMine ? this.COLOR_MY_UNIT : this.COLOR_ENEMY_UNIT;

        // Units are small dots - 1 tile
        const px = unit.tile.x * scaleX + scaleX * 0.15;
        const py = unit.tile.y * scaleY + scaleY * 0.15;
        const sz = scaleX * 0.7;
        ctx.fillRect(px, py, sz, sz);
      }
    }

    // Draw border
    ctx.strokeStyle = this.COLOR_BORDER;
    ctx.lineWidth = 1;
    ctx.strokeRect(0, 0, w, h);
  }
}
