/**
 * main.js - Game loop, init code, event handlers, and render/update orchestration.
 * Refactored from 2,522 lines down to ~300 lines by extracting modules.
 */

import { CONFIG } from './config.js';
import { rectsOverlap } from './collision.js';
import { Player } from './player.js';
import { Camera } from './camera.js';
import { getLevel, LEVEL_COUNT } from './levels.js';
import { keys, pollGamepads, getGamepadMenuAction, saveKeySnapshot, justPressed } from './input.js';
import { initIntro, updateIntro, drawIntro } from './intro.js';
import { updateParticles, drawParticles, spawnParticles } from './particles.js';
import {
    updateFloatingItems,
    drawFloatingItems,
} from './powerups.js';
import {
    getWeaponDisplayName,
    WEAPON_IDS,
} from './weapons.js';
import {
    initLevelFx,
    updateLevelFx,
    drawLevelFxBehind,
    drawLevelFxFront,
} from './levelFx.js';
import {
    registerMusic,
    registerSound,
    playMusic,
    stopMusic,
    playSound,
} from './audioManager.js';
import {
    initTitleScreen,
    updateTitleScreen,
    drawTitleScreen,
    handleTitleKey,
    handleTitleClick,
} from './titleScreen.js';
import { initCreditsScreen, updateCreditsScreen, drawCreditsScreen, advanceCreditsPhase } from './creditsScreen.js';

// New modules
import { state } from './gameState.js';
import { updateBoss, updateBossProjectiles, drawBoss, drawBossProjectiles } from './bossSystem.js';
import { updateEnemies, updateEnemyProjectiles, drawEnemies, drawEnemyProjectiles } from './enemySystem.js';
import {
    triggerGameOver,
    updateGameOver,
    drawGameOverScreen,
    drawLevelCompleteScreen,
    drawCenterMessage,
    updateCenterMessage,
    createLevelStats,
    showCenterMessage,
} from './screens.js';
import { drawHud } from './hudSystem.js';
import {
    initializeLevelState,
    loadNextLevel,
    retryCurrentLevel,
    startNewGame,
    updateGems,
    updateExit,
    updateBonusBlocks,
    updateBonusBlockSpawns,
    updatePowerupPickup,
    updateProjectiles,
    updatePendingLevelComplete,
    debugJumpToLevel,
} from './levelManager.js';

// Effect modules (no longer prototype patches, called explicitly)
import { drawShadowEnergyBar } from './shadow-player-effects.js';
import { drawShadowEnemyAuras } from './shadow-enemy-effects.js';
import { updateKeyPortalSystem, drawKeyPortalSystem } from './key-portal-system.js';

// Neon-Sync: Music-driven visual effects
import { initNeonSync, updateNeonSync, neonSync } from './neonSync.js';

// Save / Load / Pause / Checkpoint
import { saveGame, loadGame, hasSaveGame, deleteSave } from './saveSystem.js';

// Hacking Minigame
import {
    startHacking,
    isHacking,
    updateHacking,
    drawHacking,
    updateHackTerminals,
    drawHackTerminals,
    abortHacking,
} from './hackingMinigame.js';

// Shop System
import {
    isShopOpen,
    openShop,
    closeShop,
    updateShop,
    drawShop,
    updateShopTerminals,
    drawShopTerminals,
    updatePlayerBuffs,
    drawBuffIndicators,
    drawShopButtonOnLevelComplete,
    handleShopKeyOnLevelComplete,
    resetShopPurchases,
} from './shopSystem.js';

// Sprite System
import { initPlayerSprite, initEnemySprites, getPlayerSprite } from './spriteManager.js';

// Options Menu
import { initOptionsMenu, updateOptionsMenu, drawOptionsMenu, handleOptionsInput, setupFullscreenResize, isFullscreenOptionSelected, markFullscreenHandled } from './optionsMenu.js';

// Stealth System
import { updateStealth, initStealthForLevel, getStealthHUDData, isEnemyAlert } from './stealthSystem.js';
import { drawSightCones, drawShadowAreas, drawStealthHUD, drawAlertFlash, triggerAlertFlash } from './sightCones.js';

// Lore System
import { updateDataLogs, drawDataLogs, openLoreReader, closeLoreReader, isLoreReaderOpen, updateLoreReader, drawLoreReader, calculatePlaystyle } from './loreSystem.js';

// Skill Tree System
import { awardXP, openSkillTree, closeSkillTree, isSkillTreeOpen, updateSkillTree, drawSkillTree, drawSkillPointHUD, fullResetSkills } from './skillTree.js';

// Environmental Hazards
import { updateHazards, drawHazards, disableHazard } from './hazards.js';

// NPC Dialog System
import { updateNPCs, isNPCDialogOpen, updateNPCDialog, drawNPCs, drawNPCDialogOverlay } from './npcDialog.js';

// Speedrun timer helpers
import { formatTime, getBestTime } from './hudSystem.js';

// --- Init ---

const hudBottomImage = new Image();
hudBottomImage.src = 'assets/ui/hud-bottom.png';

const hudTopImage = new Image();
hudTopImage.src = 'assets/ui/hud-top.png';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

// Populate shared state
state.ctx = ctx;
state.hudTopImage = hudTopImage;
state.hudBottomImage = hudBottomImage;
state.currentLevelIndex = 0;
state.currentLevel = getLevel(state.currentLevelIndex);
state.levelBackground.src = state.currentLevel.background;
state.player = new Player(state.currentLevel.spawn.x, state.currentLevel.spawn.y);
state.camera = new Camera();

initializeLevelState(state.currentLevel);
state.levelStats = createLevelStats(state.currentLevel);

// Audio registration
registerMusic('title', 'assets/audio/title-theme.mp3');
registerMusic('level1', 'assets/audio/level1-theme.mp3');
registerMusic('level2', 'assets/audio/level2-theme.mp3');
registerMusic('level3', 'assets/audio/level3-theme.mp3');
registerMusic('level4', 'assets/audio/level4-boss-theme.mp3');
registerMusic('levelComplete', 'assets/audio/level-complete.mp3', false);
registerMusic('gameOver', 'assets/audio/game-over.mp3', false);
registerSound('menuMove', 'assets/audio/menu-move.mp3');
registerSound('menuSelect', 'assets/audio/menu-select.mp3');
registerSound('weaponPickup', 'assets/audio/weapon-pickup.mp3');
registerSound('itemPickup', 'assets/audio/item-pickup.mp3');
registerSound('shootBlaster', 'assets/audio/shoot-blaster.mp3');
registerSound('shootSpread', 'assets/audio/shoot-spread.mp3');
registerSound('shootLaser', 'assets/audio/shoot-laser.mp3');
registerSound('shootWave', 'assets/audio/shoot-wave.mp3');
registerSound('shootBounce', 'assets/audio/shoot-bounce.mp3');
registerSound('shootPlasma', 'assets/audio/shoot-plasma.mp3');
registerMusic('credits', 'assets/audio/credits-theme.mp3');

initIntro();
initTitleScreen();
initCreditsScreen();
initLevelFx();
initNeonSync(); // Neon-Sync: AudioContext + AnalyserNode
initPlayerSprite(); // Load player sprite sheet
initEnemySprites(); // Load enemy sprite sheets
setupFullscreenResize(); // Fullscreen canvas resize handler

