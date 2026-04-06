// ============================================
// RTS Multiplayer Game - Three.js Renderer
// Full visual redesign with detailed 3D models
// ============================================

import * as THREE from 'three';
import type {
  GridPos,
  UnitState,
  BuildingState,
  ResourceState,
  TileVisibility,
  EntityId,
  PlayerId,
} from '../shared/types';
import { GAME_CONSTANTS } from '../shared/types';

const TILE_SIZE = 1;

// Render entity with interpolation
interface RenderEntity {
  group: THREE.Group;
  // Server state
  serverTile: GridPos;
  serverTargetTile?: GridPos;
  serverMoveProgress: number;
  // Client interpolated position
  displayX: number;
  displayY: number;
  // Rotation
  currentAngle: number;
  targetAngle: number;
  // Unit info
  speed: number;
  ownerId: PlayerId;
  type: string;
  // Health bar
  healthBar?: THREE.Group;
  currentHealth: number;
  maxHealth: number;
  // Attack tracking
  lastAttackTick?: number;
  combatTargetId?: EntityId;
  // Selection ring
  selectionRing?: THREE.Mesh;
  isSelected: boolean;
}

interface RenderBuilding {
  group: THREE.Group;
  tile: GridPos;
  width: number;
  height: number;
  ownerId: PlayerId;
  type: string;
  constructionStage?: number;
}

interface RenderResource {
  group: THREE.Group;
  tile: GridPos;
  stage: number;
}

interface Projectile {
  mesh: THREE.Mesh;
  startPos: THREE.Vector3;
  targetPos: THREE.Vector3;
  progress: number;
  speed: number;
}

// ============================================
// Model Factory - Creates detailed 3D models
// ============================================

function createSoldierModel(teamColor: number): THREE.Group {
  const group = new THREE.Group();
  const skin = 0xf0c8a0;
  const uniform = teamColor;
  const darkUniform = new THREE.Color(teamColor).multiplyScalar(0.7).getHex();
  const bootColor = 0x2c1810;

  // Legs (two cylinders)
  const legGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.2, 6);
  const legMat = new THREE.MeshStandardMaterial({ color: darkUniform });
  const leftLeg = new THREE.Mesh(legGeo, legMat);
  leftLeg.position.set(-0.07, 0.1, 0);
  group.add(leftLeg);
  const rightLeg = new THREE.Mesh(legGeo, legMat);
  rightLeg.position.set(0.07, 0.1, 0);
  group.add(rightLeg);

  // Boots
  const bootGeo = new THREE.BoxGeometry(0.1, 0.06, 0.14);
  const bootMat = new THREE.MeshStandardMaterial({ color: bootColor });
  const leftBoot = new THREE.Mesh(bootGeo, bootMat);
  leftBoot.position.set(-0.07, 0.02, 0.01);
  group.add(leftBoot);
  const rightBoot = new THREE.Mesh(bootGeo, bootMat);
  rightBoot.position.set(0.07, 0.02, 0.01);
  group.add(rightBoot);

  // Torso
  const torsoGeo = new THREE.BoxGeometry(0.22, 0.2, 0.14);
  const torsoMat = new THREE.MeshStandardMaterial({ color: uniform });
  const torso = new THREE.Mesh(torsoGeo, torsoMat);
  torso.position.set(0, 0.3, 0);
  group.add(torso);

  // Arms
  const armGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.2, 6);
  const armMat = new THREE.MeshStandardMaterial({ color: uniform });
  const leftArm = new THREE.Mesh(armGeo, armMat);
  leftArm.position.set(-0.15, 0.3, 0);
  leftArm.rotation.z = 0.15;
  group.add(leftArm);
  const rightArm = new THREE.Mesh(armGeo, armMat);
  rightArm.position.set(0.15, 0.28, 0.05);
  rightArm.rotation.z = -0.15;
  rightArm.rotation.x = -0.5;
  group.add(rightArm);

  // Head
  const headGeo = new THREE.SphereGeometry(0.08, 8, 8);
  const headMat = new THREE.MeshStandardMaterial({ color: skin });
  const head = new THREE.Mesh(headGeo, headMat);
  head.position.set(0, 0.46, 0);
  group.add(head);

  // Helmet
  const helmetGeo = new THREE.SphereGeometry(0.09, 8, 8, 0, Math.PI * 2, 0, Math.PI * 0.6);
  const helmetMat = new THREE.MeshStandardMaterial({ color: darkUniform });
  const helmet = new THREE.Mesh(helmetGeo, helmetMat);
  helmet.position.set(0, 0.48, 0);
  group.add(helmet);

  // Rifle (thin cylinder)
  const rifleGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.35, 4);
  const rifleMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
  const rifle = new THREE.Mesh(rifleGeo, rifleMat);
  rifle.position.set(0.18, 0.32, 0.1);
  rifle.rotation.x = -0.6;
  group.add(rifle);

  // Team color base ring
  const ringGeo = new THREE.RingGeometry(0.2, 0.28, 16);
  const ringMat = new THREE.MeshBasicMaterial({ color: teamColor, side: THREE.DoubleSide, transparent: true, opacity: 0.7 });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  group.add(ring);

  return group;
}

function createTankModel(teamColor: number): THREE.Group {
  const group = new THREE.Group();
  const darkColor = new THREE.Color(teamColor).multiplyScalar(0.6).getHex();
  const trackColor = 0x222222;

  // Tracks (left and right)
  const trackGeo = new THREE.BoxGeometry(0.18, 0.12, 0.7);
  const trackMat = new THREE.MeshStandardMaterial({ color: trackColor, roughness: 0.9 });
  const leftTrack = new THREE.Mesh(trackGeo, trackMat);
  leftTrack.position.set(-0.28, 0.06, 0);
  group.add(leftTrack);
  const rightTrack = new THREE.Mesh(trackGeo, trackMat);
  rightTrack.position.set(0.28, 0.06, 0);
  group.add(rightTrack);

  // Track wheels (small circles on sides)
  const wheelGeo = new THREE.CylinderGeometry(0.05, 0.05, 0.04, 8);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x444444 });
  for (let i = -1; i <= 1; i++) {
    for (const side of [-0.3, 0.3]) {
      const wheel = new THREE.Mesh(wheelGeo, wheelMat);
      wheel.rotation.z = Math.PI / 2;
      wheel.position.set(side, 0.06, i * 0.22);
      group.add(wheel);
    }
  }

  // Hull body
  const hullGeo = new THREE.BoxGeometry(0.5, 0.15, 0.65);
  const hullMat = new THREE.MeshStandardMaterial({ color: darkColor, roughness: 0.7 });
  const hull = new THREE.Mesh(hullGeo, hullMat);
  hull.position.set(0, 0.17, 0);
  group.add(hull);

  // Front slope
  const frontGeo = new THREE.BoxGeometry(0.48, 0.1, 0.15);
  const front = new THREE.Mesh(frontGeo, hullMat);
  front.position.set(0, 0.2, -0.35);
  front.rotation.x = -0.4;
  group.add(front);

  // Turret base (rotatable part)
  const turretBaseGeo = new THREE.CylinderGeometry(0.18, 0.2, 0.1, 8);
  const turretMat = new THREE.MeshStandardMaterial({ color: teamColor, roughness: 0.6 });
  const turretBase = new THREE.Mesh(turretBaseGeo, turretMat);
  turretBase.position.set(0, 0.28, -0.02);
  group.add(turretBase);

  // Turret top
  const turretTopGeo = new THREE.BoxGeometry(0.25, 0.08, 0.22);
  const turretTop = new THREE.Mesh(turretTopGeo, turretMat);
  turretTop.position.set(0, 0.34, -0.02);
  group.add(turretTop);

  // Main cannon barrel
  const barrelGeo = new THREE.CylinderGeometry(0.03, 0.035, 0.45, 8);
  const barrelMat = new THREE.MeshStandardMaterial({ color: 0x444444, metalness: 0.5 });
  const barrel = new THREE.Mesh(barrelGeo, barrelMat);
  barrel.rotation.x = Math.PI / 2;
  barrel.position.set(0, 0.33, -0.38);
  group.add(barrel);

  // Barrel tip (muzzle brake)
  const muzzleGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.05, 8);
  const muzzle = new THREE.Mesh(muzzleGeo, barrelMat);
  muzzle.rotation.x = Math.PI / 2;
  muzzle.position.set(0, 0.33, -0.61);
  group.add(muzzle);

  // Team color ring
  const ringGeo = new THREE.RingGeometry(0.3, 0.38, 16);
  const ringMat = new THREE.MeshBasicMaterial({ color: teamColor, side: THREE.DoubleSide, transparent: true, opacity: 0.7 });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  group.add(ring);

  return group;
}

