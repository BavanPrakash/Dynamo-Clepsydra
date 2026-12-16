const LEVEL_2_WORLD_BOUNDS = Object.freeze({
  minX: 0,
  minY: 0,
  maxX: 1280,
  maxY: 720
});

const LEVEL_2_WALKABLE_BOUNDS = Object.freeze({
  minX: 64,
  minY: 56,
  maxX: 1216,
  maxY: 664
});

const LEVEL_2_WORLD_LAYOUT = Object.freeze({
  id: 'layout-level-2-silted-siphon',
  worldBounds: LEVEL_2_WORLD_BOUNDS,
  walkableBounds: LEVEL_2_WALKABLE_BOUNDS,
  background: Object.freeze({
    enableButtresses: true,
    buttressSpacingX: 128,
    buttressSpacingY: 120
  }),
  floor: Object.freeze({
    tileSize: 40,
    seed: 2048,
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
      Object.freeze({ id: 'l2-pillar-nw', x: 200, y: 140, size: 36 }),
      Object.freeze({ id: 'l2-pillar-ne', x: 1080, y: 140, size: 36 }),
      Object.freeze({ id: 'l2-pillar-sw', x: 200, y: 580, size: 36 }),
      Object.freeze({ id: 'l2-pillar-se', x: 1080, y: 580, size: 36 })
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
    particleCount: 40,
    seed: 4096,
    bounds: LEVEL_2_WORLD_BOUNDS
  }),
  foreground: Object.freeze({
    cornerTrusses: true
  })
});

/**
 * Playable Campaign Level 2 — The Silted Siphon.
 * Expanded 1280x720 vault introducing twin sequential siphon routing,
 * dual manual sluice gates, flywheel charging, and the 3-second Trailing Shadow hazard.
 */
export const LEVEL_2_SILTED_SIPHON = Object.freeze({
  number: 2,
  id: 'level-2-silted-siphon',
  name: 'The Silted Siphon',
  subtitle: 'Twin Sluice Vault',
  worldLayout: LEVEL_2_WORLD_LAYOUT,
  camera: Object.freeze({
    worldBounds: LEVEL_2_WORLD_BOUNDS
  }),
  player: Object.freeze({
    spawnX: 180,
    spawnY: 500,
    facingX: 1,
    facingY: 0
  }),
  flywheel: Object.freeze({
    initialEnergy: 10
  }),
  shadow: Object.freeze({
    enabled: true,
    worldBounds: LEVEL_2_WALKABLE_BOUNDS
  }),
  torque: Object.freeze({
    enabled: false
  }),
  vessels: Object.freeze([
    Object.freeze({
      id: 'l2-vessel-west',
      name: 'West Silt Reservoir',
      x: 320,
      y: 200,
      currentLevel: 90,
      targetLevel: 50,
      enabled: true
    }),
    Object.freeze({
      id: 'l2-vessel-mid',
      name: 'Central Settling Basin',
      x: 640,
      y: 200,
      currentLevel: 40,
      targetLevel: 50,
      enabled: true
    }),
    Object.freeze({
      id: 'l2-vessel-east',
      name: 'East Outlet Basin',
      x: 960,
      y: 200,
      currentLevel: 20,
      targetLevel: 50,
      enabled: true
    })
  ]),
  siphons: Object.freeze([
    Object.freeze({
      id: 'l2-siphon-west-mid',
      name: 'West Relay Siphon',
      sourceId: 'l2-vessel-west',
      destinationId: 'l2-vessel-mid',
      flowRate: 14,
      flowCoefficient: 0.45,
      enabled: true
    }),
    Object.freeze({
      id: 'l2-siphon-mid-east',
      name: 'East Outlet Siphon',
      sourceId: 'l2-vessel-mid',
      destinationId: 'l2-vessel-east',
      flowRate: 14,
      flowCoefficient: 0.45,
      enabled: true
    })
  ]),
  gates: Object.freeze([
    Object.freeze({
      id: 'l2-gate-west',
      name: 'West Relay Gate',
      x: 480,
      y: 200,
      orientation: 'horizontal',
      siphonIds: Object.freeze(['l2-siphon-west-mid']),
      open: false,
      enabled: true
    }),
    Object.freeze({
      id: 'l2-gate-east',
      name: 'East Outlet Gate',
      x: 800,
      y: 200,
      orientation: 'horizontal',
      siphonIds: Object.freeze(['l2-siphon-mid-east']),
      open: false,
      enabled: true
    })
  ]),
  interactables: Object.freeze([
    Object.freeze({
      id: 'l2-exit-valve',
      type: 'exit',
      x: 640,
      y: 540,
      range: 72,
      priority: 2,
      name: 'Vault Outlet Valve',
      prompt: 'Engage Outlet Valve',
      onInteract: () => ({ success: true, message: 'Vault Stabilized' })
    })
  ]),
  puzzle: Object.freeze({
    id: 'level-2-puzzle',
    name: 'The Silted Siphon',
    description:
      'Open both sluice gates to equalize all three basins, charge the dynamo, and seal the outlet while outpacing your shadow.',
    objectives: Object.freeze([
      Object.freeze({
        id: 'open-west-sluice',
        title: 'Open West Sluice',
        required: true,
        sticky: false,
        conditions: Object.freeze([
          Object.freeze({ type: 'gateState', gateId: 'l2-gate-west', open: true })
        ])
      }),
      Object.freeze({
        id: 'open-east-sluice',
        title: 'Open East Sluice',
        required: true,
        sticky: false,
        conditions: Object.freeze([
          Object.freeze({ type: 'gateState', gateId: 'l2-gate-east', open: true })
        ])
      }),
      Object.freeze({
        id: 'charge-dynamo',
        title: 'Charge the Dynamo',
        required: true,
        sticky: true,
        conditions: Object.freeze([Object.freeze({ type: 'flywheelEnergy', minEnergy: 40 })])
      }),
      Object.freeze({
        id: 'equalize-conduits',
        title: 'Equalize the Conduits',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['open-west-sluice', 'open-east-sluice']),
        conditionMode: 'all',
        conditions: Object.freeze([
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l2-vessel-west' }),
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l2-vessel-mid' }),
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l2-vessel-east' })
        ])
      }),
      Object.freeze({
        id: 'seal-vault-outlet',
        title: 'Seal the Vault Outlet',
        required: true,
        sticky: true,
        dependsOn: Object.freeze(['charge-dynamo', 'equalize-conduits']),
        conditions: Object.freeze([
          Object.freeze({ type: 'interactionTriggered', interactableId: 'l2-exit-valve' })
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
