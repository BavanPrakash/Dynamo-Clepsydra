const LEVEL_3_WORLD_BOUNDS = Object.freeze({
  minX: 0,
  minY: 0,
  maxX: 1280,
  maxY: 720
});

const LEVEL_3_WALKABLE_BOUNDS = Object.freeze({
  minX: 64,
  minY: 56,
  maxX: 1216,
  maxY: 664
});

const LEVEL_3_WORLD_LAYOUT = Object.freeze({
  id: 'layout-level-3-counterweight-vault',
  worldBounds: LEVEL_3_WORLD_BOUNDS,
  walkableBounds: LEVEL_3_WALKABLE_BOUNDS,
  background: Object.freeze({
    enableButtresses: true,
    buttressSpacingX: 128,
    buttressSpacingY: 120
  }),
  floor: Object.freeze({
    tileSize: 40,
    seed: 3072,
    drainageChannels: Object.freeze([
      Object.freeze({ x: 622, y: 56, width: 36, height: 608 }),
      Object.freeze({ x: 64, y: 344, width: 1152, height: 32 })
    ]),
    turbinePit: Object.freeze({
      x: 640,
      y: 360,
      radius: 51,
      ringRadii: Object.freeze([148, 118, 84, 52]),
      tickCount: 24
    })
  }),
  structures: Object.freeze({
    wallThickness: 22,
    platforms: Object.freeze([
      Object.freeze({ x: 116, y: 268, width: 120, height: 184 }),
      Object.freeze({ x: 1044, y: 268, width: 120, height: 184 })
    ]),
    pillars: Object.freeze([
      Object.freeze({ id: 'l3-pillar-nw', x: 200, y: 140, size: 36 }),
      Object.freeze({ id: 'l3-pillar-ne', x: 1080, y: 140, size: 36 }),
      Object.freeze({ id: 'l3-pillar-sw', x: 200, y: 580, size: 36 }),
      Object.freeze({ id: 'l3-pillar-se', x: 1080, y: 580, size: 36 })
    ])
  }),
  machinery: Object.freeze({
    pipes: Object.freeze([
      Object.freeze({ x1: 236, y1: 324, x2: 500, y2: 324, thickness: 9 }),
      Object.freeze({ x1: 236, y1: 396, x2: 500, y2: 396, thickness: 9 }),
      Object.freeze({ x1: 780, y1: 324, x2: 1044, y2: 324, thickness: 9 }),
      Object.freeze({ x1: 780, y1: 396, x2: 1044, y2: 396, thickness: 9 })
    ]),
    flanges: Object.freeze([
      Object.freeze({ x: 292, y: 324, horizontal: true, size: 16 }),
      Object.freeze({ x: 292, y: 396, horizontal: true, size: 16 }),
      Object.freeze({ x: 988, y: 324, horizontal: true, size: 16 }),
      Object.freeze({ x: 988, y: 396, horizontal: true, size: 16 })
    ]),
    manifolds: Object.freeze([
      Object.freeze({ x: 460, y: 74 }),
      Object.freeze({ x: 820, y: 74 }),
      Object.freeze({ x: 460, y: 646 }),
      Object.freeze({ x: 820, y: 646 })
    ]),
    stator: Object.freeze({
      x: 640,
      y: 360,
      radius: 48,
      rotorRadius: 32,
      rotorTeeth: 12,
      rotorSpeed: 0.3
    }),
    conduits: Object.freeze([
      Object.freeze({ x1: 640, y1: 66, x2: 640, y2: 306 }),
      Object.freeze({ x1: 640, y1: 414, x2: 640, y2: 654 }),
      Object.freeze({ x1: 76, y1: 360, x2: 586, y2: 360 }),
      Object.freeze({ x1: 694, y1: 360, x2: 1204, y2: 360 })
    ]),
    gears: Object.freeze([
      Object.freeze({ x: 176, y: 314, radius: 24, teeth: 10, speed: 0.45, phase: 0, variant: 'brass' }),
      Object.freeze({ x: 176, y: 360, radius: 18, teeth: 8, speed: -0.5625, phase: 0.2, variant: 'copper' }),
      Object.freeze({ x: 1104, y: 360, radius: 18, teeth: 8, speed: 0.5625, phase: 0, variant: 'copper' }),
      Object.freeze({ x: 1104, y: 406, radius: 24, teeth: 10, speed: -0.45, phase: 0.15, variant: 'brass' })
    ]),
    coils: Object.freeze([
      Object.freeze({ x: 536, y: 289, invertPulse: false }),
      Object.freeze({ x: 744, y: 289, invertPulse: true }),
      Object.freeze({ x: 536, y: 431, invertPulse: true }),
      Object.freeze({ x: 744, y: 431, invertPulse: false })
    ])
  }),
  lighting: Object.freeze({
    enableShadows: true,
    enableLights: true,
    ambientOpacity: 0.42,
    glowIntensity: 0.55,
    turbineBlooms: Object.freeze([Object.freeze({ x: 640, y: 360, size: 260 })]),
    coilLights: Object.freeze([
      Object.freeze({ x: 536, y: 289 }),
      Object.freeze({ x: 744, y: 289 }),
      Object.freeze({ x: 536, y: 431 }),
      Object.freeze({ x: 744, y: 431 })
    ]),
    sconces: Object.freeze([
      Object.freeze({ x: 200, y: 140 }),
      Object.freeze({ x: 1080, y: 140 }),
      Object.freeze({ x: 200, y: 580 }),
      Object.freeze({ x: 1080, y: 580 })
    ]),
    platformShadows: Object.freeze([
      Object.freeze({ x: 124, y: 276, width: 120, height: 184 }),
      Object.freeze({ x: 1052, y: 276, width: 120, height: 184 })
    ]),
    pillarShadows: Object.freeze([
      Object.freeze({ x: 188, y: 130, width: 38, height: 38 }),
      Object.freeze({ x: 1068, y: 130, width: 38, height: 38 }),
      Object.freeze({ x: 188, y: 570, width: 38, height: 38 }),
      Object.freeze({ x: 1068, y: 570, width: 38, height: 38 })
    ])
  }),
  atmosphere: Object.freeze({
    fogOpacity: 0.24,
    fogSpeed: 12,
    particleCount: 42,
    seed: 6144,
    bounds: LEVEL_3_WORLD_BOUNDS
  }),
  foreground: Object.freeze({
    cornerTrusses: true
  })
});

