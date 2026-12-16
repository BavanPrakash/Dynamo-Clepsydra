const LEVEL_5_WORLD_BOUNDS = Object.freeze({
  minX: 0,
  minY: 0,
  maxX: 1440,
  maxY: 810
});

const LEVEL_5_WALKABLE_BOUNDS = Object.freeze({
  minX: 72,
  minY: 64,
  maxX: 1368,
  maxY: 746
});

const LEVEL_5_WORLD_LAYOUT = Object.freeze({
  id: 'layout-level-5-heart-of-dynamo',
  worldBounds: LEVEL_5_WORLD_BOUNDS,
  walkableBounds: LEVEL_5_WALKABLE_BOUNDS,
  background: Object.freeze({
    enableButtresses: true,
    buttressSpacingX: 144,
    buttressSpacingY: 135
  }),
  floor: Object.freeze({
    tileSize: 40,
    seed: 5120,
    drainageChannels: Object.freeze([
      Object.freeze({ x: 702, y: 64, width: 36, height: 682 }),
      Object.freeze({ x: 72, y: 389, width: 1296, height: 32 }),
      Object.freeze({ x: 344, y: 184, width: 32, height: 442 }),
      Object.freeze({ x: 1064, y: 184, width: 32, height: 442 })
    ]),
    turbinePit: Object.freeze({
      x: 720,
      y: 405,
      radius: 54,
      ringRadii: Object.freeze([158, 126, 90, 56]),
      tickCount: 28
    })
  }),
  structures: Object.freeze({
    wallThickness: 24,
    platforms: Object.freeze([
      Object.freeze({ x: 120, y: 313, width: 128, height: 184 }),
      Object.freeze({ x: 1192, y: 313, width: 128, height: 184 })
    ]),
    pillars: Object.freeze([
      Object.freeze({ id: 'l5-pillar-nw', x: 220, y: 150, size: 36 }),
      Object.freeze({ id: 'l5-pillar-ne', x: 1220, y: 150, size: 36 }),
      Object.freeze({ id: 'l5-pillar-sw', x: 220, y: 660, size: 36 }),
      Object.freeze({ id: 'l5-pillar-se', x: 1220, y: 660, size: 36 })
    ])
  }),
  machinery: Object.freeze({
    pipes: Object.freeze([
      Object.freeze({ x1: 248, y1: 365, x2: 560, y2: 365, thickness: 9 }),
      Object.freeze({ x1: 248, y1: 445, x2: 560, y2: 445, thickness: 9 }),
      Object.freeze({ x1: 880, y1: 365, x2: 1192, y2: 365, thickness: 9 }),
      Object.freeze({ x1: 880, y1: 445, x2: 1192, y2: 445, thickness: 9 })
    ]),
    flanges: Object.freeze([
      Object.freeze({ x: 304, y: 365, horizontal: true, size: 16 }),
      Object.freeze({ x: 304, y: 445, horizontal: true, size: 16 }),
      Object.freeze({ x: 1136, y: 365, horizontal: true, size: 16 }),
      Object.freeze({ x: 1136, y: 445, horizontal: true, size: 16 })
    ]),
    manifolds: Object.freeze([
      Object.freeze({ x: 520, y: 82 }),
      Object.freeze({ x: 920, y: 82 }),
      Object.freeze({ x: 520, y: 728 }),
      Object.freeze({ x: 920, y: 728 })
    ]),
    stator: Object.freeze({
      x: 720,
      y: 405,
      radius: 48,
      rotorRadius: 32,
      rotorTeeth: 12,
      rotorSpeed: 0.42
    }),
    conduits: Object.freeze([
      Object.freeze({ x1: 720, y1: 72, x2: 720, y2: 348 }),
      Object.freeze({ x1: 720, y1: 462, x2: 720, y2: 738 }),
      Object.freeze({ x1: 84, y1: 405, x2: 662, y2: 405 }),
      Object.freeze({ x1: 778, y1: 405, x2: 1356, y2: 405 })
    ]),
    gears: Object.freeze([
      Object.freeze({ x: 184, y: 357, radius: 24, teeth: 10, speed: 0.52, phase: 0, variant: 'brass' }),
      Object.freeze({ x: 184, y: 405, radius: 18, teeth: 8, speed: -0.65, phase: 0.2, variant: 'copper' }),
      Object.freeze({ x: 1256, y: 405, radius: 18, teeth: 8, speed: 0.65, phase: 0, variant: 'copper' }),
      Object.freeze({ x: 1256, y: 453, radius: 24, teeth: 10, speed: -0.52, phase: 0.15, variant: 'brass' })
    ]),
    coils: Object.freeze([
      Object.freeze({ x: 612, y: 332, invertPulse: false }),
      Object.freeze({ x: 828, y: 332, invertPulse: true }),
      Object.freeze({ x: 612, y: 478, invertPulse: true }),
      Object.freeze({ x: 828, y: 478, invertPulse: false })
    ])
  }),
  lighting: Object.freeze({
    enableShadows: true,
    enableLights: true,
    ambientOpacity: 0.45,
    glowIntensity: 0.65,
    turbineBlooms: Object.freeze([Object.freeze({ x: 720, y: 405, size: 280 })]),
    coilLights: Object.freeze([
      Object.freeze({ x: 612, y: 332 }),
      Object.freeze({ x: 828, y: 332 }),
      Object.freeze({ x: 612, y: 478 }),
      Object.freeze({ x: 828, y: 478 })
    ]),
    sconces: Object.freeze([
      Object.freeze({ x: 220, y: 150 }),
      Object.freeze({ x: 1220, y: 150 }),
      Object.freeze({ x: 220, y: 660 }),
      Object.freeze({ x: 1220, y: 660 })
    ]),
    platformShadows: Object.freeze([
      Object.freeze({ x: 128, y: 321, width: 128, height: 184 }),
      Object.freeze({ x: 1200, y: 321, width: 128, height: 184 })
    ]),
    pillarShadows: Object.freeze([
      Object.freeze({ x: 208, y: 140, width: 38, height: 38 }),
      Object.freeze({ x: 1208, y: 140, width: 38, height: 38 }),
      Object.freeze({ x: 208, y: 650, width: 38, height: 38 }),
      Object.freeze({ x: 1208, y: 650, width: 38, height: 38 })
    ])
  }),
  atmosphere: Object.freeze({
    fogOpacity: 0.26,
    fogSpeed: 14,
    particleCount: 52,
    seed: 9500,
    bounds: LEVEL_5_WORLD_BOUNDS
  }),
  foreground: Object.freeze({
    cornerTrusses: true
  })
});

