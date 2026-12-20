/**
 * gameState.js - SINGLE SOURCE OF TRUTH for shared game state.
 * All modules import from here instead of using window globals.
 */

export const state = {
    currentLevelIndex: 0,
    currentLevel: null,       // set during init
    player: null,             // set during init
    camera: null,             // set during init
    projectiles: [],
    bossProjectiles: [],
    enemyProjectiles: [],
    gameState: 'intro',
    levelStats: null,
    gameOverStats: null,
    gameOverTimer: 0,
    gameOverSparks: [],
    messageTimer: 0,
    messageDuration: 0,
    centerMessage: '',
    centerMessageY: 0,
    centerMessageVelocityY: 0,
    centerMessageAlpha: 1,
    centerMessageBurstDone: false,
    weaponHudPulse: 0,
    introTime: 0,
    lastTime: 0,
    levelBackground: new Image(),
    hudTopImage: null,
    hudBottomImage: null,
    ctx: null,                // set during init
    pendingLevelComplete: null, // replaces setTimeout for level transitions

    // Checkpoint system
    checkpoint: null,         // { x, y } last checkpoint position
    checkpointGems: 0,       // gems collected at checkpoint time
    checkpointKeys: 0,       // keys at checkpoint time

    // Pause state
    paused: false,
    pausePreviousState: null, // game state before pause

    // Hacking minigame state
    hackingState: null,

    // Shop state
    shopOpen: false,

    // Speedrun timer
    speedrunStartTime: 0,
    speedrunActive: false,
    speedrunLevelTimes: [], // Array of { level, time }

    // Campaign-wide totals for the end-game stats screen (see completeLevel in screens.js)
    campaignGemsCollected: 0,
    campaignGemsTotal: 0,
    campaignEnemiesDefeated: 0,
    campaignEnemiesTotal: 0,

    // Options menu state
    optionsOpen: false,
    optionsPreviousState: null,

    // Debug level-select overlay (dev-only, see CONFIG.debugLevelSkip)
    debugLevelSelectOpen: false,
    debugLevelSelectIndex: 0,

    // Stealth system state
    stealthState: null,       // { hidden: bool, visibility: 0-1, source: string }
    previousAlertState: null, // for detecting alert state transitions

    // Global hit-lag: brief freeze on impactful hits (enemy kills, etc.)
    _hitLag: 0,
};