// --- Update ---

function update(dt) {
    const { player, camera } = state;

    // Poll gamepads every frame
    pollGamepads();
    const menuAction = getGamepadMenuAction();
    if (!state.optionsOpen && !isShopOpen()) {
        if (state.gameState === 'playing' && justPressed('pause')) {
            togglePause();
        } else if (menuAction && (state.gameState !== 'playing' || state.paused)) {
            const code = menuAction === 'confirm' && state.gameState === 'intro' ? 'Space'
                : ({ up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight',
                    confirm: 'Enter', back: 'Escape' })[menuAction];
            if (code) handleKeyDown({ code, repeat: false });
        }
    }

    // Hit-Lag: brief freeze when player is hit or enemies are killed
    if (player._hitLagTimer > 0) {
        player._hitLagTimer -= dt;
        // During hit-lag, only update camera (for shake) and particles
        camera.update(dt);
        updateParticles(dt);
        return;
    }

    // Global hit-lag (from enemy impacts)
    if (state._hitLag > 0) {
        state._hitLag -= dt;
        camera.update(dt);
        updateParticles(dt);
        return;
    }

    // Options menu: freeze all updates
    if (state.optionsOpen) {
        updateOptionsMenu(dt);
        const result = handleOptionsInput(dt);
        if (result === 'back') {
            state.optionsOpen = false;
            if (state.optionsPreviousState) {
                state.gameState = state.optionsPreviousState;
                state.optionsPreviousState = null;
            }
        }
        saveKeySnapshot();
        return;
    }

    // Pause: freeze all updates
    if (state.paused) {
        saveKeySnapshot();
        return;
    }

    if (state.gameState === 'intro') {
        updateIntro(dt);
        return;
    }

    if (state.gameState === 'title') {
        updateTitleScreen(dt);
        return;
    }

    if (state.gameState === 'credits') {
        updateCreditsScreen(dt);
        return;
    }

    if (state.gameState === 'gameOver') {
        updateGameOver(dt);
        return;
    }

    // Skill Tree: freeze normal gameplay, run skill tree update
    if (isSkillTreeOpen()) {
        updateSkillTree(dt);
        return;
    }

    // NPC Dialog: freeze normal gameplay, run dialog update
    if (isNPCDialogOpen()) {
        updateNPCDialog(dt);
        return;
    }

    // Hacking minigame: freeze normal gameplay, run hacking update
    if (isHacking()) {
        updateHacking(dt);
        return;
    }

    // Shop: freeze normal gameplay, run shop update
    if (isShopOpen()) {
        updateShop(dt);
        state.shopOpen = true;
        return;
    }
    state.shopOpen = false;

    if (state.gameState === 'levelComplete') {
        updateParticles(dt);
        return;
    }

    player.update(dt, state.currentLevel);

    if (player.isGameOver) {
        triggerGameOver();
        return;
    }

    if (keys.shoot) {
        player.shoot(state.projectiles);
    }

    camera.follow(player, state.currentLevel);
    camera.update(dt);

    // Neon-Sync: update music analysis every frame
    updateNeonSync(dt);
    // Beat → micro camera shake
    if (neonSync.beat) {
        camera.shake(3 + neonSync.bassIntensity * 4, 0.1);
    }

    updateLevelFx(dt, state.currentLevel);
    updateGems();
    updateKeyPortalSystem(player, state.currentLevel);
    updateExit();
    updateCheckpoints();
    updateStealth(dt);
    updateEnemies(dt);
    updateEnemyProjectiles(dt);
    updateBoss(dt);
    updateBossProjectiles(dt);
    updateProjectiles(dt);
    updateBonusBlocks(dt);
    updateBonusBlockSpawns();
    updateFloatingItems(dt);
    updatePowerupPickup();
    updateHackTerminals();
    updateShopTerminals(player, state.currentLevel);
    updateDataLogs(player, state.currentLevel);
    updateHazards(player, state.currentLevel, dt);
    updateNPCs(player, state.currentLevel);
    updatePlayerBuffs(player, dt, state.currentLevel);
    updatePendingLevelComplete(dt);
    updateParticles(dt);

    if (state.messageTimer > 0) {
        state.messageTimer -= dt;

        if (state.messageTimer <= 0) {
            state.messageTimer = 0;
            state.centerMessage = '';
        }
    }

    updateCenterMessage(dt);

    if (state.weaponHudPulse > 0) {
        state.weaponHudPulse -= dt;

        if (state.weaponHudPulse < 0) {
            state.weaponHudPulse = 0;
        }
    }

    // Save key snapshot for edge detection (justPressed)
    saveKeySnapshot();
}

// --- Render ---

function drawBackground() {
    const { levelBackground, camera } = state;
    ctx.fillStyle = '#060612';
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    if (!levelBackground.complete || !levelBackground.naturalWidth) return;

    const bgWidth = levelBackground.width;
    const bgHeight = levelBackground.height;

    const scale = CONFIG.height / bgHeight;
    const drawWidth = bgWidth * scale;
    const drawHeight = CONFIG.height;

    const scrollX = -(camera.x * 0.25) % drawWidth;

    ctx.drawImage(levelBackground, scrollX, 0, drawWidth, drawHeight);
    ctx.drawImage(levelBackground, scrollX + drawWidth, 0, drawWidth, drawHeight);

    if (scrollX > 0) {
        ctx.drawImage(levelBackground, scrollX - drawWidth, 0, drawWidth, drawHeight);
    }
}

function drawPlatforms() {
    const { currentLevel, camera, player } = state;
    const isShadow = player?.shadowShift;

    // Neon-Sync: platforms pulse with bass
    const bassPulse = neonSync.isActive ? neonSync.bassIntensity : 0;
    const time = performance.now() * 0.001; // time-based animation

    // Ambient scan-line sweep (moves across all platforms)
    const scanX = ((time * 60) % (CONFIG.width + 200)) - 100;

    for (const platform of currentLevel.platforms) {
        const x = platform.x - camera.x;
        const y = platform.y - camera.y;
        const w = platform.width;
        const h = platform.height;

        // Shadow platforms have a different visual style
        const isShadowPlatform = h === 24;

        ctx.save();

        if (isShadowPlatform) {
            drawShadowPlatform(x, y, w, h, isShadow, bassPulse, time);
        } else {
            drawCyberPlatform(x, y, w, h, bassPulse, time, scanX);
        }

        ctx.restore();
    }
}

/**
 * Draws a normal cyber-platform with struts, glow, grid pattern,
 * circuit lines, rivets, corner accents and animated neon pulse.
 */
