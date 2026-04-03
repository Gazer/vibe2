// ============================================
// RTS Multiplayer Game - Client Networking
// ============================================

import type {
  PlayerId,
  ServerMessage,
  ClientMessage,
  VisibleGameState,
  GridPos,
  EntityId,
  EntityType,
} from '../shared/types';

const PLAYER_ID_KEY = 'rts_player_id';

type ConnectionCallback = (playerId: PlayerId, state: VisibleGameState, mapSize: { width: number; height: number }) => void;
type UpdateCallback = (state: VisibleGameState) => void;

export class NetworkClient {
  private ws: WebSocket | null = null;
  private onConnect: ConnectionCallback | null = null;
  private onUpdate: UpdateCallback | null = null;
  private reconnectAttempts = 0;
  private maxReconnectAttempts = 5;
  private storedPlayerId: PlayerId | null = null;

  constructor(private serverUrl: string = 'ws://localhost:3001') {
    // Load stored player ID
    this.storedPlayerId = localStorage.getItem(PLAYER_ID_KEY);
    if (this.storedPlayerId) {
      console.log(`📦 Found stored player ID: ${this.storedPlayerId}`);
    }
  }

  connect(onConnect: ConnectionCallback, onUpdate: UpdateCallback): void {
    this.onConnect = onConnect;
    this.onUpdate = onUpdate;
    this.createConnection();
  }

  private createConnection(): void {
    console.log(`🔌 Connecting to ${this.serverUrl}...`);
    
    this.ws = new WebSocket(this.serverUrl);

    this.ws.onopen = () => {
      console.log('✅ Connected to server');
      this.reconnectAttempts = 0;
      
      // Send join message with stored player ID (if any)
      const joinMessage: ClientMessage = { 
        type: 'join', 
        playerId: this.storedPlayerId || undefined 
      };
      console.log('📤 Sending join message:', joinMessage);
      this.send(joinMessage);
    };

    this.ws.onmessage = (event) => {
      try {
        const message = JSON.parse(event.data) as ServerMessage;
        this.handleMessage(message);
      } catch (e) {
        console.error('Failed to parse message:', e);
      }
    };

    this.ws.onclose = () => {
      console.log('❌ Disconnected from server');
      this.attemptReconnect();
    };

    this.ws.onerror = (error) => {
      console.error('WebSocket error:', error);
    };
  }

  private attemptReconnect(): void {
    if (this.reconnectAttempts < this.maxReconnectAttempts) {
      this.reconnectAttempts++;
      console.log(`🔄 Reconnecting... (${this.reconnectAttempts}/${this.maxReconnectAttempts})`);
      setTimeout(() => this.createConnection(), 2000);
    } else {
      console.error('Max reconnect attempts reached');
    }
  }

  private handleMessage(message: ServerMessage): void {
    switch (message.type) {
      case 'init':
        console.log(`🎮 Initialized as player ${message.playerId}`);
        
        // Store player ID for future reconnects
        localStorage.setItem(PLAYER_ID_KEY, message.playerId);
        this.storedPlayerId = message.playerId;
        
        if (this.onConnect) {
          this.onConnect(message.playerId, message.state, message.mapSize);
        }
        break;

      case 'update':
        if (this.onUpdate) {
          this.onUpdate(message.state);
        }
        break;

      case 'playerJoined':
        console.log(`👤 Player ${message.playerId} joined`);
        break;

      case 'playerLeft':
        console.log(`👋 Player ${message.playerId} left`);
        break;

      case 'despawn':
        // Entity was destroyed - handled in main.ts via game state
        console.log(`💀 Entity ${message.entityId} destroyed`);
        break;

      case 'gameOver':
        console.log(`🏆 Game over! Winner: ${message.winnerId}`);
        break;
    }
  }

  private send(message: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(message));
    }
  }

  // Public API for sending commands
  startGame(): void {
    this.send({ type: 'start_game' });
  }

  moveUnits(unitIds: EntityId[], target: GridPos): void {
    this.send({ type: 'move', unitIds, target });
  }

  attackTarget(unitIds: EntityId[], targetId: EntityId): void {
    this.send({ type: 'attack', unitIds, targetId });
  }

  buildStructure(buildingType: EntityType, tile: GridPos): void {
    this.send({ type: 'build', buildingType, tile });
  }

  trainUnit(buildingId: EntityId, unitType: EntityType): void {
    this.send({ type: 'train', buildingId, unitType });
  }

  stopUnits(unitIds: EntityId[]): void {
    this.send({ type: 'stop', unitIds });
  }

  harvestResource(harvesterId: EntityId, resourceId: EntityId): void {
    this.send({ type: 'harvest', harvesterId, resourceId });
  }

  disconnect(): void {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }

  // Clear stored player ID (for testing/reset)
  static clearStoredPlayerId(): void {
    localStorage.removeItem(PLAYER_ID_KEY);
    console.log('🗑️ Cleared stored player ID');
  }
}