/**
 * Playable Campaign Level 5 — The Heart of the Dynamo.
 * Final 1440x810 chamber combining three-stage sequential four-vessel water routing,
 * three gates, full flywheel charging under Backspin Torque, and the 3-second Trailing Shadow.
 */
export const LEVEL_5_HEART_OF_DYNAMO = Object.freeze({
  number: 5,
  id: 'level-5-heart-of-dynamo',
  name: 'The Heart of the Dynamo',
  subtitle: 'Core Synchronization',
  worldLayout: LEVEL_5_WORLD_LAYOUT,
  camera: Object.freeze({
    worldBounds: LEVEL_5_WORLD_BOUNDS
  }),
  player: Object.freeze({
    spawnX: 720,
    spawnY: 620,
    facingX: 0,
    facingY: -1
  }),
  flywheel: Object.freeze({
    initialEnergy: 0
  }),
  shadow: Object.freeze({
    enabled: true,
    worldBounds: LEVEL_5_WALKABLE_BOUNDS
  }),
  torque: Object.freeze({
    enabled: true,
    warningThreshold: 65,
    criticalThreshold: 100,
    baseAccumulationRate: 30,
    highEnergyMultiplier: 1.4,
    highEnergyThreshold: 0.75,
    decayRatePerSecond: 18,
    spikeEnergyDrain: 14,
    disruptionDurationSeconds: 0.4,
    cooldownDurationSeconds: 1.5,
    postSpikeInstability: 18,
    cameraShakeIntensity: 6,
    cameraShakeDuration: 0.28,
    epicenterX: 720,
    epicenterY: 405,
    recoilDistance: 56,
    recoilDurationSeconds: 0.25
  }),
  vessels: Object.freeze([
    Object.freeze({
      id: 'l5-core-reservoir',
      name: 'Core Reservoir',
      x: 720,
      y: 160,
      minCapacity: 0,
      maxCapacity: 100,
      currentLevel: 100,
      targetLevel: 30,
      enabled: true
    }),
    Object.freeze({
      id: 'l5-coil-west',
      name: 'West Coil Vessel',
      x: 360,
      y: 240,
      minCapacity: 0,
      maxCapacity: 65,
      currentLevel: 30,
      targetLevel: 65,
      enabled: true
    }),
    Object.freeze({
      id: 'l5-coil-east',
      name: 'East Coil Vessel',
      x: 1080,
      y: 240,
      minCapacity: 0,
      maxCapacity: 50,
      currentLevel: 35,
      targetLevel: 50,
      enabled: true
    }),
    Object.freeze({
      id: 'l5-condenser-south',
      name: 'South Condenser',
      x: 720,
      y: 670,
      minCapacity: 0,
      maxCapacity: 100,
      currentLevel: 10,
      targetLevel: 30,
      enabled: true
    })
  ]),
  siphons: Object.freeze([
    Object.freeze({
      id: 'l5-siphon-west',
      sourceId: 'l5-core-reservoir',
      destinationId: 'l5-coil-west',
      flowRate: 18,
      transferRatio: 0.6,
      enabled: false
    }),
    Object.freeze({
      id: 'l5-siphon-east',
      sourceId: 'l5-core-reservoir',
      destinationId: 'l5-coil-east',
      flowRate: 18,
      transferRatio: 0.6,
      enabled: false
    }),
    Object.freeze({
      id: 'l5-siphon-condenser',
      sourceId: 'l5-core-reservoir',
      destinationId: 'l5-condenser-south',
      flowRate: 16,
      transferRatio: 0.5,
      enabled: false
    })
  ]),
  gates: Object.freeze([
    Object.freeze({
      id: 'l5-gate-west',
      name: 'West Coil Gate',
      x: 540,
      y: 200,
      siphonIds: Object.freeze(['l5-siphon-west']),
      open: false,
      enabled: true
    }),
    Object.freeze({
      id: 'l5-gate-east',
      name: 'East Coil Gate',
      x: 900,
      y: 200,
      siphonIds: Object.freeze(['l5-siphon-east']),
      open: false,
      enabled: true
    }),
    Object.freeze({
      id: 'l5-gate-condenser',
      name: 'Condenser Gate',
      x: 830,
      y: 405,
      orientation: 'vertical',
      siphonIds: Object.freeze(['l5-siphon-condenser']),
      open: false,
      enabled: true
    })
  ]),
  interactables: Object.freeze([
    Object.freeze({
      id: 'l5-dynamo-core',
      type: 'machinery',
      x: 720,
      y: 405,
      range: 92,
      priority: 2,
      name: 'Heart of the Dynamo',
      prompt: 'Engage Dynamo Heart',
      onInteract: () => ({ success: true, message: 'Dynamo Heart Synchronized' })
    })
  ]),
  puzzle: Object.freeze({
    id: 'level-5-puzzle',
    name: 'The Heart of the Dynamo',
    description:
      'Route water sequentially through west, east, and condenser chambers, push turbine stability through warning to charge the dynamo to 90%, and engage the Dynamo Heart while evading your shadow.',
    objectives: Object.freeze([
      Object.freeze({
        id: 'open-west-coil-gate',
        title: 'Open West Coil Gate',
        required: true,
        sticky: false,
        conditions: Object.freeze([
          Object.freeze({ type: 'gateState', gateId: 'l5-gate-west', open: true })
        ])
      }),
      Object.freeze({
        id: 'fill-west-coil',
        title: 'Fill West Coil Vessel (65%)',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['open-west-coil-gate']),
        conditions: Object.freeze([
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l5-coil-west' })
        ])
      }),
      Object.freeze({
        id: 'open-east-coil-gate',
        title: 'Open East Coil Gate',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['fill-west-coil']),
        conditions: Object.freeze([
          Object.freeze({ type: 'gateState', gateId: 'l5-gate-east', open: true })
        ])
      }),
      Object.freeze({
        id: 'fill-east-coil',
        title: 'Fill East Coil Vessel (50%)',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['open-east-coil-gate']),
        conditions: Object.freeze([
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l5-coil-east' })
        ])
      }),
      Object.freeze({
        id: 'open-condenser-gate',
        title: 'Open Condenser Gate',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['fill-east-coil']),
        conditions: Object.freeze([
          Object.freeze({ type: 'gateState', gateId: 'l5-gate-condenser', open: true })
        ])
      }),
      Object.freeze({
        id: 'stabilize-all-vessels',
        title: 'Stabilize All Four Vessels',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['open-condenser-gate']),
        conditionMode: 'all',
        conditions: Object.freeze([
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l5-core-reservoir' }),
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l5-coil-west' }),
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l5-coil-east' }),
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l5-condenser-south' })
        ])
      }),
      Object.freeze({
        id: 'endure-torque-surge',
        title: 'Endure Torque Warning (65%)',
        required: true,
        sticky: true,
        conditions: Object.freeze([
          Object.freeze({ type: 'torqueInstability', operator: '>=', value: 65 })
        ])
      }),
      Object.freeze({
        id: 'charge-heart-dynamo',
        title: 'Charge Dynamo Heart (90%)',
        required: true,
        sticky: true,
        conditions: Object.freeze([Object.freeze({ type: 'flywheelEnergy', minEnergy: 90 })])
      }),
      Object.freeze({
        id: 'engage-dynamo-heart',
        title: 'Engage Heart of the Dynamo',
        required: true,
        sticky: true,
        dependsOn: Object.freeze([
          'stabilize-all-vessels',
          'endure-torque-surge',
          'charge-heart-dynamo'
        ]),
        conditions: Object.freeze([
          Object.freeze({ type: 'interactionTriggered', interactableId: 'l5-dynamo-core' })
        ])
      })
    ]),
    failureConditions: Object.freeze([
      Object.freeze({
        type: 'shadowCaught',
        reason: 'Your three-second shadow caught up to you.'
      }),
      Object.freeze({
        type: 'torqueSpikeLimit',
        value: 3,
        reason: 'Uncontrolled backspin tore the Dynamo Heart apart.'
      })
    ])
  })
});