function createHarvesterModel(teamColor: number): THREE.Group {
  const group = new THREE.Group();
  const bodyColor = 0xe8a525;
  const darkYellow = 0xc48820;
  const metalColor = 0x777777;

  // Wheels/tracks
  const wheelGeo = new THREE.CylinderGeometry(0.08, 0.08, 0.06, 8);
  const wheelMat = new THREE.MeshStandardMaterial({ color: 0x222222, roughness: 0.9 });
  const wheelPositions = [
    [-0.22, 0.08, -0.2], [-0.22, 0.08, 0.15],
    [0.22, 0.08, -0.2], [0.22, 0.08, 0.15],
  ];
  for (const [wx, wy, wz] of wheelPositions) {
    const wheel = new THREE.Mesh(wheelGeo, wheelMat);
    wheel.rotation.z = Math.PI / 2;
    wheel.position.set(wx, wy, wz);
    group.add(wheel);
  }

  // Main body / chassis
  const bodyGeo = new THREE.BoxGeometry(0.45, 0.18, 0.5);
  const bodyMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.7 });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.position.set(0, 0.2, 0);
  group.add(body);

  // Cabin
  const cabinGeo = new THREE.BoxGeometry(0.35, 0.18, 0.2);
  const cabinMat = new THREE.MeshStandardMaterial({ color: darkYellow, roughness: 0.6 });
  const cabin = new THREE.Mesh(cabinGeo, cabinMat);
  cabin.position.set(0, 0.35, 0.1);
  group.add(cabin);

  // Cabin window
  const windowGeo = new THREE.PlaneGeometry(0.25, 0.1);
  const windowMat = new THREE.MeshStandardMaterial({ color: 0x88ccff, metalness: 0.5, roughness: 0.2 });
  const window1 = new THREE.Mesh(windowGeo, windowMat);
  window1.position.set(0, 0.38, -0.001);
  window1.rotation.y = Math.PI;
  cabin.add(window1);

  // Scoop/bucket arm (hydraulic arm in front)
  const armGeo = new THREE.BoxGeometry(0.06, 0.06, 0.3);
  const armMat = new THREE.MeshStandardMaterial({ color: metalColor, metalness: 0.4 });
  const leftArm = new THREE.Mesh(armGeo, armMat);
  leftArm.position.set(-0.15, 0.22, -0.35);
  leftArm.rotation.x = 0.3;
  group.add(leftArm);
  const rightArm = new THREE.Mesh(armGeo, armMat);
  rightArm.position.set(0.15, 0.22, -0.35);
  rightArm.rotation.x = 0.3;
  group.add(rightArm);

  // Scoop bucket
  const bucketGeo = new THREE.BoxGeometry(0.38, 0.1, 0.18);
  const bucketMat = new THREE.MeshStandardMaterial({ color: metalColor, roughness: 0.8 });
  const bucket = new THREE.Mesh(bucketGeo, bucketMat);
  bucket.position.set(0, 0.12, -0.48);
  group.add(bucket);

  // Bucket teeth (small triangles at the edge)
  const toothGeo = new THREE.ConeGeometry(0.02, 0.06, 4);
  const toothMat = new THREE.MeshStandardMaterial({ color: 0x999999, metalness: 0.5 });
  for (let i = -2; i <= 2; i++) {
    const tooth = new THREE.Mesh(toothGeo, toothMat);
    tooth.position.set(i * 0.07, 0.06, -0.55);
    tooth.rotation.x = Math.PI;
    group.add(tooth);
  }

  // Cargo bed at the back
  const bedGeo = new THREE.BoxGeometry(0.4, 0.04, 0.2);
  const bedMat = new THREE.MeshStandardMaterial({ color: metalColor, roughness: 0.9 });
  const bed = new THREE.Mesh(bedGeo, bedMat);
  bed.position.set(0, 0.25, 0.25);
  group.add(bed);

  // Bed walls
  const wallGeo = new THREE.BoxGeometry(0.4, 0.1, 0.02);
  const backWall = new THREE.Mesh(wallGeo, bedMat);
  backWall.position.set(0, 0.3, 0.35);
  group.add(backWall);

  const sideWallGeo = new THREE.BoxGeometry(0.02, 0.1, 0.2);
  const leftWall = new THREE.Mesh(sideWallGeo, bedMat);
  leftWall.position.set(-0.2, 0.3, 0.25);
  group.add(leftWall);
  const rightWall = new THREE.Mesh(sideWallGeo, bedMat);
  rightWall.position.set(0.2, 0.3, 0.25);
  group.add(rightWall);

  // Team color ring
  const ringGeo = new THREE.RingGeometry(0.28, 0.35, 16);
  const ringMat = new THREE.MeshBasicMaterial({ color: teamColor, side: THREE.DoubleSide, transparent: true, opacity: 0.7 });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.01;
  group.add(ring);

  return group;
}

function createTileModel(teamColor: number): THREE.Group {
  const group = new THREE.Group();
  
  // Concrete slab base
  const slabGeo = new THREE.BoxGeometry(0.98, 0.08, 0.98);
  const slabMat = new THREE.MeshStandardMaterial({ 
    color: 0x808080,
    roughness: 0.95,
    metalness: 0.0
  });
  const slab = new THREE.Mesh(slabGeo, slabMat);
  slab.position.y = 0.04;
  group.add(slab);
  
  // Top surface with team color tint
  const topGeo = new THREE.BoxGeometry(0.95, 0.02, 0.95);
  const tintColor = new THREE.Color(teamColor).multiplyScalar(0.6).getHex();
  const topMat = new THREE.MeshStandardMaterial({ 
    color: tintColor,
    roughness: 0.85,
    metalness: 0.0
  });
  const top = new THREE.Mesh(topGeo, topMat);
  top.position.y = 0.09;
  group.add(top);
  
  // Corner markers to define edges clearly
  const markerGeo = new THREE.BoxGeometry(0.08, 0.03, 0.08);
  const markerMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.7 });
  const corners = [[-0.4, -0.4], [0.4, -0.4], [-0.4, 0.4], [0.4, 0.4]];
  for (const [cx, cz] of corners) {
    const marker = new THREE.Mesh(markerGeo, markerMat);
    marker.position.set(cx, 0.115, cz);
    group.add(marker);
  }
  
  // Subtle grid lines on top
  const lineGeo = new THREE.PlaneGeometry(0.9, 0.9);
  const lineMat = new THREE.MeshStandardMaterial({ 
    color: 0x444444,
    transparent: true,
    opacity: 0.15,
    roughness: 1.0
  });
  const gridLines = new THREE.Mesh(lineGeo, lineMat);
  gridLines.rotation.x = -Math.PI / 2;
  gridLines.position.y = 0.101;
  group.add(gridLines);
  
  return group;
}

function createTurretModel(teamColor: number, constructionStage: number = 4): THREE.Group {
  const group = new THREE.Group();
  const baseColor = 0x4a4a4a;
  const accentColor = teamColor;
  
  // Foundation
  const foundGeo = new THREE.BoxGeometry(0.9, 0.1, 0.9);
  const foundMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.9 });
  const foundation = new THREE.Mesh(foundGeo, foundMat);
  foundation.position.y = 0.05;
  group.add(foundation);
  
  if (constructionStage >= 2) {
    const baseGeo = new THREE.CylinderGeometry(0.35, 0.4, 0.2, 8);
    const baseMat = new THREE.MeshStandardMaterial({ color: baseColor, roughness: 0.7 });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = 0.2;
    group.add(base);
  }
  
  if (constructionStage >= 3) {
    const headGeo = new THREE.BoxGeometry(0.25, 0.15, 0.35);
    const headMat = new THREE.MeshStandardMaterial({ color: 0x5a5a5a, roughness: 0.6 });
    const head = new THREE.Mesh(headGeo, headMat);
    head.position.set(0, 0.38, 0.05);
    group.add(head);
    
    const barrelGeo = new THREE.CylinderGeometry(0.03, 0.04, 0.4, 8);
    const barrelMat = new THREE.MeshStandardMaterial({ color: 0x222222, metalness: 0.5 });
    const barrel = new THREE.Mesh(barrelGeo, barrelMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.set(0, 0.38, 0.3);
    group.add(barrel);
  }
  
  if (constructionStage >= 4) {
    const dishGeo = new THREE.ConeGeometry(0.12, 0.08, 8);
    const dishMat = new THREE.MeshStandardMaterial({ color: accentColor });
    const dish = new THREE.Mesh(dishGeo, dishMat);
    dish.position.set(0, 0.52, 0);
    group.add(dish);
    
    const lightGeo = new THREE.SphereGeometry(0.03, 8, 8);
    const lightMat = new THREE.MeshStandardMaterial({ color: 0x00ff00, emissive: 0x00ff00, emissiveIntensity: 0.8 });
    const light = new THREE.Mesh(lightGeo, lightMat);
    light.position.set(0.15, 0.48, 0.1);
    group.add(light);
    
    const ringGeo = new THREE.RingGeometry(0.2, 0.25, 16);
    const ringMat = new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide, transparent: true, opacity: 0.5 });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.1;
    group.add(ring);
  }
  
  if (constructionStage < 4) {
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xffaa00, roughness: 0.5 });
    const cranePoleGeo = new THREE.CylinderGeometry(0.02, 0.02, 1.0, 6);
    const cranePole = new THREE.Mesh(cranePoleGeo, craneMat);
    cranePole.position.set(0.3, 0.5, 0.3);
    group.add(cranePole);
    
    const craneArmGeo = new THREE.BoxGeometry(0.4, 0.03, 0.03);
    const craneArm = new THREE.Mesh(craneArmGeo, craneMat);
    craneArm.position.set(0.1, 1.0, 0.3);
    group.add(craneArm);
  }
  
  return group;
}

