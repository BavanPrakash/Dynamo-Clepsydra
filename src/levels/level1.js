import { WORLD_CONFIG } from '../core/config.js';
import { DEFAULT_WORLD_LAYOUT } from '../ui/worldLayout.js';

/**
 * Playable Campaign Level 1 — The Silent Reservoir.
 * Introductory chamber teaching movement, Space-hold flywheel charging,
 * manual sluice gate operation, gravity-driven basin equalization, and
 * contextual turbine inspection with Shadow and Torque hazards disabled.
 */
export const LEVEL_1_SILENT_RESERVOIR = Object.freeze({
  number: 1,
  id: 'level-1-silent-reservoir',
  name: 'The Silent Reservoir',
  subtitle: 'Chamber Calibration',
  worldLayout: DEFAULT_WORLD_LAYOUT,
  obstacles: WORLD_CONFIG.obstacles,
  camera: Object.freeze({
    worldBounds: DEFAULT_WORLD_LAYOUT.worldBounds
  }),
  player: Object.freeze({
    spawnX: 480,
    spawnY: 405,
    facingX: 0,
    facingY: -1
  }),
  flywheel: Object.freeze({
    initialEnergy: 0
  }),
  shadow: Object.freeze({
    enabled: false,
    worldBounds: DEFAULT_WORLD_LAYOUT.walkableBounds
  }),
  torque: Object.freeze({
    enabled: false
  }),
  vessels: Object.freeze([
    Object.freeze({
      id: 'l1-basin-west',
      name: 'West Reservoir Basin',
      x: 290,
      y: 140,
      width: 56,
      height: 76,
      currentLevel: 30,
      targetLevel: 50,
      enabled: true
    }),
    Object.freeze({
      id: 'l1-basin-east',
      name: 'East Reservoir Basin',
      x: 670,
      y: 140,
      width: 56,
      height: 76,
      currentLevel: 70,
      targetLevel: 50,
      enabled: true
    })
  ]),
  siphons: Object.freeze([
    Object.freeze({
      id: 'l1-siphon-upper',
      name: 'Upper Equalizer Siphon',
      sourceId: 'l1-basin-east',
      destinationId: 'l1-basin-west',
      flowRate: 8,
      flowCoefficient: 0.3,
      enabled: true
    })
  ]),
  gates: Object.freeze([
    Object.freeze({
      id: 'l1-gate-sluice',
      name: 'Reservoir Sluice Gate',
      x: 480,
      y: 140,
      orientation: 'horizontal',
      siphonIds: Object.freeze(['l1-siphon-upper']),
      open: false,
      enabled: true
    })
  ]),
  interactables: Object.freeze([
    Object.freeze({
      id: 'l1-turbine-core',
      type: 'machinery',
      x: 480,
      y: 270,
      range: 86,
      priority: 2,
      name: 'Clepsydra Turbine',
      prompt: 'Inspect Turbine',
      onInteract: () => ({ success: true, message: 'Turbine Synchronized' })
    })
  ]),
  puzzle: Object.freeze({
    id: 'level-1-puzzle',
    name: 'The Silent Reservoir',
    description:
      'Charge the flywheel, open the reservoir sluice gate to balance both basins, and inspect the turbine.',
    objectives: Object.freeze([
      Object.freeze({
        id: 'charge-flywheel',
        title: 'Charge the Flywheel',
        required: true,
        sticky: true,
        conditions: Object.freeze([Object.freeze({ type: 'flywheelEnergy', minEnergy: 25 })])
      }),
      Object.freeze({
        id: 'open-reservoir-gate',
        title: 'Open the Reservoir Gate',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['charge-flywheel']),
        conditions: Object.freeze([
          Object.freeze({ type: 'gateState', gateId: 'l1-gate-sluice', open: true })
        ])
      }),
      Object.freeze({
        id: 'synchronize-reservoirs',
        title: 'Synchronize the Reservoirs',
        required: true,
        sticky: false,
        dependsOn: Object.freeze(['open-reservoir-gate']),
        conditionMode: 'all',
        conditions: Object.freeze([
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l1-basin-west' }),
          Object.freeze({ type: 'vesselSynchronized', vesselId: 'l1-basin-east' })
        ])
      }),
      Object.freeze({
        id: 'inspect-turbine',
        title: 'Inspect the Turbine',
        required: true,
        sticky: true,
        dependsOn: Object.freeze(['synchronize-reservoirs']),
        conditions: Object.freeze([
          Object.freeze({ type: 'interactionTriggered', interactableId: 'l1-turbine-core' })
        ])
      })
    ]),
    failureConditions: Object.freeze([])
  })
});