/**
 * Playable Campaign Level 3 — The Counterweight Vault.
 * Intermediate 1280x720 chamber introducing a three-stage gravity counterweight cascade
 * across four vessels with distinct capacity ceilings and active 3-second Trailing Shadow.
 */
export const LEVEL_3_COUNTERWEIGHT_VAULT = Object.freeze({
  number: 3,
  id: 'level-3-counterweight-vault',
  name: 'The Counterweight Vault',
  subtitle: 'Three-Stage Counterweight Cascade',
  worldLayout: LEVEL_3_WORLD_LAYOUT,
  camera: Object.freeze({
    worldBounds: LEVEL_3_WORLD_BOUNDS
  }),
  player: Object.freeze({
    spawnX: 180,
    spawnY: 360,
    facingX: 1,
    facingY: 0
  }),
  flywheel: Object.freeze({
    initialEnergy: 15
  }),
  shadow: Object.freeze({
    enabled: true,
    worldBounds: LEVEL_3_WALKABLE_BOUNDS
  }),
  torque: Object.freeze({
    enabled: false
  }),
  vessels: Object.freeze([
    Object.freeze({
      id: 'l3-head-tank',
      name: 'Central Head Tank',
      x: 640,
      y: 150,
      minCapacity: 0,
      maxCapacity: 100,
      currentLevel: 100,
      targetLevel: 30,
      enabled: true
    }),
    Object.freeze({
      id: 'l3-cw-west',
      name: 'West Counterweight Basin',
      x: 320,
      y: 220,
      minCapacity: 0,
      maxCapacity: 55,
      currentLevel: 10,
      targetLevel: 55,
      enabled: true
    }),
    Object.freeze({
      id: 'l3-cw-east',
      name: 'East Counterweight Basin',
      x: 960,
      y: 220,
      minCapacity: 0,
      maxCapacity: 45,
      currentLevel: 35,
      targetLevel: 45,
      enabled: true
    }),
    Object.freeze({
      id: 'l3-sump-south',
      name: 'Southern Sump Basin',
      x: 640,
      y: 560,
      minCapacity: 0,
      maxCapacity: 100,
      currentLevel: 15,
      targetLevel: 30,
      enabled: true
    })
  ]),
  siphons: Object.freeze([
    Object.freeze({
      id: 'l3-siphon-west',
      name: 'West Counterweight Siphon',
      sourceId: 'l3-head-tank',
      destinationId: 'l3-cw-west',
      flowRate: 18,
      flowCoefficient: 0.6,
      enabled: true
    }),
    Object.freeze({
      id: 'l3-siphon-east',
      name: 'East Counterweight Siphon',
      sourceId: 'l3-head-tank',
      destinationId: 'l3-cw-east',
      flowRate: 18,
      flowCoefficient: 0.6,
      enabled: true
    }),
    Object.freeze({
      id: 'l3-siphon-sump',
      name: 'Southern Sump Siphon',
      sourceId: 'l3-head-tank',
      destinationId: 'l3-sump-south',
      flowRate: 16,
      flowCoefficient: 0.5,
      enabled: true
    })
  ]),
  gates: Object.freeze([
    Object.freeze({
      id: 'l3-gate-west',
      name: 'West Counterweight Gate',
      x: 480,
      y: 185,
      orientation: 'horizontal',
      siphonIds: Object.freeze(['l3-siphon-west']),
      open: false,
      enabled: true
    }),
    Object.freeze({
      id: 'l3-gate-east',
      name: 'East Counterweight Gate',
      x: 800,
      y: 185,
      orientation: 'horizontal',
      siphonIds: Object.freeze(['l3-siphon-east']),
      open: false,
      enabled: true
    }),
    Object.freeze({
      id: 'l3-gate-sump',
      name: 'Southern Sump Gate',
      x: 740,
      y: 360,
      orientation: 'vertical',
      siphonIds: Object.freeze(['l3-siphon-sump']),
      open: false,
      enabled: true
    })
  ]),
  interactables: Object.freeze([
    Object.freeze({
      id: 'l3-vault-exit',
      type: 'exit',
      x: 1080,
      y: 360,
      range: 72,
      priority: 2,
      name: 'Foundry Passage Lock',
      prompt: 'Unlock Foundry Passage',
      onInteract: () => ({ success: true, message: 'Foundry Passage Unlocked' })
    })
  ]),
  puzzle: Object.freeze({
    id: 'level-3-puzzle',
    name: 'The Counterweight Vault',
    description:
      'Balance the west counterweight, east counterweight, and southern sump in sequence, charge the flywheel, and unlock the foundry passage.',
    objectives: Object.freeze([
      Object.freeze({
        id: 'open-west-counterweight',
        title: 'Open West Counterweight Gate',
        required: true,
        sticky: false,
        conditions: Object.freeze([
          Object.freeze({ type: 'gateState', gateId: 'l3-gate-west', open: true })
        ])
      }),
      Object.freeze({
        id: 'balance-west-counterweight',
        title: 'Balance West Counterweight',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['open-west-counterweight']),
        conditions: Object.freeze([
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l3-cw-west' })
        ])
      }),
      Object.freeze({
        id: 'open-east-counterweight',
        title: 'Open East Counterweight Gate',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['balance-west-counterweight']),
        conditions: Object.freeze([
          Object.freeze({ type: 'gateState', gateId: 'l3-gate-east', open: true })
        ])
      }),
      Object.freeze({
        id: 'balance-east-counterweight',
        title: 'Balance East Counterweight',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['open-east-counterweight']),
        conditions: Object.freeze([
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l3-cw-east' })
        ])
      }),
      Object.freeze({
        id: 'open-sump-drain',
        title: 'Open Southern Sump Gate',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['balance-east-counterweight']),
        conditions: Object.freeze([
          Object.freeze({ type: 'gateState', gateId: 'l3-gate-sump', open: true })
        ])
      }),
      Object.freeze({
        id: 'stabilize-counterweights',
        title: 'Stabilize All Counterweights',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['open-sump-drain']),
        conditionMode: 'all',
        conditions: Object.freeze([
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l3-head-tank' }),
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l3-cw-west' }),
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l3-cw-east' }),
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l3-sump-south' })
        ])
      }),
      Object.freeze({
        id: 'charge-vault-flywheel',
        title: 'Charge Vault Flywheel',
        required: true,
        sticky: true,
        conditions: Object.freeze([Object.freeze({ type: 'flywheelEnergy', minEnergy: 55 })])
      }),
      Object.freeze({
        id: 'unlock-vault-exit',
        title: 'Unlock Foundry Passage',
        required: true,
        sticky: true,
        dependsOn: Object.freeze(['stabilize-counterweights', 'charge-vault-flywheel']),
        conditions: Object.freeze([
          Object.freeze({ type: 'interactionTriggered', interactableId: 'l3-vault-exit' })
        ])
      })
    ]),
    failureConditions: Object.freeze([
      Object.freeze({
        type: 'shadowCaught',
        reason: 'Your three-second shadow caught up to you.'
      })
    ])
  })
});
