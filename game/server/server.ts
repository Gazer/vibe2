// ============================================
// RTS Multiplayer Game - WebSocket Server
// ============================================

import { Game } from './game';
import {
  type PlayerId,
  type ServerMessage,
  type ClientMessage,
  type VisibleGameState,
  GAME_CONSTANTS,
  generateEntityId,
} from '../shared/types';
import { generateStateDiff, isDiffEmpty, cloneState } from '../shared/stateDiff';

// Player connection state including last sent state for diffing
type PlayerConnection = {
  ws: any;
  lastSentState: VisibleGameState | null;
  seq: number;  // Sequence number for ordering
};

// Store connected players (ws -> playerId mapping happens after join)
const connections = new Map<any, PlayerId>();
const players = new Map<PlayerId, PlayerConnection>();
const game = new Game();

console.log('🎮 RTS Server starting...');

// Create WebSocket server using Bun
const server = Bun.serve({
  port: 3001,
  fetch(req, server) {
    // Upgrade to WebSocket
    const success = server.upgrade(req);
    if (success) {
      return undefined;
    }
    
    // Handle HTTP requests (for health check)
    return new Response('RTS Game Server - WebSocket endpoint', { status: 200 });
  },
  websocket: {
    open(ws) {
      // Don't assign player yet - wait for join message
      console.log('🔌 New connection, waiting for join...');
    },
    
    message(ws, message) {
      try {
        const data = JSON.parse(message as string) as ClientMessage;
        
        // Handle join message specially
        if (data.type === 'join') {
          handleJoin(ws, data.playerId);
          return;
        }
        
        // For other messages, get playerId from connection
        const playerId = connections.get(ws);
        if (!playerId) {
          console.error('Message from unjoined connection');
          return;
        }
        
        handleMessage(playerId, data);
      } catch (e) {
        console.error('Invalid message:', e);
      }
    },
    
    close(ws) {
      const playerId = connections.get(ws);
      if (playerId) {
        connections.delete(ws);
        players.delete(playerId);
        // Don't remove player from game - they might reconnect!
        console.log(`👋 Player ${playerId} disconnected (can reconnect). Active: ${players.size}`);
        broadcast({ type: 'playerLeft', playerId });
      }
    },
  },
});

function handleJoin(ws: any, requestedPlayerId?: PlayerId): void {
  console.log(`📥 Join request with playerId: ${requestedPlayerId || '(none)'}`);
  console.log(`📊 Existing players in game: ${Array.from(game.state.players.keys()).join(', ') || '(none)'}`);
  
  let playerId: PlayerId;
  let isReconnect = false;
  
  // Check if this is a reconnecting player
  if (requestedPlayerId && game.state.players.has(requestedPlayerId)) {
    // Player exists in game - reconnect
    playerId = requestedPlayerId;
    isReconnect = true;
    console.log(`🔄 Player ${playerId} reconnected!`);
  } else if (requestedPlayerId) {
    // Player has stored ID but doesn't exist in game - use it as new player
    playerId = requestedPlayerId;
    console.log(`👤 New player with stored ID: ${playerId}`);
  } else {
    // Completely new player
    playerId = generateEntityId();
    console.log(`👤 New player generated: ${playerId}`);
  }
  
  // Store connection mapping
  connections.set(ws, playerId);
  players.set(playerId, { ws, lastSentState: null, seq: 0 });
  
  // Add player to game if not reconnecting
  if (!isReconnect) {
    game.addPlayer(playerId);
    
    // If game is already running, spawn this player's base immediately
    if (game.state.status === 'PLAYING') {
      const playerIndex = game.state.players.size - 1;
      game.spawnPlayerBase(playerId, playerIndex);
    }
  }
  
  // Send init message with game state
  const initMessage: ServerMessage = {
    type: 'init',
    playerId,
    state: game.getVisibleStateForPlayer(playerId),
    mapSize: game.state.mapSize,
  };
  ws.send(JSON.stringify(initMessage));
  
  // Notify other players
  broadcast({ type: 'playerJoined', playerId }, playerId);
  
  console.log(`✅ Player ${playerId} joined. Total active: ${players.size}`);
}

function handleMessage(playerId: PlayerId, message: ClientMessage): void {
  switch (message.type) {
    case 'ping':
      // Respond with pong immediately
      sendToPlayer(playerId, { type: 'pong', timestamp: message.timestamp });
      break;
    
    case 'start_game':
      game.startGame();
      break;

    case 'move':
      game.moveUnits(playerId, message.unitIds, message.target);
      break;
      
    case 'build':
      game.buildStructure(playerId, message.buildingType, message.tile);
      break;
      
    case 'train':
      game.trainUnit(playerId, message.buildingId, message.unitType);
      break;
      
    case 'stop':
      for (const unitId of message.unitIds) {
        const unit = game.state.units.get(unitId);
        if (unit && unit.ownerId === playerId) {
          unit.targetTile = undefined;
          // Also stop harvesting if it's a harvester
          if (unit.harvesterState) {
            unit.harvesterState.isHarvesting = false;
            unit.harvesterState.targetResourceId = undefined;
          }
        }
      }
      break;
      
    case 'harvest':
      game.startHarvesting(playerId, message.harvesterId, message.resourceId);
      break;
      
    case 'attack':
      game.attackTarget(playerId, message.unitIds, message.targetId);
      break;
  }
}

function broadcast(message: ServerMessage, excludePlayerId?: PlayerId): void {
  const data = JSON.stringify(message);
  for (const [id, player] of players) {
    if (id !== excludePlayerId) {
      player.ws.send(data);
    }
  }
}

function sendToPlayer(playerId: PlayerId, message: ServerMessage): void {
  const player = players.get(playerId);
  if (player) {
    player.ws.send(JSON.stringify(message));
  }
}

// Game loop - runs at TICK_RATE per second
setInterval(() => {
  // Update game state
  game.tick();
  
  // Handle despawns
  const despawnIds = game.getAndClearDespawnQueue();
  for (const entityId of despawnIds) {
    broadcast({ type: 'despawn', entityId });
  }
  
  // Send updates to all connected players (filtered by FoW)
  for (const [playerId, playerConn] of players) {
    const newState = game.getVisibleStateForPlayer(playerId);
    
    // If we have a previous state, send a diff; otherwise send full state
    if (playerConn.lastSentState) {
      playerConn.seq++;
      const diff = generateStateDiff(playerConn.lastSentState, newState, playerConn.seq);
      
      // Only send if there are actual changes
      if (!isDiffEmpty(diff)) {
        const diffMessage: ServerMessage = {
          type: 'updateDiff',
          diff,
        };
        playerConn.ws.send(JSON.stringify(diffMessage));
        
        // Update stored state
        playerConn.lastSentState = cloneState(newState);
      }
    } else {
      // First update - send full state
      const updateMessage: ServerMessage = {
        type: 'update',
        state: newState,
      };
      playerConn.ws.send(JSON.stringify(updateMessage));
      playerConn.lastSentState = cloneState(newState);
    }
  }
}, GAME_CONSTANTS.TICK_MS);

console.log(`🚀 Server running on ws://localhost:${server.port}`);