function drawCyberPlatform(x, y, w, h, bassPulse, time, scanX) {
    const glowBoost = 18 + bassPulse * 20;
    const topBarH = 4 + bassPulse * 2;
    const botBarH = 3 + bassPulse * 1;
    const bodyY = y + topBarH;
    const bodyH = h - topBarH - botBarH;

    // --- 1) OUTER GLOW LAYER (soft wide glow behind platform) ---
    ctx.save();
    ctx.shadowColor = '#ff2bd6';
    ctx.shadowBlur = glowBoost + 12;
    ctx.fillStyle = 'rgba(255,43,214,0.03)';
    ctx.fillRect(x - 4, y - 4, w + 8, h + 8);
    ctx.restore();

    // --- 2) PLATFORM BODY (dark metallic fill) ---
    ctx.fillStyle = '#0e0e24';
    ctx.fillRect(x, y, w, h);

    // --- 3) GRID / HATCH PATTERN on body ---
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.strokeStyle = '#ff2bd6';
    ctx.lineWidth = 0.5;
    const gridSize = 12;
    // Vertical grid lines
    for (let gx = x + gridSize; gx < x + w; gx += gridSize) {
        ctx.beginPath();
        ctx.moveTo(gx, bodyY);
        ctx.lineTo(gx, bodyY + bodyH);
        ctx.stroke();
    }
    // Horizontal grid lines
    for (let gy = bodyY + gridSize; gy < bodyY + bodyH; gy += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
    }
    ctx.restore();

    // --- 4) CIRCUIT LINES (horizontal accent lines running through body) ---
    ctx.save();
    ctx.globalAlpha = 0.25 + bassPulse * 0.15;
    ctx.strokeStyle = '#21e6ff';
    ctx.lineWidth = 1;
    // Upper circuit line
    const circuitY1 = bodyY + Math.floor(bodyH * 0.3);
    ctx.beginPath();
    ctx.moveTo(x + 6, circuitY1);
    ctx.lineTo(x + w - 6, circuitY1);
    ctx.stroke();
    // Lower circuit line (dashed)
    const circuitY2 = bodyY + Math.floor(bodyH * 0.7);
    ctx.setLineDash([8, 6]);
    ctx.beginPath();
    ctx.moveTo(x + 10, circuitY2);
    ctx.lineTo(x + w - 10, circuitY2);
    ctx.stroke();
    ctx.setLineDash([]);
    // Small circuit nodes (dots at intersections)
    ctx.fillStyle = '#21e6ff';
    for (let nx = x + 20; nx < x + w - 10; nx += 40) {
        ctx.fillRect(nx - 1.5, circuitY1 - 1.5, 3, 3);
    }
    ctx.restore();

    // --- 5) DIAGONAL STRUTS / BRACES underneath ---
    if (h >= 28) {
        ctx.save();
        ctx.globalAlpha = 0.3 + bassPulse * 0.1;
        ctx.strokeStyle = '#ff2bd6';
        ctx.lineWidth = 1.5;
        const strutSpacing = 50;
        const strutCount = Math.floor(w / strutSpacing);
        for (let i = 1; i <= strutCount; i++) {
            const sx = x + i * strutSpacing;
            if (sx >= x + w - 5) break;
            // Diagonal from top-edge down to bottom
            ctx.beginPath();
            ctx.moveTo(sx, y + topBarH);
            ctx.lineTo(sx - 12, y + h - botBarH);
            ctx.stroke();
            // Cross-brace
            ctx.beginPath();
            ctx.moveTo(sx, y + topBarH);
            ctx.lineTo(sx + 12, y + h - botBarH);
            ctx.stroke();
        }
        ctx.restore();
    }

    // --- 6) TOP NEON BAR (magenta glow strip) ---
    ctx.save();
    ctx.shadowColor = '#ff2bd6';
    ctx.shadowBlur = glowBoost;
    ctx.fillStyle = '#ff2bd6';
    ctx.fillRect(x, y, w, topBarH);
    // Inner bright core of top bar
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255,200,240,0.5)';
    ctx.fillRect(x, y, w, Math.max(1, topBarH * 0.4));
    ctx.restore();

    // --- 7) BOTTOM NEON EDGE (cyan glow strip) ---
    ctx.save();
    ctx.shadowColor = '#21e6ff';
    ctx.shadowBlur = glowBoost * 0.7;
    ctx.fillStyle = '#21e6ff';
    ctx.fillRect(x, y + h - botBarH, w, botBarH);
    // Inner bright core
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(200,240,255,0.4)';
    ctx.fillRect(x, y + h - botBarH, w, Math.max(1, botBarH * 0.4));
    ctx.restore();

    // --- 8) RIVETS (small dots along top edge) ---
    ctx.save();
    ctx.fillStyle = '#ff7aed';
    ctx.shadowColor = '#ff2bd6';
    ctx.shadowBlur = 4;
    const rivetSpacing = 24;
    for (let rx = x + rivetSpacing; rx < x + w - 6; rx += rivetSpacing) {
        ctx.beginPath();
        ctx.arc(rx, y + topBarH + 3, 1.8, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();

    // --- 9) CORNER ACCENTS (small L-brackets at corners) ---
    ctx.save();
    ctx.strokeStyle = '#ff2bd6';
    ctx.lineWidth = 2;
    ctx.shadowColor = '#ff2bd6';
    ctx.shadowBlur = 6;
    const ca = 8; // accent length
    // Top-left
    ctx.beginPath();
    ctx.moveTo(x, y + ca); ctx.lineTo(x, y); ctx.lineTo(x + ca, y);
    ctx.stroke();
    // Top-right
    ctx.beginPath();
    ctx.moveTo(x + w - ca, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + ca);
    ctx.stroke();
    // Bottom-left
    ctx.beginPath();
    ctx.moveTo(x, y + h - ca); ctx.lineTo(x, y + h); ctx.lineTo(x + ca, y + h);
    ctx.stroke();
    // Bottom-right
    ctx.beginPath();
    ctx.moveTo(x + w - ca, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - ca);
    ctx.stroke();
    ctx.restore();

    // --- 10) ANIMATED SCAN-LINE SWEEP (moving highlight) ---
    const localScanX = scanX - x;
    if (localScanX > -30 && localScanX < w + 30) {
        ctx.save();
        const grad = ctx.createLinearGradient(x + localScanX - 25, 0, x + localScanX + 25, 0);
        grad.addColorStop(0, 'rgba(255,43,214,0)');
        grad.addColorStop(0.5, 'rgba(255,43,214,0.18)');
        grad.addColorStop(1, 'rgba(255,43,214,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(x, y, w, h);
        ctx.restore();
    }

    // --- 11) PULSING ENERGY DOTS along circuit line (animated) ---
    ctx.save();
    ctx.shadowColor = '#21e6ff';
    ctx.shadowBlur = 6 + bassPulse * 4;
    ctx.fillStyle = '#21e6ff';
    const dotSpeed = time * 80;
    const dotSpacing = 60;
    for (let dx = (dotSpeed % dotSpacing); dx < w; dx += dotSpacing) {
        const dotX = x + dx;
        if (dotX > x + 6 && dotX < x + w - 6) {
            ctx.beginPath();
            ctx.arc(dotX, bodyY + Math.floor(bodyH * 0.3), 2, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();
}

/**
 * Draws a shadow platform with purple/violet cyberpunk style.
 * Same detail level but with shadow-theme colors.
 */
function drawShadowPlatform(x, y, w, h, isShadow, bassPulse, time) {
    const alpha = isShadow ? 1 : 0.15;
    const glowBoost = isShadow ? (22 + bassPulse * 14) : 4;
    const topBarH = 3 + bassPulse * 1;
    const botBarH = 2 + bassPulse * 1;
    const bodyY = y + topBarH;
    const bodyH = h - topBarH - botBarH;

    ctx.globalAlpha = alpha;

    // --- Outer glow ---
    ctx.save();
    ctx.shadowColor = '#b388ff';
    ctx.shadowBlur = glowBoost + 8;
    ctx.fillStyle = 'rgba(179,136,255,0.03)';
    ctx.fillRect(x - 3, y - 3, w + 6, h + 6);
    ctx.restore();

    // --- Body ---
    ctx.fillStyle = '#1a0a30';
    ctx.fillRect(x, y, w, h);

    // --- Grid pattern ---
    ctx.save();
    ctx.globalAlpha = alpha * 0.1;
    ctx.strokeStyle = '#b388ff';
    ctx.lineWidth = 0.5;
    const gridSize = 10;
    for (let gx = x + gridSize; gx < x + w; gx += gridSize) {
        ctx.beginPath();
        ctx.moveTo(gx, bodyY);
        ctx.lineTo(gx, bodyY + bodyH);
        ctx.stroke();
    }
    for (let gy = bodyY + gridSize; gy < bodyY + bodyH; gy += gridSize) {
        ctx.beginPath();
        ctx.moveTo(x, gy);
        ctx.lineTo(x + w, gy);
        ctx.stroke();
    }
    ctx.restore();

    // --- Circuit lines ---
    ctx.save();
    ctx.globalAlpha = alpha * (0.2 + bassPulse * 0.12);
    ctx.strokeStyle = '#7c3cff';
    ctx.lineWidth = 0.8;
    const circuitY = bodyY + Math.floor(bodyH * 0.5);
    ctx.beginPath();
    ctx.moveTo(x + 4, circuitY);
    ctx.lineTo(x + w - 4, circuitY);
    ctx.stroke();
    // Circuit nodes
    ctx.fillStyle = '#7c3cff';
    for (let nx = x + 15; nx < x + w - 8; nx += 35) {
        ctx.fillRect(nx - 1, circuitY - 1, 2, 2);
    }
    ctx.restore();

    // --- Diagonal struts ---
    ctx.save();
    ctx.globalAlpha = alpha * 0.25;
    ctx.strokeStyle = '#b388ff';
    ctx.lineWidth = 1;
    const strutSpacing = 45;
    const strutCount = Math.floor(w / strutSpacing);
    for (let i = 1; i <= strutCount; i++) {
        const sx = x + i * strutSpacing;
        if (sx >= x + w - 4) break;
        ctx.beginPath();
        ctx.moveTo(sx, y + topBarH);
        ctx.lineTo(sx - 10, y + h - botBarH);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(sx, y + topBarH);
        ctx.lineTo(sx + 10, y + h - botBarH);
        ctx.stroke();
    }
    ctx.restore();

    // --- Top neon bar ---
    ctx.save();
    ctx.shadowColor = '#b388ff';
    ctx.shadowBlur = glowBoost;
    ctx.fillStyle = '#b388ff';
    ctx.fillRect(x, y, w, topBarH);
    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(220,200,255,0.4)';
    ctx.fillRect(x, y, w, Math.max(1, topBarH * 0.35));
    ctx.restore();

    // --- Bottom neon bar ---
    ctx.save();
    ctx.shadowColor = '#7c3cff';
    ctx.shadowBlur = glowBoost * 0.6;
    ctx.fillStyle = '#7c3cff';
    ctx.fillRect(x, y + h - botBarH, w, botBarH);
    ctx.restore();

    // --- Rivets ---
    ctx.save();
    ctx.fillStyle = '#c9a0ff';
    ctx.shadowColor = '#b388ff';
    ctx.shadowBlur = 3;
    for (let rx = x + 20; rx < x + w - 6; rx += 22) {
        ctx.beginPath();
        ctx.arc(rx, y + topBarH + 2, 1.5, 0, Math.PI * 2);
        ctx.fill();
    }
    ctx.restore();

    // --- Corner accents ---
    ctx.save();
    ctx.strokeStyle = '#b388ff';
    ctx.lineWidth = 1.5;
    ctx.shadowColor = '#b388ff';
    ctx.shadowBlur = 4;
    const ca = 6;
    ctx.beginPath();
    ctx.moveTo(x, y + ca); ctx.lineTo(x, y); ctx.lineTo(x + ca, y);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + w - ca, y); ctx.lineTo(x + w, y); ctx.lineTo(x + w, y + ca);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x, y + h - ca); ctx.lineTo(x, y + h); ctx.lineTo(x + ca, y + h);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x + w - ca, y + h); ctx.lineTo(x + w, y + h); ctx.lineTo(x + w, y + h - ca);
    ctx.stroke();
    ctx.restore();

    // --- Pulsing energy dots ---
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.shadowColor = '#7c3cff';
    ctx.shadowBlur = 5 + bassPulse * 3;
    ctx.fillStyle = '#7c3cff';
    const dotSpeed = time * 60;
    const dotSpacing = 55;
    for (let dx = (dotSpeed % dotSpacing); dx < w; dx += dotSpacing) {
        const dotX = x + dx;
        if (dotX > x + 4 && dotX < x + w - 4) {
            ctx.beginPath();
            ctx.arc(dotX, circuitY, 1.8, 0, Math.PI * 2);
            ctx.fill();
        }
    }
    ctx.restore();
}

function drawGems() {
    const { currentLevel, camera } = state;
    for (const gem of currentLevel.gems) {
        if (gem.collected) continue;

        const x = gem.x - camera.x;
        const y = gem.y - camera.y;

        ctx.save();
        ctx.translate(x + 13, y + 13);

        ctx.shadowColor = '#ff2bd6';
        ctx.shadowBlur = 18;

        ctx.fillStyle = '#ff2bd6';
        ctx.beginPath();
        ctx.moveTo(0, -14);
        ctx.lineTo(14, 0);
        ctx.lineTo(0, 14);
        ctx.lineTo(-14, 0);
        ctx.closePath();
        ctx.fill();

        ctx.fillStyle = '#ffd6fb';
        ctx.beginPath();
        ctx.moveTo(0, -8);
        ctx.lineTo(7, 0);
        ctx.lineTo(0, 8);
        ctx.lineTo(-7, 0);
        ctx.closePath();
        ctx.fill();

        ctx.restore();
    }
}

function drawProjectiles() {
    for (const projectile of state.projectiles) {
        projectile.draw(ctx, state.camera);
    }
}

function drawExit() {
    const { currentLevel, camera } = state;
    const exit = currentLevel.exit;
    const x = exit.x - camera.x;
    const y = exit.y - camera.y;

    // Neon-Sync: exit portal pulses with the beat
    const bassPulse = neonSync.isActive ? neonSync.bassIntensity : 0;
    const portalGlow = 25 + bassPulse * 25;

    ctx.save();

    ctx.shadowColor = '#21e6ff';
    ctx.shadowBlur = portalGlow;

    ctx.strokeStyle = '#21e6ff';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, exit.width, exit.height);

    ctx.fillStyle = `rgba(33, 230, 255, ${0.15 + bassPulse * 0.12})`;
    ctx.fillRect(x, y, exit.width, exit.height);

    ctx.fillStyle = '#ff2bd6';
    ctx.font = '14px monospace';
    ctx.fillText('EXIT', x + 16, y + 56);

    ctx.restore();
}

function drawBonusBlocks() {
    const { currentLevel, camera } = state;
    if (!currentLevel.bonusBlocks) return;

    for (const block of currentLevel.bonusBlocks) {
        const bumpOffset = block.bumpTimer > 0
            ? -Math.sin(block.bumpTimer * 40) * 8
            : 0;

        const x = block.x - camera.x;
        const y = block.y - camera.y + bumpOffset;

        // Multi-hit block state
        const maxHits = block.hits ?? 1;
        const hitsLeft = block.hitsLeft ?? maxHits;
        const isMultiHit = maxHits > 1;
        const isDepleted = block.used || hitsLeft <= 0;

        ctx.save();

        // Glow effect: stronger when more hits remain
        if (!isDepleted) {
            const glowIntensity = isMultiHit ? 12 + hitsLeft * 6 : 18;
            ctx.shadowColor = isMultiHit ? '#fb923c' : '#facc15';
            ctx.shadowBlur = glowIntensity;
        } else {
            ctx.shadowColor = '#64748b';
            ctx.shadowBlur = 6;
        }

        // Block body
        if (isDepleted) {
            ctx.fillStyle = '#1e293b';
        } else if (isMultiHit) {
            // Multi-hit blocks have a distinct orange tint
            const orangeIntensity = Math.floor(100 + hitsLeft * 40);
            ctx.fillStyle = `rgb(${orangeIntensity}, 30, 60)`;
        } else {
            ctx.fillStyle = '#3b0764';
        }
        ctx.fillRect(x, y, block.width, block.height);

        // Border
        if (isDepleted) {
            ctx.strokeStyle = '#64748b';
        } else if (isMultiHit) {
            ctx.strokeStyle = '#fb923c';
        } else {
            ctx.strokeStyle = '#facc15';
        }
        ctx.lineWidth = 3;
        ctx.strokeRect(x, y, block.width, block.height);

        // Block symbol
        ctx.shadowBlur = 0;
        if (isDepleted) {
            ctx.fillStyle = '#64748b';
            ctx.font = '900 24px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('X', x + block.width / 2, y + 29);
        } else if (isMultiHit) {
            // Multi-hit: show remaining hits count
            ctx.fillStyle = '#fb923c';
            ctx.font = '900 22px monospace';
            ctx.textAlign = 'center';
            ctx.fillText(`${hitsLeft}`, x + block.width / 2, y + 29);
            // Small indicator dots below number
            const dotY = y + block.height - 8;
            const dotSpacing = 8;
            const startX = x + block.width / 2 - ((maxHits - 1) * dotSpacing) / 2;
            for (let i = 0; i < maxHits; i++) {
                ctx.fillStyle = i < hitsLeft ? '#fb923c' : '#4a2020';
                ctx.beginPath();
                ctx.arc(startX + i * dotSpacing, dotY, 2.5, 0, Math.PI * 2);
                ctx.fill();
            }
        } else {
            ctx.fillStyle = '#facc15';
            ctx.font = '900 24px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('?', x + block.width / 2, y + 29);
        }

        ctx.restore();
    }
}

/**
 * Draw player with all effect overlays (shadow energy bar, shadow enemy auras).
 * This replaces the prototype patching pattern.
 */
function drawPlayerWithEffects() {
    const { player, camera, currentLevel } = state;
    const screenX = player.x - camera.x;
    const screenY = player.y - camera.y;

    // --- Dash Trail / Afterimages ---
    if (player.dashTrail && player.dashTrail.length > 0) {
        const sprite = getPlayerSprite();
        for (const ghost of player.dashTrail) {
            const gx = ghost.x - camera.x;
            const gy = ghost.y - camera.y;

            ctx.save();
            ctx.globalAlpha = Math.max(0, ghost.alpha * 0.6);

            // Ghost aura
            ctx.shadowColor = '#7c3cff';
            ctx.shadowBlur = 20;
            ctx.fillStyle = 'rgba(124, 60, 255, 0.25)';
            ctx.beginPath();
            ctx.ellipse(
                gx + ghost.width / 2,
                gy + ghost.height / 2,
                ghost.width * 1.05,
                ghost.height * 0.75,
                0,
                0,
                Math.PI * 2
            );
            ctx.fill();

            // Ghost body
            if (sprite && sprite.loaded) {
                const drawH = ghost.height;
                const scale = drawH / sprite.frameHeight;
                const scaledW = sprite.frameWidth * scale;
                const offsetX = (ghost.width - scaledW) / 2;

                // Tinted silhouette
                ctx.globalAlpha = Math.max(0, ghost.alpha * 0.4);
                ctx.fillStyle = 'rgba(124, 60, 255, 0.5)';
                ctx.fillRect(gx + offsetX, gy, scaledW, drawH);
            } else {
                ctx.fillStyle = 'rgba(124, 60, 255, 0.4)';
                ctx.fillRect(gx, gy, ghost.width, ghost.height);
            }

            ctx.restore();
        }
    }

    // Core player draw
    player.draw(ctx, camera);

    // Shadow energy bar (was shadow-player-effects.js prototype patch)
    drawShadowEnergyBar(ctx, player, screenX, screenY);

    // Shadow enemy auras (was shadow-enemy-effects.js prototype patch)
    drawShadowEnemyAuras(ctx, player, camera, currentLevel);

    // Key portal system rendering (was key-portal-system.js prototype patch)
    drawKeyPortalSystem(ctx, player, camera, currentLevel);
}

function render() {
    const { currentLevel, camera, player } = state;

    if (state.gameState === 'intro') {
        drawIntro(ctx, state.introTime);
        return;
    }

    if (state.gameState === 'title') {
        drawTitleScreen(ctx);
        return;
    }

    if (state.gameState === 'credits') {
        drawCreditsScreen(ctx);
        return;
    }

    if (state.gameState === 'gameOver') {
        drawBackground();
        drawLevelFxBehind(ctx, camera, currentLevel, CONFIG);
        drawPlatforms();
        drawGems();
        drawExit();
        drawEnemies();
        drawBoss();
        drawParticles(ctx, camera);
        drawPlayerWithEffects();
        drawLevelFxFront(ctx, camera, currentLevel, CONFIG);

        drawGameOverScreen();
        return;
    }

    if (state.gameState === 'levelComplete') {
        drawBackground();
        drawLevelFxBehind(ctx, camera, currentLevel, CONFIG);
        drawPlatforms();
        drawGems();
        drawExit();
        drawEnemies();
        drawBoss();
        drawParticles(ctx, camera);
        drawPlayerWithEffects();
        drawLevelFxFront(ctx, camera, currentLevel, CONFIG);
        drawLevelCompleteScreen();
        // Shop button on level complete screen
        if (!isShopOpen()) {
            drawShopButtonOnLevelComplete(ctx);
        }
        // Shop overlay on top of level complete
        if (isShopOpen()) {
            drawShop(ctx);
        }
        return;
    }

    drawBackground();
    drawLevelFxBehind(ctx, camera, currentLevel, CONFIG);

    // Shadow areas (subtle dark zones)
    drawShadowAreas(ctx, camera, currentLevel);

    drawPlatforms();
    drawBonusBlocks();
    drawFloatingItems(ctx, camera);
    drawGems();
    drawExit();

    // Enemy sight cones (rendered behind enemies)
    drawSightCones(ctx, camera, currentLevel, player);

    drawEnemies();
    drawBoss();
    drawBossProjectiles();
    drawEnemyProjectiles();
    drawProjectiles();
    drawParticles(ctx, camera);
    drawPlayerWithEffects();

    drawLevelFxFront(ctx, camera, currentLevel, CONFIG);
    drawHud();

    // Stealth HUD indicator
    drawStealthHUD(ctx, player, state.stealthState);

    // Alert flash effect
    drawAlertFlash(ctx, state._renderDt || 0);

    // Checkpoint indicators
    drawCheckpoints();

    // Environmental Hazards (before enemies, after platforms)
    drawHazards(ctx, camera, currentLevel);

    // Hack terminals
    drawHackTerminals(ctx, camera);

    // Data logs (collectible lore)
    drawDataLogs(ctx, camera, currentLevel);

    // NPCs
    drawNPCs(ctx, camera, currentLevel);

    // Shop terminals
    drawShopTerminals(ctx, camera);

    // Buff indicators
    drawBuffIndicators(ctx, player);

    // Skill point HUD indicator
    drawSkillPointHUD(ctx);

    // Pause overlay
    if (state.paused) {
        drawPauseOverlay();
    }

    // Hacking minigame overlay (renders on top of everything)
    if (isHacking()) {
        drawHacking(ctx);
    }

    // Shop overlay (renders on top of everything, even hacking)
    if (isShopOpen()) {
        drawShop(ctx);
    }

    // Skill tree overlay
    if (isSkillTreeOpen()) {
        drawSkillTree(ctx);
    }

    // NPC dialog overlay
    if (isNPCDialogOpen()) {
        drawNPCDialogOverlay(ctx);
    }

    // Options overlay (renders on top of absolutely everything)
    if (state.optionsOpen) {
        drawOptionsMenu(ctx);
    }

    // Debug level-select overlay (dev tool, renders above everything else)
    if (CONFIG.debugLevelSkip && state.debugLevelSelectOpen) {
        drawDebugLevelSelect(ctx);
    }
}

// --- Debug weapon switching ---

function switchWeaponForDebug(weaponId) {
    const { player } = state;
    player.setWeapon(weaponId);
    state.weaponHudPulse = 0.45;
    playSound('weaponPickup');

    showCenterMessage(
        getWeaponDisplayName(player.weaponId, player.weaponLevel),
        0.85
    );
}

// --- Game Loop ---

function loop(timestamp) {
    const dt = Math.min((timestamp - state.lastTime) / 1000, 0.033);
    state.lastTime = timestamp;
    state.introTime = timestamp;
    state._renderDt = dt;

    update(dt);
    saveKeySnapshot();
    render();

    requestAnimationFrame(loop);
}

// --- Event Handlers ---

function handleKeyDown(e) {
    // Fullscreen API requires a user gesture context (keydown/click).
    // The options menu processes input in the rAF loop, where requestFullscreen
    // is NOT allowed. So we intercept fullscreen toggles here in the keydown handler.
    if (state.optionsOpen && isFullscreenOptionSelected()) {
        const toggleKeys = ['ArrowLeft', 'ArrowRight', 'Space', 'Enter', 'KeyE', 'KeyF', 'KeyW', 'KeyA', 'KeyD'];
        if (toggleKeys.includes(e.code)) {
            const canvas = document.getElementById('game');
            // IMPORTANT: Must call with proper this-binding!
            // (canvas.requestFullscreen || canvas.webkitRequestFullscreen)() loses this -> Illegal invocation
            if (!document.fullscreenElement) {
                if (canvas.requestFullscreen) {
                    canvas.requestFullscreen().catch(() => {});
                } else if (canvas.webkitRequestFullscreen) {
                    canvas.webkitRequestFullscreen();
                } else if (document.documentElement.requestFullscreen) {
                    document.documentElement.requestFullscreen().catch(() => {});
                }
            } else {
                if (document.exitFullscreen) {
                    document.exitFullscreen().catch(() => {});
                } else if (document.webkitExitFullscreen) {
                    document.webkitExitFullscreen();
                }
            }
            markFullscreenHandled(); // tell rAF handler to skip its own call
        }
    }

    if (e.repeat) return;

    // Options menu handles its own keyboard input
    if (state.optionsOpen) return;

    if (state.gameState === 'intro' && e.code === 'Space') {
        state.gameState = 'title';
        playMusic('title');
        return;
    }

    if (state.gameState === 'title') {
        const action = handleTitleKey(e.code);

        const finalAction = action;

        if (finalAction === 'CREDITS') {
            initCreditsScreen();
            stopMusic();
            playMusic('credits');
            state.gameState = 'credits';
        }

        if (finalAction === 'NEW GAME') {
            stopMusic();
            startNewGame();
        }

        if (finalAction === 'CONTINUE') {
            continueFromSave();
        }

        if (finalAction === 'OPTIONS') {
            initOptionsMenu();
            state.optionsPreviousState = 'title';
            state.optionsOpen = true;
        }

        if (finalAction === 'EXIT') {
            state.gameState = 'intro';
            return;
        }

        return;
    }

    if (state.gameState === 'credits' && e.code === 'Escape') {
        stopMusic();
        playMusic('title');
        state.gameState = 'title';
        return;
    }

    if (state.gameState === 'credits' && (e.code === 'Enter' || e.code === 'Space')) {
        advanceCreditsPhase();
        return;
    }

    if (state.gameState === 'levelComplete' && e.code === 'Enter') {
        // Enter purchases items while the shop is open.
        if (isShopOpen()) return;
        loadNextLevel(); // handles stopping old music + starting new
        if (state.gameState === 'credits') {
            playMusic('credits');
            return;
        }
        state.gameState = 'playing';
        return;
    }

    // Shop access on Level Complete screen
    if (state.gameState === 'levelComplete') {
        if (handleShopKeyOnLevelComplete(e.code)) {
            return;
        }
    }

    if (state.gameState === 'gameOver') {
        if (e.code === 'Enter' || e.code === 'Space') {
            retryCurrentLevel();
            return;
        }

        if (e.code === 'Escape') {
            stopMusic();
            state.gameState = 'title';
            playMusic('title');
            return;
        }
    }

    if (state.gameState === 'playing') {
        // Hacking minigame: Escape aborts
        if (isHacking() && e.code === 'Escape') {
            abortHacking();
            return;
        }

        if (CONFIG.debugWeaponSwitch) {
            if (e.code === 'Digit1') switchWeaponForDebug(WEAPON_IDS.BLASTER);
            if (e.code === 'Digit2') switchWeaponForDebug(WEAPON_IDS.SPREAD);
            if (e.code === 'Digit3') switchWeaponForDebug(WEAPON_IDS.LASER);
            if (e.code === 'Digit4') switchWeaponForDebug(WEAPON_IDS.WAVE);
            if (e.code === 'Digit5') switchWeaponForDebug(WEAPON_IDS.BOUNCE);
            if (e.code === 'Digit6') switchWeaponForDebug(WEAPON_IDS.PLASMA);
        }

        // Pause: Escape or P key
        if (e.code === 'Escape' || e.code === 'KeyP') {
            togglePause();
            return;
        }

        // Skill Tree: T key
        if (e.code === 'KeyT') {
            if (isSkillTreeOpen()) {
                closeSkillTree();
            } else {
                openSkillTree();
            }
            return;
        }
    }

    // Debug level-select overlay: navigate/confirm/close
    if (CONFIG.debugLevelSkip && state.debugLevelSelectOpen) {
        if (e.code === 'Escape') {
            state.debugLevelSelectOpen = false;
            return;
        }
        if (e.code === 'ArrowUp' || e.code === 'KeyW') {
            state.debugLevelSelectIndex =
                (state.debugLevelSelectIndex - 1 + LEVEL_COUNT) % LEVEL_COUNT;
            return;
        }
        if (e.code === 'ArrowDown' || e.code === 'KeyS') {
            state.debugLevelSelectIndex = (state.debugLevelSelectIndex + 1) % LEVEL_COUNT;
            return;
        }
        if (e.code === 'Enter' || e.code === 'Space') {
            state.debugLevelSelectOpen = false;
            state.paused = false;
            debugJumpToLevel(state.debugLevelSelectIndex);
            return;
        }
        return;
    }

    // Unpause: any key while paused
    if (state.paused) {
        if (e.code === 'Escape' || e.code === 'KeyP') {
            togglePause();
            return;
        }
        // Open debug level-select from pause menu
        if (CONFIG.debugLevelSkip && e.code === 'KeyL') {
            state.debugLevelSelectIndex = state.currentLevelIndex;
            state.debugLevelSelectOpen = true;
            return;
        }
        // Open options from pause menu
        if (e.code === 'KeyO' || e.code === 'Enter' || e.code === 'Space') {
            if (!state.optionsOpen) {
                initOptionsMenu();
                state.optionsPreviousState = state.pausePreviousState ?? 'playing';
                state.optionsOpen = true;
            }
            return;
        }
    }
}
window.addEventListener('keydown', handleKeyDown);

canvas.addEventListener('click', () => {
    if (state.optionsOpen) return;
    if (state.gameState === 'intro') {
        state.gameState = 'title';
        playMusic('title');
        return;
    }

    if (state.gameState === 'title') {
        const action = handleTitleClick();

        if (action === 'NEW GAME') {
            stopMusic();
            startNewGame();
        }

        if (action === 'CONTINUE') {
            continueFromSave();
        }

        if (action === 'CREDITS') {
            initCreditsScreen();
            stopMusic();
            playMusic('credits');
            state.gameState = 'credits';
        }

        if (action === 'OPTIONS') {
            initOptionsMenu();
            state.optionsPreviousState = 'title';
            state.optionsOpen = true;
        }

        if (action === 'EXIT') {
            state.gameState = 'intro';
        }
    }

    if (state.gameState === 'levelComplete') {
        if (isShopOpen()) return;
        loadNextLevel(); // handles stopping old music + starting new
        if (state.gameState === 'credits') {
            playMusic('credits');
            return;
        }
        state.gameState = 'playing';
        return;
    }

    if (state.gameState === 'gameOver') {
        retryCurrentLevel();
        return;
    }
});

// --- Continue from Save ---

function continueFromSave() {
    stopMusic();
    const saveData = loadGame();
    if (saveData) {
        // Restore from save: load the saved level
        state.currentLevelIndex = saveData.levelIndex;
        state.currentLevel = getLevel(saveData.levelIndex);
        state.levelBackground.src = state.currentLevel.background;

        initializeLevelState(state.currentLevel);
        if (saveData.level) {
            // JSON snapshots omit sprite animation instances; updateEnemies rebuilds them.
            state.currentLevel = saveData.level;
            state.currentLevel.platforms = state.currentLevel.basePlatforms ?? state.currentLevel.platforms;
            state.currentLevel.basePlatforms = [...state.currentLevel.platforms];
            initStealthForLevel(state.currentLevel);
        }
        const player = state.player;
        player.lives = saveData.lives;
        player.score = saveData.score;
        player.weaponId = saveData.weaponId;
        player.weaponLevel = saveData.weaponLevel;
        player.gems = saveData.gems;
        player.keys = saveData.keys ?? 0;
        player.x = saveData.x ?? state.currentLevel.spawn.x;
        player.y = saveData.y ?? state.currentLevel.spawn.y;
        player.prevY = player.y;
        player.energy = saveData.energy ?? 100;
        player.deathsThisLevel = saveData.deathsThisLevel ?? 0;
        player.shootCooldown = 0;
        player.shadowShift = saveData.shadowShift === true;
        player.shadowEnergy = Math.max(0, Math.min(100, saveData.shadowEnergy ?? 100));
        for (const buff of ['_magnetTimer', '_shieldTimer', '_speedBoostTimer', '_doubleJumpCharges']) {
            const value = saveData.buffs?.[buff];
            player[buff] = Number.isFinite(value) && value >= 0 ? value : 0;
        }
        player.syncShadowPlatforms(state.currentLevel);
        state.checkpoint = saveData.checkpoint ?? null;
        state.camera.x = 0;
        state.camera.y = 0;
        initLevelFx();
        state.projectiles.length = 0;
        state.bossProjectiles.length = 0;
        state.enemyProjectiles.length = 0;
        state.levelStats = createLevelStats(state.currentLevel);
        state.levelStats.startedAt -= saveData.elapsedMs ?? 0;
        state.gameOverStats = null;
        state.speedrunStartTime = performance.now() - (saveData.elapsedMs ?? 0);
        state.speedrunActive = true;
        state.speedrunLevelTimes = [];
        if (saveData.completed) {
            loadNextLevel();
            state.gameState = state.gameState === 'credits' ? 'credits' : 'playing';
            if (state.gameState === 'credits') playMusic('credits');
            return;
        }

        playMusic(state.currentLevel.music ?? 'level1');
        state.gameState = 'playing';
    } else {
        // No save available, just start a new game
        startNewGame();
    }
}

// --- Pause System ---

function togglePause() {
    if (state.gameState !== 'playing' && !state.paused) return;

    state.paused = !state.paused;

    if (state.paused) {
        saveGame(state);
        state.pausePreviousState = state.gameState;
    } else {
        state.gameState = state.pausePreviousState ?? 'playing';
        state.pausePreviousState = null;
    }
}

function drawPauseOverlay() {
    const { ctx } = state;

    ctx.save();

    ctx.fillStyle = 'rgba(3, 7, 18, 0.82)';
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    ctx.fillStyle = 'rgba(33, 230, 255, 0.03)';
    for (let i = 0; i < CONFIG.height; i += 4) {
        ctx.fillRect(0, i, CONFIG.width, 1);
    }

    ctx.shadowColor = '#21e6ff';
    ctx.shadowBlur = 30;
    ctx.fillStyle = '#21e6ff';
    ctx.font = '900 52px monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PAUSED', CONFIG.width / 2, CONFIG.height / 2 - 30);

    ctx.shadowBlur = 0;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    ctx.font = '700 16px monospace';
    ctx.fillText('ESC / P to Resume', CONFIG.width / 2, CONFIG.height / 2 + 20);

    ctx.fillStyle = 'rgba(34, 197, 94, 0.6)';
    ctx.font = '700 13px monospace';
    ctx.fillText('Game Saved', CONFIG.width / 2, CONFIG.height / 2 + 50);

    ctx.fillStyle = 'rgba(33, 230, 255, 0.6)';
    ctx.font = '700 13px monospace';
    ctx.fillText('ENTER / SPACE for Options', CONFIG.width / 2, CONFIG.height / 2 + 76);

    ctx.fillStyle = 'rgba(250, 204, 21, 0.6)';
    ctx.font = '700 13px monospace';
    ctx.fillText('T for Skill Tree', CONFIG.width / 2, CONFIG.height / 2 + 96);

    if (CONFIG.debugLevelSkip) {
        ctx.fillStyle = 'rgba(248, 113, 113, 0.6)';
        ctx.font = '700 13px monospace';
        ctx.fillText('L for Debug Levels', CONFIG.width / 2, CONFIG.height / 2 + 116);
    }

    ctx.fillStyle = 'rgba(255, 255, 255, 0.4)';
    ctx.font = '700 12px monospace';
    ctx.fillText(
        `Level ${state.currentLevelIndex + 1}: ${state.currentLevel?.name ?? '---'}`,
        CONFIG.width / 2,
        CONFIG.height / 2 + 80
    );

    ctx.textAlign = 'left';
    ctx.restore();
}