function createBaseModel(teamColor: number): THREE.Group {
  const group = new THREE.Group();
  const wallColor = 0x8a8a8a;
  const roofColor = new THREE.Color(teamColor).multiplyScalar(0.8).getHex();
  const accentColor = new THREE.Color(teamColor).getHex();

  // Foundation - large platform covering 2x3 footprint
  const foundGeo = new THREE.BoxGeometry(1.98, 0.1, 2.98);
  const foundMat = new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 0.9 });
  const foundation = new THREE.Mesh(foundGeo, foundMat);
  foundation.position.y = 0.05;
  group.add(foundation);

  // Main building - left side (2x2 area)
  const mainWallGeo = new THREE.BoxGeometry(1.0, 0.9, 1.8);
  const mainWallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.7 });
  const mainWall = new THREE.Mesh(mainWallGeo, mainWallMat);
  mainWall.position.set(-0.3, 0.5, 0.2);
  group.add(mainWall);

  // Main roof - sloped
  const mainRoofGeo = new THREE.BoxGeometry(1.1, 0.12, 1.9);
  const mainRoofMat = new THREE.MeshStandardMaterial({ color: 0x3a3a3a, roughness: 0.6 });
  const mainRoof = new THREE.Mesh(mainRoofGeo, mainRoofMat);
  mainRoof.position.set(-0.3, 1.0, 0.2);
  group.add(mainRoof);

  // Accent stripe on main building
  const stripeGeo = new THREE.BoxGeometry(1.02, 0.15, 1.82);
  const stripeMat = new THREE.MeshStandardMaterial({ color: accentColor });
  const stripe = new THREE.Mesh(stripeGeo, stripeMat);
  stripe.position.set(-0.3, 0.35, 0.2);
  group.add(stripe);

  // Windows on main building front
  const winGeo = new THREE.BoxGeometry(0.18, 0.2, 0.06);
  const winMat = new THREE.MeshStandardMaterial({ color: 0x88ccff, emissive: 0x224466, emissiveIntensity: 0.4 });
  const winPositions = [[-0.5, 0.7], [-0.1, 0.7], [0.1, 0.7]];
  for (const [wx, wy] of winPositions) {
    const win = new THREE.Mesh(winGeo, winMat);
    win.position.set(wx, wy, -0.7);
    group.add(win);
  }

  // Side windows
  const sideWinGeo = new THREE.BoxGeometry(0.06, 0.2, 0.18);
  const sideWin1 = new THREE.Mesh(sideWinGeo, winMat);
  sideWin1.position.set(-0.8, 0.7, 0.2);
  group.add(sideWin1);
  const sideWin2 = new THREE.Mesh(sideWinGeo, winMat);
  sideWin2.position.set(0.2, 0.7, 0.2);
  group.add(sideWin2);

  // Main entrance door
  const doorGeo = new THREE.BoxGeometry(0.35, 0.5, 0.08);
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x3d2e1e });
  const mainDoor = new THREE.Mesh(doorGeo, doorMat);
  mainDoor.position.set(-0.3, 0.3, -0.7);
  group.add(mainDoor);

  // Parking garage - right side (2x1 area, open front)
  const garageFloorGeo = new THREE.BoxGeometry(0.9, 0.06, 0.9);
  const garageFloorMat = new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.95 });
  const garageFloor = new THREE.Mesh(garageFloorGeo, garageFloorMat);
  garageFloor.position.set(0.55, 0.08, -0.5);
  group.add(garageFloor);

  // Garage back wall
  const garageBackGeo = new THREE.BoxGeometry(0.9, 0.6, 0.08);
  const garageBackMat = new THREE.MeshStandardMaterial({ color: 0x5a5a5a, roughness: 0.8 });
  const garageBack = new THREE.Mesh(garageBackGeo, garageBackMat);
  garageBack.position.set(0.55, 0.35, -0.96);
  group.add(garageBack);

  // Garage left wall (partial - for entrance)
  const garageLeftGeo = new THREE.BoxGeometry(0.08, 0.6, 0.9);
  const garageLeft = new THREE.Mesh(garageLeftGeo, garageBackMat);
  garageLeft.position.set(0.04, 0.35, -0.5);
  group.add(garageLeft);

  // Garage right wall
  const garageRight = new THREE.Mesh(garageLeftGeo, garageBackMat);
  garageRight.position.set(1.06, 0.35, -0.5);
  group.add(garageRight);

  // Garage roof
  const garageRoofGeo = new THREE.BoxGeometry(1.0, 0.1, 1.0);
  const garageRoofMat = new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 0.7 });
  const garageRoof = new THREE.Mesh(garageRoofGeo, garageRoofMat);
  garageRoof.position.set(0.55, 0.7, -0.5);
  group.add(garageRoof);

  // "HARVESTER PARKING" sign
  const signGeo = new THREE.BoxGeometry(0.5, 0.15, 0.04);
  const signMat = new THREE.MeshStandardMaterial({ color: accentColor });
  const sign = new THREE.Mesh(signGeo, signMat);
  sign.position.set(0.55, 0.55, -0.05);
  group.add(sign);

  // Support pillar for garage
  const pillarGeo = new THREE.CylinderGeometry(0.04, 0.04, 0.7, 8);
  const pillarMat = new THREE.MeshStandardMaterial({ color: 0x666666 });
  const pillar = new THREE.Mesh(pillarGeo, pillarMat);
  pillar.position.set(0.04, 0.4, 0.0);
  group.add(pillar);

  // Radar dish on top
  const dishGeo = new THREE.SphereGeometry(0.15, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  const dishMat = new THREE.MeshStandardMaterial({ color: 0xcccccc, metalness: 0.6 });
  const dish = new THREE.Mesh(dishGeo, dishMat);
  dish.position.set(-0.3, 1.15, 0.2);
  group.add(dish);

  const dishStemGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.15);
  const dishStem = new THREE.Mesh(dishStemGeo, pillarMat);
  dishStem.position.set(-0.3, 1.05, 0.2);
  group.add(dishStem);

  // Antenna array
  const antGeo = new THREE.CylinderGeometry(0.015, 0.015, 0.5);
  const antMat = new THREE.MeshStandardMaterial({ color: 0x444444 });
  const antenna = new THREE.Mesh(antGeo, antMat);
  antenna.position.set(0.3, 1.2, 0.6);
  group.add(antenna);

  const antTopGeo = new THREE.SphereGeometry(0.03, 8, 8);
  const antTopMat = new THREE.MeshStandardMaterial({ color: 0xff0000, emissive: 0xff0000, emissiveIntensity: 0.5 });
  const antTop = new THREE.Mesh(antTopGeo, antTopMat);
  antTop.position.set(0.3, 1.45, 0.6);
  group.add(antTop);

  // Ground details - industrial elements
  const pipeGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.6, 8);
  const pipeMat = new THREE.MeshStandardMaterial({ color: 0x666666 });
  
  const pipe1 = new THREE.Mesh(pipeGeo, pipeMat);
  pipe1.rotation.z = Math.PI / 2;
  pipe1.position.set(-0.9, 0.35, 0.5);
  group.add(pipe1);

  const pipe2 = new THREE.Mesh(pipeGeo, pipeMat);
  pipe2.rotation.x = Math.PI / 2;
  pipe2.position.set(0.9, 0.35, 0.5);
  group.add(pipe2);

  // Warning stripes on garage entrance
  const stripeGeo2 = new THREE.BoxGeometry(0.08, 0.4, 0.02);
  const stripeMat2 = new THREE.MeshStandardMaterial({ color: 0xffaa00 });
  for (let i = 0; i < 3; i++) {
    const stripe = new THREE.Mesh(stripeGeo2, stripeMat2);
    stripe.position.set(0.04 + i * 0.35, 0.25, 0.01);
    group.add(stripe);
  }

  return group;
}

