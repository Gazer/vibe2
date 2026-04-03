
# 🌟 RTS Multiplayer Game – Documentación

## 1. Visión general

**Inspiración:** Command & Conquer / Dune 2  
**Tipo:** RTS multiplayer PvP  
**Objetivo:** Sobrevivir el mayor tiempo posible mientras expandes tu base, generás recursos y entrenás unidades.  

**MVP inicial:**  
- Jugador único o PvP  
- Base principal, barraca, recursos, cosechadora automática  
- Unidades (soldados y tanques)  
- Movimiento tile-based con animación smooth  
- Input estilo RTS (click para mover)  
- Server autoritativo + sync WebSocket  
- Preparado para Fog of War  

---

## 2. Reglas de juego

### 2.1 Base principal
- Genera recursos pasivos (+5 monedas/minuto)  
- Construye:
  - Baldosas  
  - Barraca (entrena soldados)  
  - Fábrica (entrena tanques)  
  - Cosechadora (automatiza recursos)  
- ❗ Invulnerable mientras existan otros edificios del jugador  
- Game Over cuando se destruye  

### 2.2 Baldosas
- Tiles de 1x1 que permiten construir encima  
- Necesarias para expansión  
- No se pueden atacar  

### 2.3 Recursos
- Distribuidos en clusters en el mapa  
- Solo la cosechadora los recolecta  
- Flujo: va al recurso → lo recolecta → vuelve a base → repite  
- Inmune a ataques  

### 2.4 Unidades
- Soldados: baratos, débiles  
- Tanques: caros, fuertes  
- Auto-ataque sin moverse (solo atacan unidades/enemigos en rango)  
- Movimiento tile-based con animación smooth  

### 2.5 Movimiento
- Lógico: **tile → tile** (server)  
- Visual: interpolación smooth en cliente  
- Easing para eliminar sensación de grid robótico  

---

## 3. Arquitectura técnica

### 3.1 Stack
- **Runtime:** Bun  
- **Frontend:** Three.js + TypeScript  
- **Networking:** WebSocket  
- **Game loop:** server autoritativo, cliente renderiza e interpola  

### 3.2 Estructura del proyecto

```
/game
  /client
    main.ts
    net.ts
    renderer.ts
    input.ts
    game.ts

  /server
    server.ts
    game.ts

  /shared
    types.ts
```

### 3.3 Shared Types

```ts
type EntityId = string

type GridPos = { x: number; y: number }

type UnitState = {
  id: EntityId
  tile: GridPos
  ownerId: string
}

type ServerMessage =
  | { type: 'init'; units: UnitState[] }
  | { type: 'update'; units: UnitState[] }

type ClientMessage =
  | { type: 'move'; unitId: EntityId; target: GridPos }
```

---

## 4. Servidor

### 4.1 Modelo autoritativo
- El server **conoce todo el estado del mapa**  
- Todos los cálculos de movimiento, ataque, producción se hacen en el server  
- El cliente solo recibe **lo que puede ver** (Fog of War)  

### 4.2 Validación de comandos
- Cada unidad tiene un `ownerId`  
- Cada WebSocket tiene un `playerId`  
- Antes de aceptar un comando de movimiento:

```ts
if (unit.ownerId !== playerId) return
```

- Esto asegura que ningún jugador pueda mover unidades de otro  

### 4.3 Movimiento server
```ts
if (unit.tile.x < target.x) unit.tile.x++
else if (unit.tile.x > target.x) unit.tile.x--
else if (unit.tile.y < target.y) unit.tile.y++
else if (unit.tile.y > target.y) unit.tile.y--
```

- Discreto: siempre tile completo  
- El cliente interpola smooth  

### 4.4 Broadcast
- Server envía únicamente **estado visible** según Fog of War  
- Eventos de spawn/despawn según visibilidad  

---

## 5. Fog of War

- Cada jugador tiene un **mapa de visibilidad**:

```ts
type TileVisibility = {
  visible: boolean  // se ve ahora
  discovered: boolean  // lo vio alguna vez
}
```

- Cada unidad/base tiene un **radio de visión**
- Server recalcula visibilidad cada tick o cuando hay movimiento/creación/destrucción
- Cliente solo recibe info de tiles/entidades visibles  

---

## 6. Cliente

### 6.1 Render
- Three.js con cámara ortográfica top-down  
- Cubos para unidades (MVP)  
- Animación smooth usando interpolación + easing

```ts
position = lerp(from, to, ease(progress))
```

### 6.2 Movimiento visual
- Cliente nunca decide posición final  
- Solo interpola entre `from` y `to` recibidos del server  

### 6.3 Input estilo RTS
- Click sobre grid → genera comando `move`  
- Envío al server con unitId y target tile  

### 6.4 Interpolación smooth
- Easing: `t*t*(3-2*t)`  
- Permite que la unidad se vea moverse fluido aunque el server use tiles discretos  

---

## 7. Grid y construcción

- Grid fijo cuadrado (MVP)  
- Tiles de 1x1, edificios ocupan 1 o más tiles  
- Regla de construcción:
  1. Tile existe  
  2. Tile libre  
  3. Conectado a la base  

---

## 8. Futuras mejoras / pendientes

1. Selección múltiple de unidades (drag box)  
2. Fog of War avanzado (tiles descubiertos vs visibles)  
3. Múltiples jugadores simultáneos  
4. Oleadas enemigas / IA opcional  
5. Tanques y barraca/fábrica completas  
6. Predicción cliente para suavizar movimientos en multiplayer con lag  

---

## 9. Game Loop

### Server

```ts
setInterval(() => {
  updateUnits()
  updateFogOfWar()
  broadcastVisibleState()
}, TICK)
```

### Cliente

```ts
function loop() {
  delta = timeSinceLastFrame()
  updateRenderUnits(delta)
  renderScene()
  requestAnimationFrame(loop)
}
```

---

# 📌 Conclusión

- **Server autoritativo** → seguridad PvP  
- **Tile-based lógico + interpolación visual smooth** → movimiento fluido  
- **Fog of War filtrando estado** → solo ves lo que corresponde  
- **Input RTS simple** → click para mover, listo para expandir a selección múltiple  