function drawDebugLevelSelect(ctx) {
    ctx.save();

    ctx.fillStyle = 'rgba(3, 7, 18, 0.9)';
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);

    ctx.textAlign = 'center';
    ctx.shadowColor = '#f87171';
    ctx.shadowBlur = 20;
    ctx.fillStyle = '#f87171';
    ctx.font = '900 28px monospace';
    ctx.fillText('DEBUG: JUMP TO LEVEL', CONFIG.width / 2, 70);
    ctx.shadowBlur = 0;

    ctx.font = '700 13px monospace';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.5)';
    ctx.fillText('UP/DOWN to select, ENTER to jump, ESC to cancel', CONFIG.width / 2, 100);

    const rowHeight = 32;
    const startY = 140;
    for (let i = 0; i < LEVEL_COUNT; i++) {
        const level = getLevel(i);
        const selected = i === state.debugLevelSelectIndex;
        const y = startY + i * rowHeight;

        if (selected) {
            ctx.fillStyle = 'rgba(248, 113, 113, 0.18)';
            ctx.fillRect(CONFIG.width / 2 - 220, y - 20, 440, rowHeight);
        }

        ctx.fillStyle = selected ? '#ffffff' : 'rgba(255, 255, 255, 0.55)';
        ctx.font = selected ? '700 16px monospace' : '700 14px monospace';
        ctx.fillText(`${i + 1}. ${level?.name ?? '???'}`, CONFIG.width / 2, y);
    }

    ctx.textAlign = 'left';
    ctx.restore();
}