function createBarracksModel(teamColor: number, constructionStage: number = 4): THREE.Group {
  const group = new THREE.Group();
  const wallColor = 0x8b9dc3;
  const roofColor = new THREE.Color(teamColor).multiplyScalar(0.7).getHex();

  if (constructionStage >= 0) {
    const foundGeo = new THREE.BoxGeometry(1.95, 0.08, 1.95);
    const foundMat = new THREE.MeshStandardMaterial({ color: 0x4a4a4a, roughness: 0.9 });
    const foundation = new THREE.Mesh(foundGeo, foundMat);
    foundation.position.y = 0.03;
    group.add(foundation);
  }

  if (constructionStage >= 2) {
    const wallGeo = new THREE.BoxGeometry(1.6, 0.6, 1.6);
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.85, transparent: true, opacity: 0.75 });
    const walls = new THREE.Mesh(wallGeo, wallMat);
    walls.position.y = 0.35;
    group.add(walls);

    const trimGeo = new THREE.BoxGeometry(1.62, 0.08, 1.62);
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
    const trim = new THREE.Mesh(trimGeo, trimMat);
    trim.position.y = 0.68;
    group.add(trim);
  }

  if (constructionStage >= 3) {
    const roofGeo = new THREE.BoxGeometry(1.7, 0.15, 1.7);
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x2c2c2c, roughness: 0.7 });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = 0.8;
    group.add(roof);

    const edgeGeo = new THREE.BoxGeometry(1.75, 0.05, 1.75);
    const edgeMat = new THREE.MeshStandardMaterial({ color: roofColor });
    const edge = new THREE.Mesh(edgeGeo, edgeMat);
    edge.position.y = 0.88;
    group.add(edge);
  }

  if (constructionStage >= 4) {
    const doorGeo = new THREE.BoxGeometry(0.5, 0.55, 0.08);
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x1a1a1a });
    const door = new THREE.Mesh(doorGeo, doorMat);
    door.position.set(0, 0.32, -0.72);
    group.add(door);

    const frameGeo = new THREE.BoxGeometry(0.56, 0.6, 0.04);
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x555555 });
    const frame = new THREE.Mesh(frameGeo, frameMat);
    frame.position.set(0, 0.32, -0.74);
    group.add(frame);

    const winGeo = new THREE.BoxGeometry(0.25, 0.2, 0.06);
    const winMat = new THREE.MeshStandardMaterial({ color: 0x87ceeb, emissive: 0x1a3a52, emissiveIntensity: 0.5 });
    
    const winPositions = [[-0.5, 0.55], [0.5, 0.55], [-0.5, 0.15], [0.5, 0.15]];
    for (const [wx, wy] of winPositions) {
      const win = new THREE.Mesh(winGeo, winMat);
      win.position.set(wx, wy, 0.72);
      group.add(win);
    }

    const flagGeo = new THREE.BoxGeometry(0.3, 0.2, 0.02);
    const flagMat = new THREE.MeshStandardMaterial({ color: teamColor });
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(-0.6, 1.0, -0.72);
    group.add(flag);

    const poleGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.5);
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
    const pole = new THREE.Mesh(poleGeo, poleMat);
    pole.position.set(-0.6, 0.85, -0.72);
    group.add(pole);
  }

  if (constructionStage < 4) {
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xffaa00, roughness: 0.5 });
    const cranePoleGeo = new THREE.CylinderGeometry(0.025, 0.025, 1.8, 6);
    const cranePole = new THREE.Mesh(cranePoleGeo, craneMat);
    cranePole.position.set(0.5, 0.9, 0.5);
    group.add(cranePole);

    const craneArmGeo = new THREE.BoxGeometry(0.7, 0.05, 0.05);
    const craneArm = new THREE.Mesh(craneArmGeo, craneMat);
    craneArm.position.set(0.1, 1.8, 0.5);
    group.add(craneArm);

    const cableGeo = new THREE.CylinderGeometry(0.006, 0.006, 0.5, 4);
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x888888 });
    const cable = new THREE.Mesh(cableGeo, cableMat);
    cable.position.set(-0.25, 1.55, 0.5);
    group.add(cable);

    const hookGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const hook = new THREE.Mesh(hookGeo, craneMat);
    hook.position.set(-0.25, 1.3, 0.5);
    group.add(hook);
  }

  return group;
}

function createFactoryModel(teamColor: number, constructionStage: number = 4): THREE.Group {
  const group = new THREE.Group();
  const wallColor = 0x999999;
  const metalColor = 0x777777;
  const roofColor = new THREE.Color(teamColor).multiplyScalar(0.6).getHex();

  if (constructionStage >= 0) {
    // Foundation (2x2 footprint)
    const foundGeo = new THREE.BoxGeometry(1.95, 0.08, 1.95);
    const foundMat = new THREE.MeshStandardMaterial({ color: 0x444444, roughness: 0.8 });
    const foundation = new THREE.Mesh(foundGeo, foundMat);
    foundation.position.y = 0.03;
    group.add(foundation);
  }

  if (constructionStage >= 2) {
    const wallGeo = new THREE.BoxGeometry(1.5, 0.5, 1.5);
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.9, transparent: true, opacity: 0.7 });
    const walls = new THREE.Mesh(wallGeo, wallMat);
    walls.position.y = 0.31;
    group.add(walls);

    const chimneyGeo = new THREE.CylinderGeometry(0.15, 0.2, 0.8);
    const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x555555 });
    const chimney = new THREE.Mesh(chimneyGeo, chimneyMat);
    chimney.position.set(0.4, 0.4, -0.4);
    group.add(chimney);
  }

  if (constructionStage >= 3) {
    const roofGeo = new THREE.BoxGeometry(1.6, 0.06, 1.6);
    const roofMat = new THREE.MeshStandardMaterial({ color: roofColor, transparent: true, opacity: 0.8 });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = 0.58;
    group.add(roof);

    const ridgeGeo = new THREE.BoxGeometry(0.2, 0.08, 1.6);
    const ridge = new THREE.Mesh(ridgeGeo, roofMat);
    ridge.position.y = 0.63;
    group.add(ridge);
  }

  if (constructionStage >= 4) {
    const doorGeo = new THREE.BoxGeometry(0.5, 0.4, 0.04);
    const doorMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
    const door = new THREE.Mesh(doorGeo, doorMat);
    door.position.set(0, 0.24, -0.76);
    group.add(door);

    const bagGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.15, 6);
    const bagMat = new THREE.MeshStandardMaterial({ color: 0x9e8e6e, roughness: 1.0 });
    for (let i = -2; i <= 2; i++) {
      const bag = new THREE.Mesh(bagGeo, bagMat);
      bag.rotation.z = Math.PI / 2;
      bag.position.set(i * 0.15, 0.07, -0.85);
      group.add(bag);
    }
  }

  if (constructionStage >= 2) {
    const wallGeo = new THREE.BoxGeometry(1.4, 0.6, 1.4);
    const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.8, transparent: true, opacity: 0.7 });
    const walls = new THREE.Mesh(wallGeo, wallMat);
    walls.position.y = 0.36;
    group.add(walls);
  }

  if (constructionStage >= 3) {
    const roofGeo = new THREE.CylinderGeometry(0.75, 0.75, 1.45, 8, 1, false, 0, Math.PI);
    const roofMat = new THREE.MeshStandardMaterial({ color: metalColor, roughness: 0.7, metalness: 0.3, transparent: true, opacity: 0.8 });
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.rotation.z = Math.PI / 2;
    roof.rotation.y = Math.PI / 2;
    roof.position.y = 0.66;
    group.add(roof);
  }

  if (constructionStage >= 4) {
    const garageDoorGeo = new THREE.BoxGeometry(0.6, 0.45, 0.04);
    const garageDoorMat = new THREE.MeshStandardMaterial({ color: 0x4a4a4a });
    const garageDoor = new THREE.Mesh(garageDoorGeo, garageDoorMat);
    garageDoor.position.set(0, 0.29, -0.71);
    group.add(garageDoor);

    const lineGeo = new THREE.BoxGeometry(0.58, 0.01, 0.01);
    const lineMat = new THREE.MeshStandardMaterial({ color: 0x333333 });
    for (let i = 0; i < 4; i++) {
      const line = new THREE.Mesh(lineGeo, lineMat);
      line.position.set(0, 0.14 + i * 0.1, -0.73);
      group.add(line);
    }

    const chimneyGeo = new THREE.CylinderGeometry(0.08, 0.1, 0.5, 8);
    const chimneyMat = new THREE.MeshStandardMaterial({ color: 0x555555, roughness: 0.9 });
    const chimney = new THREE.Mesh(chimneyGeo, chimneyMat);
    chimney.position.set(0.45, 0.95, 0.35);
    group.add(chimney);

    const capGeo = new THREE.CylinderGeometry(0.1, 0.08, 0.04, 8);
    const cap = new THREE.Mesh(capGeo, chimneyMat);
    cap.position.set(0.45, 1.22, 0.35);
    group.add(cap);

    const chimney2 = new THREE.Mesh(chimneyGeo, chimneyMat);
    chimney2.position.set(0.25, 0.85, 0.35);
    chimney2.scale.set(0.7, 0.7, 0.7);
    group.add(chimney2);

    const pipeGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.8, 6);
    const pipeMat = new THREE.MeshStandardMaterial({ color: 0x996633, metalness: 0.3 });
    const pipe1 = new THREE.Mesh(pipeGeo, pipeMat);
    pipe1.position.set(0.72, 0.4, 0);
    group.add(pipe1);
    const pipe2 = new THREE.Mesh(pipeGeo, pipeMat);
    pipe2.position.set(0.72, 0.4, 0.3);
    group.add(pipe2);

    const stripeGeo = new THREE.BoxGeometry(1.42, 0.05, 1.42);
    const stripeMat = new THREE.MeshStandardMaterial({ color: teamColor });
    const stripe = new THREE.Mesh(stripeGeo, stripeMat);
    stripe.position.y = 0.64;
    group.add(stripe);
  }

  if (constructionStage < 4) {
    const craneMat = new THREE.MeshStandardMaterial({ color: 0xffaa00, roughness: 0.5 });
    const cranePoleGeo = new THREE.CylinderGeometry(0.02, 0.02, 1.8, 6);
    const cranePole = new THREE.Mesh(cranePoleGeo, craneMat);
    cranePole.position.set(0.6, 0.9, 0.6);
    group.add(cranePole);

    const craneArmGeo = new THREE.BoxGeometry(1.0, 0.04, 0.04);
    const craneArm = new THREE.Mesh(craneArmGeo, craneMat);
    craneArm.position.set(0.1, 1.8, 0.6);
    group.add(craneArm);

    const cableGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.6, 4);
    const cableMat = new THREE.MeshStandardMaterial({ color: 0x888888 });
    const cable = new THREE.Mesh(cableGeo, cableMat);
    cable.position.set(-0.3, 1.5, 0.6);
    group.add(cable);

    const hookGeo = new THREE.BoxGeometry(0.1, 0.1, 0.1);
    const hook = new THREE.Mesh(hookGeo, craneMat);
    hook.position.set(-0.3, 1.2, 0.6);
    group.add(hook);
  }

  return group;
}

