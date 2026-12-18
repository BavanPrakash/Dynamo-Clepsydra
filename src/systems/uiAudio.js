import { AUDIO_BUSES } from '../core/config.js';
import { GAME_MODES } from '../core/state.js';

const UI_MENU_TAG = 'ui-menu';
const UI_PAUSE_TAG = 'ui-pause';
const UI_OBJECTIVE_TAG = 'ui-objective';
const UI_TERMINAL_TAG = 'ui-terminal';
const UI_UNLOCK_TAG = 'ui-unlock';

const DEFAULT_OBJECTIVE_COOLDOWN = 0.14;
const DEFAULT_MENU_SELECT_COOLDOWN = 0.04;

/**
 * Procedural audio controller for campaign menus, pause/resume/restart transitions,
 * puzzle objective progression, terminal victory/failure states, and level unlocks.
 * Hooks into AudioLifecycleController via observer callbacks to avoid duplicate
 * EventBus subscriptions on global lifecycle and puzzle completion events.
 */
export function createUiAudioController({
  audio = null,
  audioLifecycle = null,
  puzzle = null,
  progression = null,
  events: fallbackEvents = null,
  config = {}
} = {}) {
  const objectiveCooldownSeconds = config.objectiveCooldownSeconds ?? DEFAULT_OBJECTIVE_COOLDOWN;
  const menuSelectCooldownSeconds = config.menuSelectCooldownSeconds ?? DEFAULT_MENU_SELECT_COOLDOWN;

  let destroyed = false;
  let lastContext = null;
  let unbindBusListeners = null;
  let unbindLifecycleObserver = null;
  let unbindPuzzleObserver = null;
  let simClockSeconds = 0;

  // Menu & lifecycle state
  let suppressNextScreenChange = false;
  let hasEnteredGameplay = false;
  let lastMenuSelectAt = -Infinity;
  let lastObjectiveDoneAt = -Infinity;
  let lastObjectiveUnlockAt = -Infinity;

  // Progression & puzzle cycle state
  const unlockedObjectiveIds = new Set();
  const completedObjectiveIds = new Set();
  let highestKnownUnlockedLevel = 1;
  let terminalCuePlayed = false;
  let campaignCompletedInCycle = false;

  // Observable verification counters
  let menuSelectCueCount = 0;
  let menuScreenCueCount = 0;
  let menuConfirmCueCount = 0;
  let menuRejectCueCount = 0;
  let pauseCueCount = 0;
  let resumeCueCount = 0;
  let restartCueCount = 0;
  let mainMenuCueCount = 0;
  let objectiveUnlockedCueCount = 0;
  let objectiveCompletedCueCount = 0;
  let objectiveRevertedCueCount = 0;
  let victoryCueCount = 0;
  let failureCueCount = 0;
  let campaignCompleteCueCount = 0;
  let levelUnlockCueCount = 0;

  function resolveEvents(ctxOverride) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function canPlayUiCue({ allowWhenPaused = true } = {}) {
    if (destroyed || !audio || !audio.isEnabled?.() || audio.isMuted?.()) {
      return false;
    }
    if (!allowWhenPaused && audio.isPaused?.()) {
      return false;
    }
    return true;
  }

  function syncHighestUnlockedBaseline(ctxOverride = lastContext) {
    const progSnap =
      progression?.getSnapshot?.() ??
      (ctxOverride?.state ?? lastContext?.state)?.getSnapshot?.()?.progression ??
      null;
    if (progSnap && Number.isInteger(progSnap.unlockedLevel)) {
      highestKnownUnlockedLevel = Math.max(highestKnownUnlockedLevel, progSnap.unlockedLevel);
    }
  }

  function resetPuzzleCycleTracking() {
    unlockedObjectiveIds.clear();
    completedObjectiveIds.clear();
    terminalCuePlayed = false;
    campaignCompletedInCycle = false;
    lastObjectiveDoneAt = -Infinity;
    lastObjectiveUnlockAt = -Infinity;
  }

  // ---- Menu Cues ----

  function playMenuSelectCue() {
    if (!canPlayUiCue({ allowWhenPaused: true })) {
      return false;
    }
    if (simClockSeconds - lastMenuSelectAt < menuSelectCooldownSeconds) {
      return false;
    }
    lastMenuSelectAt = simClockSeconds;
    const ok = audio.scheduleTone?.({
      frequency: 240,
      endFrequency: 280,
      type: 'sine',
      duration: 0.045,
      gain: 0.032,
      attackSeconds: 0.004,
      tag: UI_MENU_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    if (ok) {
      menuSelectCueCount += 1;
    }
    return Boolean(ok);
  }

  function playMenuScreenCue() {
    if (!canPlayUiCue({ allowWhenPaused: true })) {
      return false;
    }
    const ok = audio.scheduleTone?.({
      frequency: 280,
      endFrequency: 350,
      type: 'sine',
      duration: 0.065,
      gain: 0.04,
      attackSeconds: 0.005,
      tag: UI_MENU_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    if (ok) {
      menuScreenCueCount += 1;
    }
    return Boolean(ok);
  }

  function playMenuConfirmCue() {
    if (!canPlayUiCue({ allowWhenPaused: true })) {
      return false;
    }
    const ok = audio.scheduleTone?.({
      frequency: 330,
      endFrequency: 440,
      type: 'triangle',
      duration: 0.075,
      gain: 0.05,
      attackSeconds: 0.005,
      tag: UI_MENU_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    if (ok) {
      menuConfirmCueCount += 1;
    }
    return Boolean(ok);
  }

  function playMenuRejectCue() {
    if (!canPlayUiCue({ allowWhenPaused: true })) {
      return false;
    }
    const ok = audio.scheduleTone?.({
      frequency: 130,
      endFrequency: 88,
      type: 'triangle',
      duration: 0.095,
      gain: 0.055,
      attackSeconds: 0.005,
      tag: UI_MENU_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    if (ok) {
      menuRejectCueCount += 1;
    }
    return Boolean(ok);
  }

  // ---- Pause / Resume / Restart / Main Menu Cues ----

  function playPauseCue() {
    if (!canPlayUiCue({ allowWhenPaused: true })) {
      return false;
    }
    const ok = audio.scheduleTone?.({
      frequency: 320,
      endFrequency: 210,
      type: 'sine',
      duration: 0.09,
      gain: 0.055,
      attackSeconds: 0.005,
      tag: UI_PAUSE_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    if (ok) {
      pauseCueCount += 1;
    }
    return Boolean(ok);
  }

  function playResumeCue() {
    if (!canPlayUiCue({ allowWhenPaused: false })) {
      return false;
    }
    const ok = audio.scheduleTone?.({
      frequency: 220,
      endFrequency: 330,
      type: 'sine',
      duration: 0.09,
      gain: 0.055,
      attackSeconds: 0.005,
      tag: UI_PAUSE_TAG,
      bus: AUDIO_BUSES.SFX
    });
    if (ok) {
      resumeCueCount += 1;
    }
    return Boolean(ok);
  }

  function playRestartCue() {
    if (!canPlayUiCue({ allowWhenPaused: true })) {
      return false;
    }
    const ok = audio.scheduleTone?.({
      frequency: 185,
      endFrequency: 265,
      type: 'triangle',
      duration: 0.11,
      gain: 0.055,
      attackSeconds: 0.006,
      tag: UI_PAUSE_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    audio.scheduleNoise?.({
      frequency: 960,
      q: 2.5,
      filterType: 'bandpass',
      duration: 0.05,
      gain: 0.032,
      attackSeconds: 0.004,
      tag: UI_PAUSE_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    if (ok) {
      restartCueCount += 1;
    }
    return Boolean(ok);
  }

  function playMainMenuCue() {
    if (!canPlayUiCue({ allowWhenPaused: true })) {
      return false;
    }
    const ok = audio.scheduleTone?.({
      frequency: 290,
      endFrequency: 195,
      type: 'sine',
      duration: 0.11,
      gain: 0.048,
      attackSeconds: 0.006,
      tag: UI_MENU_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    if (ok) {
      mainMenuCueCount += 1;
    }
    return Boolean(ok);
  }

  // ---- Objective Cues ----

  function playObjectiveUnlockedCue(payload) {
    const objId = payload?.objectiveId;
    if (objId && unlockedObjectiveIds.has(objId)) {
      return false;
    }
    if (objId) {
      unlockedObjectiveIds.add(objId);
    }
    if (!canPlayUiCue({ allowWhenPaused: false })) {
      return false;
    }
    if (simClockSeconds - lastObjectiveUnlockAt < objectiveCooldownSeconds) {
      return false;
    }
    lastObjectiveUnlockAt = simClockSeconds;
    const ok = audio.scheduleTone?.({
      frequency: 392,
      endFrequency: 493.88,
      type: 'sine',
      duration: 0.11,
      gain: 0.04,
      attackSeconds: 0.008,
      tag: UI_OBJECTIVE_TAG,
      bus: AUDIO_BUSES.SFX
    });
    if (ok) {
      objectiveUnlockedCueCount += 1;
    }
    return Boolean(ok);
  }

  function playObjectiveCompletedCue(payload) {
    const objId = payload?.objectiveId;
    if (objId && completedObjectiveIds.has(objId)) {
      return false;
    }
    if (objId) {
      completedObjectiveIds.add(objId);
    }
    if (!canPlayUiCue({ allowWhenPaused: false })) {
      return false;
    }
    if (simClockSeconds - lastObjectiveDoneAt < objectiveCooldownSeconds) {
      return false;
    }
    lastObjectiveDoneAt = simClockSeconds;
    const isOptional = payload?.required === false || payload?.objective?.required === false;
    const ok = audio.scheduleTone?.({
      frequency: 349.23,
      endFrequency: isOptional ? 440 : 523.25,
      type: 'sine',
      duration: 0.15,
      gain: isOptional ? 0.042 : 0.058,
      attackSeconds: 0.01,
      tag: UI_OBJECTIVE_TAG,
      bus: AUDIO_BUSES.SFX
    });
    if (ok) {
      objectiveCompletedCueCount += 1;
    }
    return Boolean(ok);
  }

  function playObjectiveRevertedCue(payload) {
    const objId = payload?.objectiveId;
    if (objId) {
      completedObjectiveIds.delete(objId);
    }
    if (!canPlayUiCue({ allowWhenPaused: false })) {
      return false;
    }
    const ok = audio.scheduleTone?.({
      frequency: 293.66,
      endFrequency: 220,
      type: 'sine',
      duration: 0.1,
      gain: 0.035,
      attackSeconds: 0.006,
      tag: UI_OBJECTIVE_TAG,
      bus: AUDIO_BUSES.SFX
    });
    if (ok) {
      objectiveRevertedCueCount += 1;
    }
    return Boolean(ok);
  }

  // ---- Terminal & Progression Cues ----

  function playChamberVictoryCue() {
    if (terminalCuePlayed || !canPlayUiCue({ allowWhenPaused: true })) {
      return false;
    }
    terminalCuePlayed = true;
    const root = audio.scheduleTone?.({
      frequency: 293.66,
      endFrequency: 440,
      type: 'sine',
      duration: 0.24,
      gain: 0.075,
      attackSeconds: 0.015,
      tag: UI_TERMINAL_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    audio.scheduleTone?.({
      frequency: 440,
      endFrequency: 587.33,
      type: 'triangle',
      duration: 0.28,
      gain: 0.055,
      attackSeconds: 0.015,
      delaySeconds: 0.1,
      tag: UI_TERMINAL_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    if (root) {
      victoryCueCount += 1;
    }
    return Boolean(root);
  }

  function playCampaignCompletionCue() {
    if (terminalCuePlayed || !canPlayUiCue({ allowWhenPaused: true })) {
      return false;
    }
    terminalCuePlayed = true;
    campaignCompletedInCycle = true;
    const root = audio.scheduleTone?.({
      frequency: 261.63,
      endFrequency: 392,
      type: 'sine',
      duration: 0.34,
      gain: 0.085,
      attackSeconds: 0.02,
      tag: UI_TERMINAL_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    audio.scheduleTone?.({
      frequency: 392,
      endFrequency: 523.25,
      type: 'triangle',
      duration: 0.36,
      gain: 0.065,
      attackSeconds: 0.02,
      delaySeconds: 0.12,
      tag: UI_TERMINAL_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    audio.scheduleTone?.({
      frequency: 523.25,
      endFrequency: 783.99,
      type: 'sine',
      duration: 0.42,
      gain: 0.055,
      attackSeconds: 0.02,
      delaySeconds: 0.25,
      tag: UI_TERMINAL_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    if (root) {
      campaignCompleteCueCount += 1;
    }
    return Boolean(root);
  }

  function playFailureCue() {
    if (terminalCuePlayed || !canPlayUiCue({ allowWhenPaused: true })) {
      return false;
    }
    terminalCuePlayed = true;
    const root = audio.scheduleTone?.({
      frequency: 196,
      endFrequency: 130.81,
      type: 'triangle',
      duration: 0.28,
      gain: 0.075,
      attackSeconds: 0.012,
      tag: UI_TERMINAL_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    audio.scheduleTone?.({
      frequency: 146.83,
      endFrequency: 98,
      type: 'sine',
      duration: 0.32,
      gain: 0.06,
      attackSeconds: 0.015,
      delaySeconds: 0.1,
      tag: UI_TERMINAL_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    if (root) {
      failureCueCount += 1;
    }
    return Boolean(root);
  }

  function playLevelUnlockCue() {
    if (!canPlayUiCue({ allowWhenPaused: true })) {
      return false;
    }
    const ok = audio.scheduleTone?.({
      frequency: 523.25,
      endFrequency: 659.25,
      type: 'sine',
      duration: 0.2,
      gain: 0.048,
      attackSeconds: 0.012,
      delaySeconds: 0.22,
      tag: UI_UNLOCK_TAG,
      bus: AUDIO_BUSES.SFX,
      allowWhenPaused: true
    });
    if (ok) {
      levelUnlockCueCount += 1;
    }
    return Boolean(ok);
  }

  // ---- Event Routing ----

  function onMenuSelectionChanged() {
    playMenuSelectCue();
  }

  function onMenuButtonActivated() {
    suppressNextScreenChange = true;
    playMenuConfirmCue();
  }

  function onMenuScreenChanged() {
    if (suppressNextScreenChange) {
      suppressNextScreenChange = false;
      return;
    }
    playMenuScreenCue();
  }

  function onMenuSelectionRejected() {
    suppressNextScreenChange = false;
    playMenuRejectCue();
  }

  function onLevelUnlocked(payload) {
    const nextUnlocked = payload?.unlockedLevel;
    if (!Number.isInteger(nextUnlocked) || nextUnlocked <= highestKnownUnlockedLevel) {
      return;
    }
    highestKnownUnlockedLevel = nextUnlocked;
    if (campaignCompletedInCycle) {
      return;
    }
    playLevelUnlockCue();
  }

  function onCampaignCompleted() {
    campaignCompletedInCycle = true;
    playCampaignCompletionCue();
  }

  function onProgressionReset(payload) {
    const resetUnlocked = payload?.snapshot?.unlockedLevel;
    highestKnownUnlockedLevel = Number.isInteger(resetUnlocked) ? resetUnlocked : 1;
    resetPuzzleCycleTracking();
  }

  function handleLifecycleEvent(eventName) {
    if (destroyed) {
      return;
    }
    if (eventName === 'game:started') {
      hasEnteredGameplay = true;
      return;
    }
    if (eventName === 'game:paused') {
      playPauseCue();
      return;
    }
    if (eventName === 'game:resumed') {
      playResumeCue();
      return;
    }
    if (eventName === 'game:restarted') {
      resetPuzzleCycleTracking();
      playRestartCue();
      return;
    }
    if (eventName === 'game:menuEntered') {
      suppressNextScreenChange = false;
      resetPuzzleCycleTracking();
      if (hasEnteredGameplay) {
        playMainMenuCue();
      }
      return;
    }
    if (eventName === 'level:loaded') {
      suppressNextScreenChange = false;
      hasEnteredGameplay = true;
      resetPuzzleCycleTracking();
      syncHighestUnlockedBaseline();
    }
  }

  function handlePuzzleLifecycle(eventName) {
    if (destroyed || terminalCuePlayed) {
      return;
    }
    if (eventName === 'puzzle:failed') {
      playFailureCue();
      return;
    }
    if (eventName === 'puzzle:completed') {
      if (campaignCompletedInCycle) {
        playCampaignCompletionCue();
      } else {
        playChamberVictoryCue();
      }
    }
  }

  function bindListeners(events) {
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    if (unbindLifecycleObserver) {
      unbindLifecycleObserver();
      unbindLifecycleObserver = null;
    }
    if (unbindPuzzleObserver) {
      unbindPuzzleObserver();
      unbindPuzzleObserver = null;
    }

    if (audioLifecycle && typeof audioLifecycle.addObserver === 'function') {
      unbindLifecycleObserver = audioLifecycle.addObserver(handleLifecycleEvent);
    }
    if (puzzle && typeof puzzle.addObserver === 'function') {
      unbindPuzzleObserver = puzzle.addObserver(handlePuzzleLifecycle);
    }

    if (!events || typeof events.on !== 'function') {
      return;
    }

    const offs = [
      events.on('menu:selectionChanged', onMenuSelectionChanged),
      events.on('menu:buttonActivated', onMenuButtonActivated),
      events.on('menu:screenChanged', onMenuScreenChanged),
      events.on('menu:selectionRejected', onMenuSelectionRejected),
      events.on('puzzle:objectiveUnlocked', playObjectiveUnlockedCue),
      events.on('puzzle:objectiveCompleted', playObjectiveCompletedCue),
      events.on('puzzle:objectiveReverted', playObjectiveRevertedCue),
      events.on('puzzle:failed', playFailureCue),
      events.on('progression:levelUnlocked', onLevelUnlocked),
      events.on('progression:campaignCompleted', onCampaignCompleted),
      events.on('progression:reset', onProgressionReset)
    ];

    unbindBusListeners = () => {
      for (let i = 0; i < offs.length; i += 1) {
        offs[i]();
      }
    };
  }

  function stopOwnedVoices(fadeSeconds = 0.02) {
    audio?.stopByTag?.(UI_OBJECTIVE_TAG, fadeSeconds);
    audio?.stopByTag?.(UI_TERMINAL_TAG, fadeSeconds);
    audio?.stopByTag?.(UI_UNLOCK_TAG, fadeSeconds);
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    hasEnteredGameplay = ctx?.state?.getMode?.() === GAME_MODES.RUNNING;
    syncHighestUnlockedBaseline(ctx);
    bindListeners(resolveEvents(ctx));
  }

  function update(dt, ctx) {
    lastContext = ctx ?? null;
    const safeDt = typeof dt === 'number' && Number.isFinite(dt) && dt > 0 ? dt : 0;
    simClockSeconds += safeDt;
    suppressNextScreenChange = false;

    const pSnap =
      puzzle?.getSnapshot?.() ?? ctx?.state?.getSnapshot?.()?.systems?.puzzle ?? null;
    if (pSnap?.hasPuzzle) {
      if (pSnap.failed && !terminalCuePlayed) {
        playFailureCue();
      } else if (pSnap.completed && !pSnap.failed && !terminalCuePlayed) {
        if (campaignCompletedInCycle) {
          playCampaignCompletionCue();
        } else {
          playChamberVictoryCue();
        }
      }
    }
  }

  function reset(ctx) {
    lastContext = ctx ?? lastContext;
    suppressNextScreenChange = false;
    stopOwnedVoices(0.02);
    resetPuzzleCycleTracking();
    syncHighestUnlockedBaseline(ctx);
  }

  function destroy() {
    destroyed = true;
    stopOwnedVoices(0);
    audio?.stopByTag?.(UI_MENU_TAG, 0);
    audio?.stopByTag?.(UI_PAUSE_TAG, 0);
    resetPuzzleCycleTracking();
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    if (unbindLifecycleObserver) {
      unbindLifecycleObserver();
      unbindLifecycleObserver = null;
    }
    if (unbindPuzzleObserver) {
      unbindPuzzleObserver();
      unbindPuzzleObserver = null;
    }
  }

  function getSnapshot() {
    return Object.freeze({
      destroyed,
      menuSelectCueCount,
      menuScreenCueCount,
      menuConfirmCueCount,
      menuRejectCueCount,
      pauseCueCount,
      resumeCueCount,
      restartCueCount,
      mainMenuCueCount,
      objectiveUnlockedCueCount,
      objectiveCompletedCueCount,
      objectiveRevertedCueCount,
      victoryCueCount,
      failureCueCount,
      campaignCompleteCueCount,
      levelUnlockCueCount,
      highestKnownUnlockedLevel,
      listenerBound: unbindBusListeners !== null && !destroyed,
      lifecycleObserved: unbindLifecycleObserver !== null && !destroyed
    });
  }

  return Object.freeze({
    name: 'uiAudio',
    init,
    update,
    reset,
    destroy,
    getSnapshot
  });
}