// --- Checkpoint System ---

let checkpointFlashTimer = 0;

function updateCheckpoints() {
    const { currentLevel: level, player } = state;
    for (const [id, cp] of (level.checkpoints ?? []).entries()) {
        if (cp.activated || !rectsOverlap(player, cp)) continue;
        cp.activated = true;
        state.checkpoint = { x: player.x, y: player.y, id };
        state.checkpointGems = player.gems;
        state.checkpointKeys = player.keys ?? 0;
        saveGame(state);
        showCenterMessage('CHECKPOINT', 0.9);
        playSound('itemPickup');
        checkpointFlashTimer = 0.4;
        spawnParticles(cp.x + cp.width / 2, cp.y + cp.height / 2, 20, '#22c55e');
    }
}

function drawCheckpoints() {
    const { currentLevel: level, camera, player } = state;
    if (!level.checkpoints) return;

    const time = Date.now() * 0.001;

    for (const cp of level.checkpoints) {
        const x = cp.x - camera.x;
        const y = cp.y - camera.y;

        // Skip if off-screen
        if (x + cp.width < -20 || x > CONFIG.width + 20) continue;

        const isActive = state.checkpoint?.id === level.checkpoints.indexOf(cp);

        ctx.save();

        if (isActive) {
            // --- Active Checkpoint: Cyberpunk beacon with pulsing glow ---
            const pulse = Math.sin(time * 4) * 0.3 + 0.7;

            // Vertical beacon beam
            ctx.shadowColor = '#22c55e';
            ctx.shadowBlur = 20 * pulse;
            ctx.strokeStyle = `rgba(34, 197, 94, ${0.4 * pulse})`;
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.moveTo(x + cp.width / 2, y);
            ctx.lineTo(x + cp.width / 2, y + cp.height);
            ctx.stroke();

            // Horizontal scan line moving up/down
            const scanY = y + (cp.height * 0.5) + Math.sin(time * 3) * cp.height * 0.3;
            ctx.fillStyle = `rgba(34, 197, 94, ${0.6 * pulse})`;
            ctx.fillRect(x + 4, scanY, cp.width - 8, 2);

            // Diamond marker at center
            const cx = x + cp.width / 2;
            const cy = y + cp.height / 2;
            ctx.fillStyle = `rgba(34, 197, 94, ${0.7 * pulse})`;
            ctx.beginPath();
            ctx.moveTo(cx, cy - 8);
            ctx.lineTo(cx + 8, cy);
            ctx.lineTo(cx, cy + 8);
            ctx.lineTo(cx - 8, cy);
            ctx.closePath();
            ctx.fill();

            // Inner diamond
            ctx.fillStyle = `rgba(255, 255, 255, ${0.5 * pulse})`;
            ctx.beginPath();
            ctx.moveTo(cx, cy - 3);
            ctx.lineTo(cx + 3, cy);
            ctx.lineTo(cx, cy + 3);
            ctx.lineTo(cx - 3, cy);
            ctx.closePath();
            ctx.fill();

            // "CP" label above
            ctx.shadowBlur = 8;
            ctx.fillStyle = '#22c55e';
            ctx.font = '900 11px monospace';
            ctx.textAlign = 'center';
            ctx.fillText('CP', cx, y - 8);

            // Outer glow frame
            ctx.strokeStyle = `rgba(34, 197, 94, ${0.25 * pulse})`;
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(x, y, cp.width, cp.height);
            ctx.setLineDash([]);

        } else if (!cp.activated) {
            // --- Inactive Checkpoint: subtle outline with faint pulse ---
            const slowPulse = Math.sin(time * 2) * 0.15 + 0.2;

            // Faint dashed outline
            ctx.strokeStyle = `rgba(34, 197, 94, ${slowPulse + 0.15})`;
            ctx.lineWidth = 1;
            ctx.setLineDash([6, 6]);
            ctx.strokeRect(x, y, cp.width, cp.height);
            ctx.setLineDash([]);

            // Small dot at center
            ctx.fillStyle = `rgba(34, 197, 94, ${slowPulse})`;
            ctx.beginPath();
            ctx.arc(x + cp.width / 2, y + cp.height / 2, 3, 0, Math.PI * 2);
            ctx.fill();
        }

        ctx.restore();
    }

    // --- Checkpoint activation flash effect ---
    if (checkpointFlashTimer > 0) {
        checkpointFlashTimer -= state._renderDt || 0.016;
        const alpha = Math.max(0, checkpointFlashTimer) * 0.5;
        ctx.save();
        ctx.fillStyle = `rgba(34, 197, 94, ${alpha})`;
        ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
        ctx.restore();
    }
}

// rectsOverlap is imported from collision.js — use that instead

requestAnimationFrame(loop);
