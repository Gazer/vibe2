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
  StateDiff,
} from '../shared/types';
import { applyStateDiff } from '../shared/stateDiff';
import { NetworkStats, type NetworkMetrics } from './netStats';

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
  
  // Current game state (for applying diffs)
  private currentState: VisibleGameState | null = null;
  private lastSeq = 0;
  
  // Network statistics
  private stats: NetworkStats;
  
  // Ping interval
  private pingInterval: number | null = null;
  private pendingPingTimestamp: number = 0;

  constructor(private serverUrl: string = 'ws://localhost:3001') {
    // Load stored player ID
    this.storedPlayerId = localStorage.getItem(PLAYER_ID_KEY);
    if (this.storedPlayerId) {
      console.log(`📦 Found stored player ID: ${this.storedPlayerId}`);
    }
    
    // Initialize network stats
    this.stats = new NetworkStats();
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
      this.stats.setConnected(true);
      
      // Start ping interval
      this.startPingInterval();
      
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
        const rawData = event.data as string;
        const message = JSON.parse(rawData) as ServerMessage;
        
        // Record stats before handling
        this.stats.recordMessageReceived(rawData, message.type);
        
        this.handleMessage(message);
      } catch (e) {
        console.error('Failed to parse message:', e);
      }
    };

    this.ws.onclose = () => {
      console.log('❌ Disconnected from server');
      this.stats.setConnected(false);
      this.stopPingInterval();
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
        
        // Initialize current state
        this.currentState = message.state;
        this.lastSeq = 0;
        
        if (this.onConnect) {
          this.onConnect(message.playerId, message.state, message.mapSize);
        }
        break;

      case 'update':
        // Full state update (first update after connect or fallback)
        this.currentState = message.state;
        if (this.onUpdate) {
          this.onUpdate(message.state);
        }
        break;

      case 'updateDiff':
        // Incremental diff update
        if (this.currentState && message.diff.seq > this.lastSeq) {
          this.currentState = applyStateDiff(this.currentState, message.diff);
          this.lastSeq = message.diff.seq;
          
          if (this.onUpdate) {
            this.onUpdate(this.currentState);
          }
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
      
      case 'pong':
        // Calculate latency from the timestamp we sent
        if (this.pendingPingTimestamp > 0) {
          const latency = Date.now() - this.pendingPingTimestamp;
          this.stats.setLatency(latency);
          this.pendingPingTimestamp = 0;
        }
        break;
    }
  }

  private send(message: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      const data = JSON.stringify(message);
      this.stats.recordMessageSent(data, message.type);
      this.ws.send(data);
    }
  }

  // Ping/Pong for latency measurement
  private startPingInterval(): void {
    this.stopPingInterval();
    this.sendPing(); // Send first ping immediately
    this.pingInterval = window.setInterval(() => {
      this.sendPing();
    }, 5000);
  }

  private stopPingInterval(): void {
    if (this.pingInterval !== null) {
      clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  private sendPing(): void {
    this.pendingPingTimestamp = Date.now();
    this.send({ type: 'ping', timestamp: this.pendingPingTimestamp });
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
    this.stats.setConnected(false);
  }

  // Network statistics API
  getStats(): NetworkStats {
    return this.stats;
  }

  getMetrics(): NetworkMetrics {
    return this.stats.getMetrics();
  }

  getFormattedStats(): string {
    return this.stats.getFormattedSummary();
  }

  // Clear stored player ID (for testing/reset)
  static clearStoredPlayerId(): void {
    localStorage.removeItem(PLAYER_ID_KEY);
    console.log('🗑️ Cleared stored player ID');
  }
}