function createHealthBar(): THREE.Group {
  const group = new THREE.Group();
  
  // Background (red)
  const bgGeo = new THREE.PlaneGeometry(0.4, 0.06);
  const bgMat = new THREE.MeshBasicMaterial({ color: 0xcc0000 });
  const bg = new THREE.Mesh(bgGeo, bgMat);
  bg.position.set(0, 0.8, 0);
  group.add(bg);
  
  // Foreground (green)
  const fgGeo = new THREE.PlaneGeometry(0.38, 0.04);
  const fgMat = new THREE.MeshBasicMaterial({ color: 0x00cc00 });
  const fg = new THREE.Mesh(fgGeo, fgMat);
  fg.position.set(0, 0.8, 0.001);
  group.add(fg);
  
  return group;
}

function createResourceModel(stage: number = 0): THREE.Group {
  const group = new THREE.Group();

  const crystalColor = 0xf1c40f;
  const crystalEmissive = 0xf39c12;
  
  const createCrystal = (x: number, z: number, height: number, radius: number, tilt: number, rotY: number) => {
    const geo = new THREE.ConeGeometry(radius, height, 5);
    const mat = new THREE.MeshStandardMaterial({
      color: crystalColor,
      emissive: crystalEmissive,
      emissiveIntensity: 0.3,
      roughness: 0.3,
      metalness: 0.2,
    });
    const crystal = new THREE.Mesh(geo, mat);
    crystal.position.set(x, height / 2, z);
    crystal.rotation.x = tilt;
    crystal.rotation.y = rotY;
    return crystal;
  };

  // Stage 0: Full cluster (5 crystals, tall)
  // Stage 1: 75% (4 crystals, slightly shorter)
  // Stage 2: 50% (3 crystals, medium)
  // Stage 3: 25% (2 crystals, short)
  // Stage 4: Empty (rock base only, no crystals)
  
  if (stage === 0) {
    group.add(createCrystal(0, 0, 0.45, 0.12, 0, 0));
    group.add(createCrystal(0.15, 0.08, 0.3, 0.08, 0.2, 0.5));
    group.add(createCrystal(-0.12, 0.1, 0.28, 0.07, -0.15, 1.2));
    group.add(createCrystal(0.05, -0.15, 0.25, 0.06, 0.1, 2.1));
    group.add(createCrystal(-0.1, -0.08, 0.2, 0.06, -0.2, 3.0));
  } else if (stage === 1) {
    group.add(createCrystal(0, 0, 0.38, 0.1, 0, 0));
    group.add(createCrystal(0.15, 0.08, 0.25, 0.07, 0.2, 0.5));
    group.add(createCrystal(-0.12, 0.1, 0.22, 0.06, -0.15, 1.2));
    group.add(createCrystal(0.05, -0.15, 0.2, 0.05, 0.1, 2.1));
  } else if (stage === 2) {
    group.add(createCrystal(0, 0, 0.3, 0.09, 0, 0));
    group.add(createCrystal(0.12, 0.06, 0.22, 0.06, 0.15, 0.8));
    group.add(createCrystal(-0.1, 0.08, 0.18, 0.05, -0.1, 1.5));
  } else if (stage === 3) {
    group.add(createCrystal(0, 0, 0.2, 0.07, 0, 0));
    group.add(createCrystal(0.08, 0.04, 0.15, 0.05, 0.1, 0.6));
  }

  // Rock base - gets slightly smaller as resource depletes
  const rockScale = stage === 4 ? 0.6 : 1.0 - stage * 0.08;
  const rockGeo = new THREE.DodecahedronGeometry(0.18 * rockScale, 0);
  const rockMat = new THREE.MeshStandardMaterial({ color: 0x7a6b5a, roughness: 1.0 });
  const rock = new THREE.Mesh(rockGeo, rockMat);
  rock.position.y = 0.05 * rockScale;
  rock.scale.set(1, 0.5, 1);
  group.add(rock);

  // Glow ring - fades as resource depletes
  if (stage < 4) {
    const glowOpacity = stage === 0 ? 0.3 : stage === 1 ? 0.2 : stage === 2 ? 0.12 : 0.06;
    const glowGeo = new THREE.RingGeometry(0.2, 0.3, 16);
    const glowMat = new THREE.MeshBasicMaterial({
      color: 0xf1c40f,
      transparent: true,
      opacity: glowOpacity,
      side: THREE.DoubleSide,
    });
    const glow = new THREE.Mesh(glowGeo, glowMat);
    glow.rotation.x = -Math.PI / 2;
    glow.position.y = 0.01;
    group.add(glow);
  }

  return group;
}


// ============================================
// Renderer Class
// ============================================

export class Renderer {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderer: THREE.WebGLRenderer;
  
  private entities = new Map<EntityId, RenderEntity>();
  private buildingsData = new Map<EntityId, RenderBuilding>();
  private resourcesData = new Map<EntityId, RenderResource>();
  private discoveredTiles = new Set<string>();
  
  // Fog of war - canvas-based smooth system
  private fogCanvas: HTMLCanvasElement | null = null;
  private fogCtx: CanvasRenderingContext2D | null = null;
  private fogTexture: THREE.CanvasTexture | null = null;
  private fogPlane: THREE.Mesh | null = null;
  
  private gridHelper: THREE.GridHelper | null = null;
  private selectionBox: THREE.Mesh | null = null;
  
  private mapSize = { width: 40, height: 30 };
  private myPlayerId: PlayerId = '';
  
  // Mouse tracking for edge panning
  private mouseInWindow = true;
  private isMouseOverMinimap = false;
  
  // Camera panning
  private cameraTarget = { x: 20, z: 15 };
  private mouseScreenPos = { x: 0.5, y: 0.5 };
  private panSpeed = 20;
  private edgeThreshold = 0.15;
  
  // Keyboard panning
  private keysPressed: Set<string>;
  
  // Projectiles
  private projectiles: Projectile[] = [];
  
  // Camera perspective settings
  private cameraHeight = 18;
  private cameraAngle = 55; // degrees from horizontal
  
  constructor(private container: HTMLElement) {
    // Load discovered tiles from localStorage
    this.loadDiscoveredTiles();
    
    // Scene
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x1a1a2e);
    
    // Camera (perspective for RTS-style angled view)
    const aspect = window.innerWidth / window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(45, aspect, 0.1, 200);
    this.cameraHeight = 18;
    this.cameraAngle = 55;
    this.updateCameraPosition();
    
    // Renderer
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.renderer.shadowMap.enabled = true;
    container.appendChild(this.renderer.domElement);
    
    // Lights - improved for better model visibility
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5);
    this.scene.add(ambientLight);
    
    const directionalLight = new THREE.DirectionalLight(0xffffff, 0.9);
    directionalLight.position.set(15, 30, 10);
    directionalLight.castShadow = true;
    this.scene.add(directionalLight);

    // Secondary fill light from opposite side
    const fillLight = new THREE.DirectionalLight(0x8888cc, 0.3);
    fillLight.position.set(-10, 20, -10);
    this.scene.add(fillLight);
    
    // Grid
    this.createGrid();
    
    // Create fog of war layer
    this.createFogOfWar();
    
    // Selection indicator
    this.createSelectionBox();
    
    // Handle resize
    window.addEventListener('resize', () => this.onResize());
    
    // Track mouse position for edge panning
    window.addEventListener('mousemove', (e) => {
      this.mouseScreenPos.x = e.clientX / window.innerWidth;
      this.mouseScreenPos.y = e.clientY / window.innerHeight;
      this.mouseInWindow = true;
    });
    
    // Stop panning when mouse leaves the window
    document.addEventListener('mouseleave', () => {
      this.mouseInWindow = false;
    });
    document.addEventListener('mouseenter', () => {
      this.mouseInWindow = true;
    });
    
    // Keyboard navigation (arrow keys + WASD)
    const keysPressed = new Set<string>();
    document.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) {
        keysPressed.add(e.key.toLowerCase());
        e.preventDefault();
      }
    });
    document.addEventListener('keyup', (e) => {
      keysPressed.delete(e.key.toLowerCase());
    });
    this.keysPressed = keysPressed;
  }

  private createGrid(): void {
    // Ground plane - more natural terrain color
    const groundGeometry = new THREE.PlaneGeometry(this.mapSize.width, this.mapSize.height);
    const groundMaterial = new THREE.MeshStandardMaterial({ 
      color: 0x3a4a2a,
      roughness: 0.95,
    });
    const ground = new THREE.Mesh(groundGeometry, groundMaterial);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set(this.mapSize.width / 2, -0.01, this.mapSize.height / 2);
    ground.receiveShadow = true;
    this.scene.add(ground);
    
    // Grid lines (subtle)
    const gridGeometry = new THREE.BufferGeometry();
    const gridVertices: number[] = [];
    
    for (let x = 0; x <= this.mapSize.width; x++) {
      gridVertices.push(x, 0, 0, x, 0, this.mapSize.height);
    }
    for (let y = 0; y <= this.mapSize.height; y++) {
      gridVertices.push(0, 0, y, this.mapSize.width, 0, y);
    }
    
    gridGeometry.setAttribute('position', new THREE.Float32BufferAttribute(gridVertices, 3));
    const gridMaterial = new THREE.LineBasicMaterial({ color: 0x4a5a3a, transparent: true, opacity: 0.25 });
    const gridLines = new THREE.LineSegments(gridGeometry, gridMaterial);
    this.scene.add(gridLines);
  }

  private createSelectionBox(): void {
    const geometry = new THREE.BoxGeometry(TILE_SIZE * 1.1, 0.1, TILE_SIZE * 1.1);
    const material = new THREE.MeshBasicMaterial({ 
      color: 0x00ff00, 
      transparent: true, 
      opacity: 0.5 
    });
    this.selectionBox = new THREE.Mesh(geometry, material);
    this.selectionBox.visible = false;
    this.scene.add(this.selectionBox);
  }

  private createFogOfWar(): void {
    const scale = 16;
    const canvasWidth = this.mapSize.width * scale;
    const canvasHeight = this.mapSize.height * scale;
    
    this.fogCanvas = document.createElement('canvas');
    this.fogCanvas.width = canvasWidth;
    this.fogCanvas.height = canvasHeight;
    this.fogCtx = this.fogCanvas.getContext('2d', { willReadFrequently: true })!;
    
    this.fogTexture = new THREE.CanvasTexture(this.fogCanvas);
    this.fogTexture.minFilter = THREE.LinearFilter;
    this.fogTexture.magFilter = THREE.LinearFilter;
    this.fogTexture.needsUpdate = true;
    
    const fogGeometry = new THREE.PlaneGeometry(this.mapSize.width, this.mapSize.height);
    const fogMaterial = new THREE.MeshBasicMaterial({
      map: this.fogTexture,
      transparent: true,
      depthWrite: false,
    });
    
    this.fogPlane = new THREE.Mesh(fogGeometry, fogMaterial);
    this.fogPlane.rotation.x = -Math.PI / 2;
    this.fogPlane.position.set(this.mapSize.width / 2, 0.02, this.mapSize.height / 2);
    this.scene.add(this.fogPlane);
    
    this.fogCtx.fillStyle = '#000000';
    this.fogCtx.fillRect(0, 0, canvasWidth, canvasHeight);
    this.fogTexture.needsUpdate = true;
  }

  setMapSize(width: number, height: number): void {
    this.mapSize = { width, height };
    
    // Recreate fog of war for new map size
    if (this.fogPlane) {
      this.scene.remove(this.fogPlane);
    }
    this.createFogOfWar();
  }

  setPlayerId(playerId: PlayerId): void {
    this.myPlayerId = playerId;
  }

  private getTeamColor(ownerId: PlayerId): number {
    return ownerId === this.myPlayerId ? 0x2196F3 : 0xf44336;
  }

  updateUnits(units: UnitState[]): void {
    const currentIds = new Set(units.map(u => u.id));
    
    // Remove entities that no longer exist
    for (const [id, entity] of this.entities) {
      if (!currentIds.has(id)) {
        this.scene.remove(entity.group);
        this.entities.delete(id);
      }
    }
    
    // Update or create entities
    for (const unit of units) {
      let entity = this.entities.get(unit.id);
      
      let speed: number;
      switch (unit.type) {
        case 'soldier': speed = GAME_CONSTANTS.SOLDIER.speed; break;
        case 'tank': speed = GAME_CONSTANTS.TANK.speed; break;
        case 'harvester': speed = GAME_CONSTANTS.HARVESTER.speed; break;
        default: speed = 1;
      }
      
      if (!entity) {
        const teamColor = this.getTeamColor(unit.ownerId);
        let group: THREE.Group;
        
        switch (unit.type) {
          case 'soldier':
            group = createSoldierModel(teamColor);
            break;
          case 'tank':
            group = createTankModel(teamColor);
            break;
          case 'harvester':
            group = createHarvesterModel(teamColor);
            break;
          default:
            group = createSoldierModel(teamColor);
        }
        
        group.position.set(
          unit.tile.x + 0.5,
          0,
          unit.tile.y + 0.5
        );
        
        this.scene.add(group);
        
        // Create health bar
        const healthBar = createHealthBar();
        group.add(healthBar);
        
        entity = {
          group,
          serverTile: { ...unit.tile },
          serverTargetTile: unit.targetTile ? { ...unit.targetTile } : undefined,
          serverMoveProgress: unit.moveProgress,
          displayX: unit.tile.x + 0.5,
          displayY: unit.tile.y + 0.5,
          currentAngle: 0,
          targetAngle: 0,
          speed,
          ownerId: unit.ownerId,
          type: unit.type,
          healthBar,
          currentHealth: unit.health,
          maxHealth: unit.maxHealth,
          lastAttackTick: unit.combatState?.lastAttackTick,
          combatTargetId: unit.combatState?.attackTargetId,
          isSelected: false,
        };
        this.entities.set(unit.id, entity);
      } else {
        // Check for attack to spawn projectile
        if (unit.combatState?.isAttacking && unit.combatState.attackTargetId) {
          const prevEntity = this.entities.get(unit.id);
          const prevAttackTick = prevEntity?.lastAttackTick;
          const currentAttackTick = unit.combatState.lastAttackTick;
          
          if (currentAttackTick && currentAttackTick !== prevAttackTick) {
            const targetUnit = this.entities.get(unit.combatState.attackTargetId);
            const targetBuilding = this.buildingsData.get(unit.combatState.attackTargetId);
            
            let targetX = 0, targetY = 0;
            
            if (targetUnit) {
              targetX = targetUnit.serverTile.x;
              targetY = targetUnit.serverTile.y;
              this.spawnProjectile(
                entity.serverTile.x,
                entity.serverTile.y,
                targetX,
                targetY
              );
            } else if (targetBuilding) {
              targetX = targetBuilding.tile.x;
              targetY = targetBuilding.tile.y;
              this.spawnProjectile(
                entity.serverTile.x,
                entity.serverTile.y,
                targetX,
                targetY
              );
            }
            
            // Rotate toward attack target
            if (targetX !== 0 || targetY !== 0) {
              const dx = targetX - entity.serverTile.x;
              const dy = targetY - entity.serverTile.y;
              entity.targetAngle = Math.atan2(-dx, -dy);
            }
          } else if (unit.combatState?.isAttacking && unit.combatState.attackTargetId) {
            // Already attacking - keep facing target
            const targetUnit = this.entities.get(unit.combatState.attackTargetId);
            const targetBuilding = this.buildingsData.get(unit.combatState.attackTargetId);
            
            if (targetUnit) {
              const dx = targetUnit.serverTile.x - entity.serverTile.x;
              const dy = targetUnit.serverTile.y - entity.serverTile.y;
              entity.targetAngle = Math.atan2(-dx, -dy);
            } else if (targetBuilding) {
              const dx = targetBuilding.tile.x - entity.serverTile.x;
              const dy = targetBuilding.tile.y - entity.serverTile.y;
              entity.targetAngle = Math.atan2(-dx, -dy);
            }
          }
        }
        
        // Update server state
        entity.serverTile = { ...unit.tile };
        entity.serverTargetTile = unit.targetTile ? { ...unit.targetTile } : undefined;
        entity.serverMoveProgress = unit.moveProgress;
        entity.speed = speed;
        
        // Update health
        entity.currentHealth = unit.health;
        entity.maxHealth = unit.maxHealth;
        
        // Update combat tracking
        entity.lastAttackTick = unit.combatState?.lastAttackTick;
        entity.combatTargetId = unit.combatState?.attackTargetId;
      }
    }
  }

  updateBuildings(buildings: BuildingState[]): void {
    const currentIds = new Set(buildings.map(b => b.id));
    
    // Remove buildings that no longer exist
    for (const [id, buildingData] of this.buildingsData) {
      if (!currentIds.has(id)) {
        this.scene.remove(buildingData.group);
        this.buildingsData.delete(id);
      }
    }
    
    // Update or create buildings
    for (const building of buildings) {
      // Skip rendering tile if there's a building on top of it
      if (building.type === 'tile') {
        const hasBuildingOnTop = buildings.some(b => 
          b.type !== 'tile' && 
          b.tile.x <= building.tile.x && 
          b.tile.x + (b.width || 1) > building.tile.x &&
          b.tile.y <= building.tile.y && 
          b.tile.y + (b.height || 1) > building.tile.y
        );
        if (hasBuildingOnTop) {
          // Remove existing tile model if it was previously rendered
          if (this.buildingsData.has(building.id)) {
            const oldData = this.buildingsData.get(building.id);
            if (oldData) {
              this.scene.remove(oldData.group);
            }
            this.buildingsData.delete(building.id);
          }
          continue;
        }
      }
      
      if (!this.buildingsData.has(building.id)) {
        const teamColor = this.getTeamColor(building.ownerId);
        let group: THREE.Group;

        const stage = building.constructionStage ?? 4;

        switch (building.type) {
          case 'base':
            group = createBaseModel(teamColor);
            break;
          case 'barracks':
            group = createBarracksModel(teamColor, stage);
            break;
          case 'factory':
            group = createFactoryModel(teamColor, stage);
            break;
          case 'turret':
            group = createTurretModel(teamColor, stage);
            break;
          case 'tile':
            group = createTileModel(teamColor);
            break;
          default:
            group = createBaseModel(teamColor);
        }

        group.position.set(
          building.tile.x + (building.width || 1) / 2,
          0,
          building.tile.y + (building.height || 1) / 2
        );

        if (building.type !== 'tile' && stage === 4) {
          const healthBar = createHealthBar();
          if (building.type === 'base') {
            healthBar.position.y = 1.0;
          } else {
            healthBar.position.y = 0.4;
          }
          group.add(healthBar);
        }

        this.scene.add(group);
        this.buildingsData.set(building.id, {
          group,
          tile: { ...building.tile },
          width: building.width || 1,
          height: building.height || 1,
          ownerId: building.ownerId,
          type: building.type,
          constructionStage: building.constructionStage,
        });
      } else {
        const bData = this.buildingsData.get(building.id);
        if (bData) {
          const stage = building.constructionStage ?? 4;
          const oldStage = bData.constructionStage ?? 4;
          
          if (stage !== oldStage) {
            this.scene.remove(bData.group);
            
            const teamColor = this.getTeamColor(building.ownerId);
            let newGroup: THREE.Group;
            
            switch (building.type) {
              case 'barracks':
                newGroup = createBarracksModel(teamColor, stage);
                break;
              case 'factory':
                newGroup = createFactoryModel(teamColor, stage);
                break;
              case 'turret':
                newGroup = createTurretModel(teamColor, stage);
                break;
              default:
                newGroup = bData.group;
            }
            
            newGroup.position.set(
              building.tile.x + (building.width || 1) / 2,
              0,
              building.tile.y + (building.height || 1) / 2
            );
            
            if (building.type !== 'tile' && stage === 4) {
              const healthBar = createHealthBar();
              if (building.type === 'base') {
                healthBar.position.y = 1.0;
              } else {
                healthBar.position.y = 0.4;
              }
              newGroup.add(healthBar);
            }
            
            this.scene.add(newGroup);
            this.buildingsData.set(building.id, {
              group: newGroup,
              tile: { ...building.tile },
              width: building.width || 1,
              height: building.height || 1,
              ownerId: building.ownerId,
              type: building.type,
              constructionStage: stage,
            });
          }
          
          if (building.type !== 'tile' && stage === 4) {
            const healthBarGroup = bData.group.children.find(c => c.children.length === 2 && c.position.y > 0);
            if (healthBarGroup) {
              const healthPercent = Math.max(0, building.health / building.maxHealth);
            const fg = healthBarGroup.children[1] as THREE.Mesh;
            if (fg && fg.scale) {
              fg.scale.x = healthPercent;
              fg.position.x = -0.19 * (1 - healthPercent); // Adjust position to scale from left
              const mat = fg.material as THREE.MeshBasicMaterial;
              if (healthPercent <= 0.25) {
                mat.color.setHex(0xff0000);
              } else if (healthPercent <= 0.5) {
                mat.color.setHex(0xffff00);
              } else {
                mat.color.setHex(0x00cc00);
              }
            }
          }
        }
      }
    }
  }
  }

  updateResources(resources: ResourceState[]): void {
    const currentIds = new Set(resources.map(r => r.id));
    
    // Remove resources that no longer exist
    for (const [id, resourceData] of this.resourcesData) {
      if (!currentIds.has(id)) {
        this.scene.remove(resourceData.group);
        this.resourcesData.delete(id);
      }
    }
    
    // Create new resources
    for (const resource of resources) {
      if (!this.resourcesData.has(resource.id)) {
        const group = createResourceModel(resource.stage);
        
        group.position.set(
          resource.tile.x + 0.5,
          0,
          resource.tile.y + 0.5
        );
        
        this.scene.add(group);
        this.resourcesData.set(resource.id, {
          group,
          tile: { ...resource.tile },
          stage: resource.stage,
        });
      } else {
        const rData = this.resourcesData.get(resource.id);
        if (rData && rData.stage !== resource.stage) {
          this.scene.remove(rData.group);
          
          const newGroup = createResourceModel(resource.stage);
          newGroup.position.set(
            resource.tile.x + 0.5,
            0,
            resource.tile.y + 0.5
          );
          
          this.scene.add(newGroup);
          this.resourcesData.set(resource.id, {
            group: newGroup,
            tile: { ...resource.tile },
            stage: resource.stage,
          });
        }
      }
    }
  }

  updateVisibility(visibility: Record<string, TileVisibility>): void {
    if (!this.fogCtx || !this.fogCanvas || !this.fogTexture) return;
    
    const scale = 16;
    const ctx = this.fogCtx;
    const w = this.fogCanvas.width;
    const h = this.fogCanvas.height;
    
    // Step 1: Fill with solid black (unexplored)
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, w, h);
    
    // Step 2: Draw discovered areas as semi-transparent overlay
    // This creates the "shroud" effect - you can see shapes but it's dark
    ctx.fillStyle = 'rgba(0, 0, 0, 0.5)';
    for (const key of this.discoveredTiles) {
      const [tx, ty] = key.split(',').map(Number);
      ctx.fillRect(tx * scale, ty * scale, scale, scale);
    }
    
    // Step 3: Erase fog for currently visible tiles
    // Draw large soft circles at each visible tile to create smooth transitions
    ctx.globalCompositeOperation = 'destination-out';
    
    for (const [key, tileVis] of Object.entries(visibility)) {
      if (!tileVis.visible) continue;
      
      const [tx, ty] = key.split(',').map(Number);
      const cx = tx * scale + scale / 2;
      const cy = ty * scale + scale / 2;
      const radius = scale * 1.2;
      
      // Simple solid circle - the blur will create the smooth edge
      ctx.beginPath();
      ctx.arc(cx, cy, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    
    // Step 4: Apply heavy blur to create smooth, organic fog edges
    ctx.globalCompositeOperation = 'source-over';
    ctx.filter = 'blur(12px)';
    ctx.drawImage(this.fogCanvas, 0, 0);
    ctx.filter = 'none';
    
    // Step 5: Second blur pass for even smoother edges
    ctx.filter = 'blur(8px)';
    ctx.drawImage(this.fogCanvas, 0, 0);
    ctx.filter = 'none';
    
    // Track new discoveries
    let newDiscovery = false;
    for (const key of Object.keys(visibility)) {
      if (visibility[key]?.visible && !this.discoveredTiles.has(key)) {
        this.discoveredTiles.add(key);
        newDiscovery = true;
      }
    }
    
    if (newDiscovery) {
      this.saveDiscoveredTiles();
    }
    
    this.fogTexture.needsUpdate = true;
  }

  // Save discovered tiles to localStorage
  private saveDiscoveredTiles(): void {
    try {
      localStorage.setItem('rts_discovered_tiles', JSON.stringify([...this.discoveredTiles]));
    } catch (e) {
      console.warn('Could not save discovered tiles:', e);
    }
  }

  // Load discovered tiles from localStorage
  private loadDiscoveredTiles(): void {
    try {
      const stored = localStorage.getItem('rts_discovered_tiles');
      if (stored) {
        const tiles = JSON.parse(stored);
        this.discoveredTiles = new Set(tiles);
        console.log(`📍 Loaded ${tiles.length} discovered tiles`);
      }
    } catch (e) {
      console.warn('Could not load discovered tiles:', e);
      this.discoveredTiles = new Set();
    }
  }

  setSelection(entityIds: EntityId[]): void {
    // Clear all selections first
    for (const entity of this.entities.values()) {
      if (entity.isSelected) {
        entity.isSelected = false;
        if (entity.selectionRing) {
          entity.group.remove(entity.selectionRing);
          entity.selectionRing = undefined;
        }
      }
    }
    
    // Set new selections
    for (const id of entityIds) {
      const entity = this.entities.get(id);
      if (entity) {
        entity.isSelected = true;
        
        // Create yellow selection ring
        const ringGeo = new THREE.RingGeometry(0.35, 0.45, 16);
        const ringMat = new THREE.MeshBasicMaterial({ 
          color: 0xffff00, 
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.8
        });
        const ring = new THREE.Mesh(ringGeo, ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.y = 0.02;
        entity.group.add(ring);
        entity.selectionRing = ring;
      }
    }
  }

  showSelectionAt(gridPos: GridPos, isValid?: boolean, width: number = 1, height: number = 1): void {
    if (this.selectionBox) {
      // Update scale to match building dimensions
      this.selectionBox.scale.set(width, 1, height);
      
      // Center the selection box based on dimensions
      this.selectionBox.position.set(gridPos.x + width / 2, 0.05, gridPos.y + height / 2);
      
      const material = this.selectionBox.material as THREE.MeshBasicMaterial;
      if (isValid === true) {
        material.color.setHex(0x00ff00);
      } else if (isValid === false) {
        material.color.setHex(0xff0000);
      } else {
        material.color.setHex(0xffffff);
      }
      
      this.selectionBox.visible = true;
    }
  }

  hideSelection(): void {
    if (this.selectionBox) {
      this.selectionBox.visible = false;
    }
  }

  // Update camera position based on target and angle
  private updateCameraPosition(): void {
    const angleRad = this.cameraAngle * Math.PI / 180;
    const offsetZ = this.cameraHeight / Math.tan(angleRad);
    
    this.camera.position.set(
      this.cameraTarget.x,
      this.cameraHeight,
      this.cameraTarget.z + offsetZ
    );
    this.camera.lookAt(this.cameraTarget.x, 0, this.cameraTarget.z);
  }

  // Camera edge panning - direct world X/Z mapping
  private updateCameraPanning(deltaTime: number): void {
    let panX = 0;
    let panZ = 0;
    
    const mx = this.mouseScreenPos.x;
    const my = this.mouseScreenPos.y;
    const threshold = this.edgeThreshold;
    
    if (mx < threshold) {
      panX = -(1 - mx / threshold);
    } else if (mx > 1 - threshold) {
      panX = (mx - (1 - threshold)) / threshold;
    }
    
    if (my < threshold) {
      panZ = -(1 - my / threshold);
    } else if (my > 1 - threshold) {
      panZ = (my - (1 - threshold)) / threshold;
    }
    
    if (panX === 0 && panZ === 0) return;
    
    const speed = this.panSpeed * deltaTime;
    this.cameraTarget.x += panX * speed;
    this.cameraTarget.z += panZ * speed;
    
    // Clamp to map bounds with some margin
    const margin = 3;
    this.cameraTarget.x = Math.max(margin, Math.min(this.mapSize.width - margin, this.cameraTarget.x));
    this.cameraTarget.z = Math.max(margin, Math.min(this.mapSize.height - margin, this.cameraTarget.z));
    
    this.updateCameraPosition();
  }

  // Camera keyboard panning (WASD + arrows)
  private updateKeyboardPanning(deltaTime: number): void {
    if (!this.keysPressed) return;
    
    let panX = 0;
    let panZ = 0;
    
    // Arrow keys or WASD
    if (this.keysPressed.has('w') || this.keysPressed.has('arrowup')) {
      panZ = -1;
    }
    if (this.keysPressed.has('s') || this.keysPressed.has('arrowdown')) {
      panZ = 1;
    }
    if (this.keysPressed.has('a') || this.keysPressed.has('arrowleft')) {
      panX = -1;
    }
    if (this.keysPressed.has('d') || this.keysPressed.has('arrowright')) {
      panX = 1;
    }
    
    if (panX === 0 && panZ === 0) return;
    
    const speed = this.panSpeed * deltaTime;
    this.cameraTarget.x += panX * speed;
    this.cameraTarget.z += panZ * speed;
    
    // Clamp to map bounds with some margin
    const margin = 3;
    this.cameraTarget.x = Math.max(margin, Math.min(this.mapSize.width - margin, this.cameraTarget.x));
    this.cameraTarget.z = Math.max(margin, Math.min(this.mapSize.height - margin, this.cameraTarget.z));
    
    this.updateCameraPosition();
  }

  setCameraTarget(x: number, y: number): void {
    this.cameraTarget.x = x;
    this.cameraTarget.z = y;
    this.updateCameraPosition();
  }

  setMouseOverMinimap(value: boolean): void {
    this.isMouseOverMinimap = value;
  }

  update(deltaTime: number): void {
    // --- Camera edge panning ---
    if (!this.isMouseOverMinimap && this.mouseInWindow) {
      this.updateCameraPanning(deltaTime);
    }
    
    // --- Camera keyboard panning (WASD + arrows) ---
    this.updateKeyboardPanning(deltaTime);
    
    // Interpolate entity positions smoothly toward server position
    for (const entity of this.entities.values()) {
      let serverX = entity.serverTile.x + 0.5;
      let serverY = entity.serverTile.y + 0.5;
      
      if (entity.serverTargetTile) {
        // Predict movement locally between server ticks to avoid stuttering
        entity.serverMoveProgress += entity.speed * deltaTime;

        const dx = Math.sign(entity.serverTargetTile.x - entity.serverTile.x);
        const dy = Math.sign(entity.serverTargetTile.y - entity.serverTile.y);
        
        const isDiagonal = dx !== 0 && dy !== 0;
        const tileCost = isDiagonal ? 1.414 : 1;
        const normalizedProgress = Math.min(entity.serverMoveProgress / tileCost, 1);
        
        serverX += dx * normalizedProgress;
        serverY += dy * normalizedProgress;
        
        // Calculate target angle from movement direction
        entity.targetAngle = Math.atan2(-dx, -dy);
      }
      
      const lerpFactor = Math.min(1, deltaTime * (entity.speed * 3 + 2));
      
      entity.displayX += (serverX - entity.displayX) * lerpFactor;
      entity.displayY += (serverY - entity.displayY) * lerpFactor;
      
      if (Math.abs(serverX - entity.displayX) < 0.01 && Math.abs(serverY - entity.displayY) < 0.01) {
        entity.displayX = serverX;
        entity.displayY = serverY;
      }
      
      // Smoothly interpolate rotation (shortest path around the circle)
      let angleDiff = entity.targetAngle - entity.currentAngle;
      // Normalize to [-PI, PI]
      while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
      while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;
      
      const rotLerp = Math.min(1, deltaTime * 8);
      entity.currentAngle += angleDiff * rotLerp;
      
      // Update group position and rotation
      entity.group.position.set(entity.displayX, 0, entity.displayY);
      entity.group.rotation.y = entity.currentAngle;
      
      // Update health bar
      if (entity.healthBar) {
        const healthPercent = Math.max(0, entity.currentHealth / entity.maxHealth);
        const fg = entity.healthBar.children[1] as THREE.Mesh;
        if (fg && fg.scale) {
          fg.scale.x = healthPercent;
          fg.position.x = -0.19 * (1 - healthPercent);
          const mat = fg.material as THREE.MeshBasicMaterial;
          if (healthPercent <= 0.25) {
            mat.color.setHex(0xff0000);
          } else if (healthPercent <= 0.5) {
            mat.color.setHex(0xffff00);
          } else {
            mat.color.setHex(0x00cc00);
          }
        }
      }
    }
    
    // Update projectiles
    this.updateProjectiles(deltaTime);
    
    // Render
    this.renderer.render(this.scene, this.camera);
  }

  private updateProjectiles(deltaTime: number): void {
    const toRemove: number[] = [];
    
    for (let i = 0; i < this.projectiles.length; i++) {
      const proj = this.projectiles[i];
      proj.progress += proj.speed * deltaTime;
      
      if (proj.progress >= 1) {
        toRemove.push(i);
        continue;
      }
      
      const x = proj.startPos.x + (proj.targetPos.x - proj.startPos.x) * proj.progress;
      const y = proj.startPos.y + (proj.targetPos.y - proj.startPos.y) * proj.progress + Math.sin(proj.progress * Math.PI) * 0.5;
      const z = proj.startPos.z + (proj.targetPos.z - proj.startPos.z) * proj.progress;
      
      proj.mesh.position.set(x, y, z);
    }
    
    for (let i = toRemove.length - 1; i >= 0; i--) {
      const idx = toRemove[i];
      this.scene.remove(this.projectiles[idx].mesh);
      this.projectiles.splice(idx, 1);
    }
  }

  spawnProjectile(fromX: number, fromY: number, toX: number, toY: number): void {
    const geometry = new THREE.SphereGeometry(0.04, 4, 4);
    const material = new THREE.MeshBasicMaterial({ color: 0xffff00 });
    const mesh = new THREE.Mesh(geometry, material);
    
    mesh.position.set(fromX + 0.5, 0.3, fromY + 0.5);
    this.scene.add(mesh);
    
    this.projectiles.push({
      mesh,
      startPos: new THREE.Vector3(fromX + 0.5, 0.3, fromY + 0.5),
      targetPos: new THREE.Vector3(toX + 0.5, 0.3, toY + 0.5),
      progress: 0,
      speed: 4,
    });
  }

  screenToGrid(screenX: number, screenY: number): GridPos | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const x = ((screenX - rect.left) / rect.width) * 2 - 1;
    const y = -((screenY - rect.top) / rect.height) * 2 + 1;
    
    const raycaster = new THREE.Raycaster();
    raycaster.setFromCamera(new THREE.Vector2(x, y), this.camera);
    
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const intersection = new THREE.Vector3();
    raycaster.ray.intersectPlane(plane, intersection);
    
    if (intersection) {
      const gridX = Math.floor(intersection.x);
      const gridY = Math.floor(intersection.z);
      
      if (gridX >= 0 && gridX < this.mapSize.width &&
          gridY >= 0 && gridY < this.mapSize.height) {
        return { x: gridX, y: gridY };
      }
    }
    
    return null;
  }

  getEntityAtGrid(gridPos: GridPos): EntityId | null {
    for (const [id, entity] of this.entities) {
      if (entity.serverTile.x === gridPos.x && entity.serverTile.y === gridPos.y) {
        return id;
      }
    }
    return null;
  }

  getBuildingAtGrid(gridPos: GridPos): { id: EntityId; type: string; ownerId: PlayerId } | null {
    for (const [id, building] of this.buildingsData) {
      const width = building.width || 1;
      const height = building.height || 1;
      if (gridPos.x >= building.tile.x && gridPos.x < building.tile.x + width &&
          gridPos.y >= building.tile.y && gridPos.y < building.tile.y + height) {
        return { id, type: building.type, ownerId: building.ownerId };
      }
    }
    return null;
  }

  getResourceAtGrid(gridPos: GridPos): EntityId | null {
    for (const [id, resource] of this.resourcesData) {
      if (resource.tile.x === gridPos.x && resource.tile.y === gridPos.y) {
        return id;
      }
    }
    return null;
  }

  private onResize(): void {
    const aspect = window.innerWidth / window.innerHeight;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  }

  getCanvas(): HTMLCanvasElement {
    return this.renderer.domElement;
  }
}
