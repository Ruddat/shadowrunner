import { getWorldWidth } from './levelBounds.js';
import { CONFIG } from './config.js';
import { keys, justPressed } from './input.js';
import { resolvePlatformCollision, detectWallContact } from './collision.js';
import { Projectile } from './projectile.js';
import { getWeaponStats, isValidWeaponId, WEAPON_IDS } from './weapons.js';
import { playSound } from './audioManager.js';
import { spawnParticles } from './particles.js';
import { rectsOverlap } from './collision.js';
import { showCenterMessage } from './screens.js';
import { state } from './gameState.js';
import { getPlayerSprite, AnimationState } from './spriteManager.js';
import { getSpeedMultiplier, getDamageReduction, tryDoubleJump } from './shopSystem.js';
import { getShadowDrainMultiplier, getShadowRechargeMultiplier, getExtraDashDamage, getExtraShadowDamageReduction, getWeaponDamageMultiplier, getFireRateMultiplier, getExtraComboTime, getCritChance } from './skillTree.js';

export class Player {
    constructor(x, y) {
        this.x = x;
        this.y = y;
        this.prevY = y;

        this.width = 42;
        this.height = 70;

        this.velocityX = 0;
        this.velocityY = 0;

        this.onGround = false;
        this.wasOnGround = false;
        this.facing = 1;

        // Coyote Time:短暂 grace period after leaving a platform
        this.coyoteTimer = 0;
        this.coyoteTime = 0.14; // 140ms window to still jump after leaving edge

        // Jump Buffer: press jump slightly before landing → auto-jump on contact
        this.jumpBufferTimer = 0;
        this.jumpBufferTime = 0.12; // 120ms buffer window

        // Hang Time: less gravity near apex of jump for "floaty" feel
        this.hangTimeThreshold = 60; // velocity threshold for hang zone
        this.hangGravityMultiplier = 0.35; // gravity reduced to 35% near apex

        // Squash & Stretch
        this.scaleX = 1;
        this.scaleY = 1;
        this.targetScaleX = 1;
        this.targetScaleY = 1;
        this.squashRecovery = 10; // how fast scale returns to normal

        // Wall-Jump / Wall-Slide state
        this.wallSliding = false;
        this.wallSide = null;       // 'left' or 'right'
        this.wallJumpCooldown = 0;  // brief lock after wall-jump to prevent re-grab

        // Combo system
        this.comboCount = 0;
        this.comboMultiplier = 1;
        this.comboTimer = 0;        // time since last kill (resets combo if expired)
        this.comboDecayTime = 2.5 + getExtraComboTime();  // seconds before combo resets (+ skill)

        this.lives = 3;
        this.invincibleTimer = 0;

        this.shootCooldown = 0;

        this.energy = 100;
        this.shadowShift = false;
        this.shadowEnergy = 100;
        this.shadowDashTimer = 0;
        this.shadowDashCooldown = 0;

        // Dash-Attack: track enemies hit during current dash
        this.dashHitEnemies = new Set();

        // Dash Trail: afterimage positions for visual effect
        this.dashTrail = [];

        this.weaponId = WEAPON_IDS.BLASTER;
        this.weaponLevel = 1;

        this.gems = 0;
        this.keys = 0;
        this.isGameOver = false;
        this.levelComplete = false;

        this.score = 0;
        this.deathsThisLevel = 0;
        this.totalDeaths = 0;

        // Sprite animation
        this.anim = new AnimationState();
        this.useSprites = true; // Set to false to fall back to canvas drawing

        // Shop buff timers
        this._magnetTimer = 0;
        this._shieldTimer = 0;
        this._speedBoostTimer = 0;
        this._doubleJumpCharges = 0;
        this._doubleJumpAvailable = true;
    }

    update(dt, level) {
        this.prevY = this.y;

        // Save previous ground state for coyote time
        this.wasOnGround = this.onGround;

        this.updateShadowShift(dt);
        this.updateShadowDash(dt);
        this.syncShadowPlatforms(level);

        // --- Horizontal movement ---
        this.velocityX = 0;

        const moveSpeed = CONFIG.moveSpeed * getSpeedMultiplier(this);

        if (keys.left) {
            this.velocityX = -moveSpeed;
            this.facing = -1;
        }

        if (keys.right) {
            this.velocityX = moveSpeed;
            this.facing = 1;
        }

        if (this.shadowShift) {
            this.velocityX *= CONFIG.shadowSpeedMultiplier;
        }

        if (this.shadowDashTimer > 0) {
            this.velocityX += this.facing * CONFIG.shadowDashSpeed;
        }

        // Wall-Jump cooldown: briefly override movement direction after wall-jump
        if (this.wallJumpCooldown > 0) {
            this.wallJumpCooldown -= dt;
        }

        // --- Coyote Time & Jump Buffering ---
        // Update coyote timer: starts when player leaves ground without jumping
        if (this.onGround) {
            // Player just left ground (walked off edge, didn't jump)
            this.coyoteTimer = this.coyoteTime;
        }
        if (this.coyoteTimer > 0) {
            this.coyoteTimer -= dt;
        }

        // Update jump buffer: starts when jump is pressed while airborne
        if (justPressed('jump') && !this.onGround) {
            this.jumpBufferTimer = this.jumpBufferTime;
        }
        if (this.jumpBufferTimer > 0) {
            this.jumpBufferTimer -= dt;
        }

        // --- Jump (with Coyote Time support) ---
        const canJump = this.onGround || this.coyoteTimer > 0;
        if (justPressed('jump') && canJump) {
            this.velocityY = this.shadowShift ? -CONFIG.jumpForce * 1.06 : -CONFIG.jumpForce;
            this.onGround = false;
            this.coyoteTimer = 0; // consume coyote time
            this.jumpBufferTimer = 0; // consume jump buffer

            // Squash: stretch vertically on jump
            this.targetScaleX = 0.75;
            this.targetScaleY = 1.3;
        } else if (justPressed('jump') && !this.onGround && this._doubleJumpAvailable) {
            // Double Jump from Shop
            if (tryDoubleJump(this)) {
                this.velocityY = this.shadowShift ? -CONFIG.jumpForce * 0.9 : -CONFIG.jumpForce * 0.85;
                this._doubleJumpAvailable = false;
                spawnParticles(this.x + this.width / 2, this.y + this.height, 12, '#a855f7');
                showCenterMessage('DOUBLE JUMP', 0.5);

                // Squash on double jump too
                this.targetScaleX = 0.8;
                this.targetScaleY = 1.25;
            }
        }

        // Reset double jump availability when on ground
        if (this.onGround) {
            this._doubleJumpAvailable = true;
        }

        // --- Wall-Jump / Wall-Slide ---
        this.updateWallSlide(dt, level);

        if (this.invincibleTimer > 0) {
            this.invincibleTimer -= dt;
        }

        if (this.shootCooldown > 0) {
            this.shootCooldown -= dt;
        }

        // --- Gravity (with Hang Time near apex) ---
        if (this.wallSliding && this.velocityY > 0) {
            // Wall-slide: much slower fall
            this.velocityY += CONFIG.wallSlideGravity * dt;
            this.velocityY = Math.min(this.velocityY, CONFIG.wallSlideThreshold);
        } else {
            // Hang Time: reduce gravity near jump apex for floatier feel
            const absVelY = Math.abs(this.velocityY);
            if (absVelY < this.hangTimeThreshold && !this.onGround) {
                this.velocityY += CONFIG.gravity * this.hangGravityMultiplier * dt;
            } else {
                this.velocityY += CONFIG.gravity * dt;
            }
        }

        // --- Combo timer decay ---
        if (this.comboTimer > 0) {
            this.comboTimer -= dt;
            if (this.comboTimer <= 0) {
                this.resetCombo();
            }
        }

        // --- Update sprite animation ---
        this.updateAnimation(dt);

        this.x += this.velocityX * dt;
        this.y += this.velocityY * dt;

        // Bonus block head-bump (hit from below)
        if (this.velocityY < 0 && level.bonusBlocks) {
            for (const block of level.bonusBlocks) {
                // Already depleted? Skip entirely (no bounce either)
                if (block.used) continue;

                // Hit cooldown: prevent rapid re-hits (like Mario)
                if (block._hitCooldown && block._hitCooldown > 0) continue;

                const hitFromBelow =
                    this.x < block.x + block.width &&
                    this.x + this.width > block.x &&
                    this.y <= block.y + block.height &&
                    this.prevY >= block.y + block.height;

                if (hitFromBelow) {
                    this.y = block.y + block.height;
                    this.velocityY = 120;

                    // Multi-hit blocks: initialize hitsLeft on first hit
                    if (block.hitsLeft === undefined) {
                        block.hitsLeft = block.hits ?? 1;
                    }

                    if (block.hitsLeft > 0) {
                        block.hitsLeft--;
                        block.bumpTimer = 0.18;
                        // Hit cooldown: 0.35s prevents multiple hits per jump
                        block._hitCooldown = 0.35;

                        block.spawnRequest = {
                            x: block.x + 7,
                            y: block.y - 4,
                            reward: block.reward,
                            weaponId: block.weaponId ?? null,
                            randomPool: block.randomPool ?? null,
                        };

                        // Screen shake for bonus block hit
                        if (state.camera) {
                            state.camera.shake(3, 0.08);
                        }

                        if (block.hitsLeft <= 0) {
                            block.used = true;
                        }
                    }
                }
            }
        }

        if (this.x < 0) this.x = 0;
        if (this.x > getWorldWidth(level) - this.width) {
            this.x = getWorldWidth(level) - this.width;
        }

        // Resolve platform collision (regular platforms)
        resolvePlatformCollision(this, level.platforms);

        // Resolve bonus block collision as walkable platforms (stand on top)
        if (level.bonusBlocks) {
            for (const block of level.bonusBlocks) {
                if (!rectsOverlap(this, block)) continue;

                const previousBottom = this.prevY + this.height;
                const currentBottom = this.y + this.height;

                // Can land on top of bonus blocks (same logic as regular platforms)
                if (
                    this.velocityY >= 0 &&
                    previousBottom <= block.y + 2 &&
                    currentBottom >= block.y
                ) {
                    this.y = block.y - this.height;
                    this.velocityY = 0;
                    this.onGround = true;
                }
            }
        }

        // --- Landing Detection: Jump Buffer & Squash ---
        if (this.onGround && !this.wasOnGround) {
            // Just landed! Apply squash effect (horizontal squeeze)
            this.targetScaleX = 1.3;
            this.targetScaleY = 0.7;
            playSound('itemPickup'); // subtle landing feedback (reuse existing sound)
        }

        // Jump Buffer: if jump was pressed while falling, auto-jump on landing
        if (this.onGround && this.jumpBufferTimer > 0) {
            this.velocityY = this.shadowShift ? -CONFIG.jumpForce * 1.06 : -CONFIG.jumpForce;
            this.onGround = false;
            this.jumpBufferTimer = 0;
            this.coyoteTimer = 0;

            // Jump stretch
            this.targetScaleX = 0.75;
            this.targetScaleY = 1.3;
        }

        // --- Squash & Stretch Recovery ---
        const recoverySpeed = this.squashRecovery * dt;
        this.scaleX += (this.targetScaleX - this.scaleX) * recoverySpeed;
        this.scaleY += (this.targetScaleY - this.scaleY) * recoverySpeed;

        // Ease targets back to normal
        this.targetScaleX += (1 - this.targetScaleX) * 3 * dt;
        this.targetScaleY += (1 - this.targetScaleY) * 3 * dt;

        if (this.y > CONFIG.height + 300) {
            this.energy = 0;
            this.hit(level, 999);
        }

        // --- Dash-Attack: check enemy collisions during dash ---
        if (this.shadowDashTimer > 0) {
            this.checkDashAttack(level);
        } else {
            this.dashHitEnemies.clear();
        }
    }

    // --- Wall-Jump / Wall-Slide ---

    updateWallSlide(dt, level) {
        // Can't wall-slide if on ground
        if (this.onGround) {
            this.wallSliding = false;
            this.wallSide = null;
            return;
        }

        // Can't wall-slide during dash
        if (this.shadowDashTimer > 0) {
            this.wallSliding = false;
            this.wallSide = null;
            return;
        }

        // Can't wall-slide right after a wall-jump (brief grace period)
        if (this.wallJumpCooldown > 0) {
            this.wallSliding = false;
            this.wallSide = null;
            return;
        }

        // Detect wall contact
        const wall = detectWallContact(this, level.platforms);

        // Must be moving toward the wall and falling
        const pressingTowardWall =
            (wall.left && keys.left) ||
            (wall.right && keys.right);

        const isFalling = this.velocityY > 0;

        if (pressingTowardWall && isFalling && wall.wallSide) {
            this.wallSliding = true;
            this.wallSide = wall.wallSide;
        } else {
            this.wallSliding = false;
            this.wallSide = null;
        }

        // Wall-Jump: press jump while wall-sliding
        if (this.wallSliding && justPressed('jump')) {
            // Push away from wall
            const jumpDir = this.wallSide === 'left' ? 1 : -1;
            this.velocityX = jumpDir * CONFIG.wallJumpForceX;
            this.velocityY = -CONFIG.wallJumpForceY;
            this.facing = jumpDir;
            this.wallSliding = false;
            this.wallSide = null;
            this.wallJumpCooldown = 0.18; // brief lock to prevent re-grab

            // Keep the horizontal velocity override for a moment
            // by storing the wall-jump direction
            this._wallJumpDir = jumpDir;
            this._wallJumpTimer = 0.15;

            // Squash: diagonal stretch for wall-jump kick
            this.targetScaleX = 0.8;
            this.targetScaleY = 1.2;

            playSound('shootBounce'); // reuse bounce sound for wall-jump
        }

        // Apply wall-jump momentum override
        if (this._wallJumpTimer > 0) {
            this._wallJumpTimer -= dt;
            // Override horizontal velocity during wall-jump momentum
            this.velocityX = this._wallJumpDir * CONFIG.wallJumpForceX;
        }
    }

    // --- Combo System ---

    registerKill() {
        this.comboCount++;
        this.comboTimer = 2.5 + getExtraComboTime();  // base + skill combo time

        // Multiplier tiers: 1→x2 at 3 kills, x3 at 6, x5 at 10
        if (this.comboCount >= 10) {
            this.comboMultiplier = 5;
        } else if (this.comboCount >= 6) {
            this.comboMultiplier = 3;
        } else if (this.comboCount >= 3) {
            this.comboMultiplier = 2;
        } else {
            this.comboMultiplier = 1;
        }

        // Bonus points based on multiplier
        const bonusPoints = 100 * this.comboMultiplier;
        this.score += bonusPoints;
    }

    resetCombo() {
        this.comboCount = 0;
        this.comboMultiplier = 1;
        this.comboTimer = 0;
    }

    // --- Dash-Attack ---

    checkDashAttack(level) {
        // Skill: Dash Power adds extra damage
        const dashDamage = CONFIG.shadowDashAttackDamage + getExtraDashDamage();

        // Check enemies
        if (level.enemies) {
            for (const enemy of level.enemies) {
                if (enemy.active === false) continue;
                if (this.dashHitEnemies.has(enemy)) continue;

                if (enemy.shadowOnly && !this.shadowShift) continue;

                const playerBox = {
                    x: this.x,
                    y: this.y,
                    width: this.width,
                    height: this.height,
                };

                if (rectsOverlap(playerBox, enemy)) {
                    this.dashHitEnemies.add(enemy);
                    enemy.health = (enemy.health ?? 1) - dashDamage;

                    spawnParticles(
                        enemy.x + enemy.width / 2,
                        enemy.y + enemy.height / 2,
                        18,
                        '#b388ff'
                    );

                    if (enemy.health <= 0) {
                        enemy.active = false;
                        this.registerKill();

                        spawnParticles(
                            enemy.x + enemy.width / 2,
                            enemy.y + enemy.height / 2,
                            34,
                            '#ff2bd6'
                        );

                        const comboText = this.comboMultiplier > 1
                            ? `x${this.comboMultiplier} COMBO!`
                            : 'DASH KILL';
                        showCenterMessage(comboText, 0.7);
                    }
                }
            }
        }

        // Check boss
        const boss = level.boss;
        if (boss && boss.active !== false && !this.dashHitEnemies.has(boss)) {
            const playerBox = {
                x: this.x,
                y: this.y,
                width: this.width,
                height: this.height,
            };

            if (rectsOverlap(playerBox, boss)) {
                this.dashHitEnemies.add(boss);
                boss.health -= dashDamage;

                spawnParticles(
                    boss.x + boss.width / 2,
                    boss.y + boss.height / 2,
                    22,
                    '#b388ff'
                );

                showCenterMessage('DASH HIT!', 0.5);
            }
        }
    }

    updateShadowShift(dt) {
        // Skill: Shadow Duration reduces drain, Shadow Recharge speeds recharge
        const drainRate = 28 * getShadowDrainMultiplier();
        const rechargeRate = 14 * getShadowRechargeMultiplier();

        if (keys.shadow && this.shadowEnergy > 0) {
            this.shadowShift = true;
            this.shadowEnergy = Math.max(0, this.shadowEnergy - drainRate * dt);
            return;
        }

        this.shadowShift = false;
        this.shadowEnergy = Math.min(100, this.shadowEnergy + rechargeRate * dt);
    }

    updateShadowDash(dt) {
        if (this.shadowDashCooldown > 0) {
            this.shadowDashCooldown -= dt;
        }

        if (this.shadowDashTimer > 0) {
            this.shadowDashTimer -= dt;

            // Record trail position every frame during dash
            this.dashTrail.push({
                x: this.x,
                y: this.y,
                alpha: 0.7,
                width: this.width,
                height: this.height,
                facing: this.facing,
                shadowShift: this.shadowShift,
            });

            // Keep trail max 8 ghosts
            if (this.dashTrail.length > 8) {
                this.dashTrail.shift();
            }

            // Reset dash hit list when dash ends
            if (this.shadowDashTimer <= 0) {
                this.dashHitEnemies.clear();
            }
        } else {
            // Fade out trail ghosts when not dashing
            for (let i = this.dashTrail.length - 1; i >= 0; i--) {
                this.dashTrail[i].alpha -= dt * 4;
                if (this.dashTrail[i].alpha <= 0) {
                    this.dashTrail.splice(i, 1);
                }
            }
        }

        if (
            keys.dash &&
            this.shadowDashCooldown <= 0 &&
            this.shadowEnergy >= CONFIG.shadowDashCost
        ) {
            this.shadowDashTimer = 0.14;
            this.shadowDashCooldown = CONFIG.shadowDashCooldownTime;
            this.shadowEnergy -= CONFIG.shadowDashCost;
            this.shadowShift = true;
            this.dashHitEnemies.clear(); // fresh hit list for this dash
            this.dashTrail = []; // fresh trail

            // Dash start effects
            spawnParticles(
                this.x + this.width / 2,
                this.y + this.height / 2,
                14,
                '#7c3cff'
            );

            // Camera shake on dash
            if (state.camera) {
                state.camera.shake(4, 0.08);
            }
        }
    }

    syncShadowPlatforms(level) {
        if (!level.basePlatforms) {
            level.basePlatforms = [...level.platforms];
        }

        if (this.shadowShift && level.shadowPlatforms?.length) {
            level.platforms = [
                ...level.basePlatforms,
                ...level.shadowPlatforms,
            ];
            return;
        }

        level.platforms = level.basePlatforms;
    }

    hit(level, damage = 25) {
        if (this.isGameOver || this.levelComplete) return;
        if (this.invincibleTimer > 0) return;

        // Apply shop shield damage reduction + skill: Phase Walk extra reduction
        const shieldReduction = getDamageReduction(this);
        const shadowReduction = this.shadowShift ? (0.75 - getExtraShadowDamageReduction()) : 1;
        let finalDamage = this.shadowShift ? damage * Math.max(0.25, shadowReduction) : damage;
        finalDamage = finalDamage * (1 - shieldReduction);

        this.energy = Math.max(0, this.energy - finalDamage);
        this.invincibleTimer = 1.0;

        // Hit-Lag: brief freeze for impact feel
        this._hitLagTimer = 0.06;

        // Damage squash (get squished when hit)
        this.targetScaleX = 1.4;
        this.targetScaleY = 0.7;

        // Camera shake on hit
        if (state.camera) {
            state.camera.shake(8, 0.15);
        }

        // Hit particles
        spawnParticles(
            this.x + this.width / 2,
            this.y + this.height / 2,
            10,
            '#ef4444'
        );

        if (this.energy > 0) {
            return;
        }

        this.lives--;
        this.deathsThisLevel++;
        this.totalDeaths = (this.totalDeaths ?? 0) + 1;
        this.energy = 100;
        this.invincibleTimer = 1.4;

        if (this.lives <= 0) {
            this.lives = 0;
            this.energy = 0;
            this.isGameOver = true;
            return;
        }

        this.respawn(level);
    }

    shoot(projectiles) {
        if (this.shootCooldown > 0) return;

        const weapon = getWeaponStats(this.weaponId, this.weaponLevel);

        const startX = this.facing === 1
            ? this.x + this.width
            : this.x - weapon.width;

        const startY = this.y + 32;

        const bulletCount = weapon.bullets ?? 1;
        const centerIndex = (bulletCount - 1) / 2;

        for (let i = 0; i < bulletCount; i++) {
            const angleOffset = (i - centerIndex) * (weapon.spread ?? 0);

            projectiles.push(
                new Projectile(
                    startX,
                    startY,
                    this.facing,
                    this.weaponId,
                    this.weaponLevel,
                    angleOffset
                )
            );
        }
        this.playWeaponSound();
        // Skill: Fire Rate reduces cooldown
        const fireRateMult = getFireRateMultiplier();
        this.shootCooldown = (this.shadowShift ? weapon.fireRate * CONFIG.shadowShootRateMultiplier : weapon.fireRate) * fireRateMult;
    }

    playWeaponSound() {
        if (this.weaponId === WEAPON_IDS.SPREAD) {
            playSound('shootSpread');
            return;
        }

        if (this.weaponId === WEAPON_IDS.LASER) {
            playSound('shootLaser');
            return;
        }

        if (this.weaponId === WEAPON_IDS.WAVE) {
            playSound('shootWave');
            return;
        }

        if (this.weaponId === WEAPON_IDS.BOUNCE) {
            playSound('shootBounce');
            return;
        }

        if (this.weaponId === WEAPON_IDS.PLASMA) {
            playSound('shootPlasma');
            return;
        }

        playSound('shootBlaster');
    }

    setWeapon(weaponId) {
        if (!isValidWeaponId(weaponId)) return;

        if (this.weaponId === weaponId) {
            this.upgradeWeapon();
            return;
        }

        if (this.weaponId !== WEAPON_IDS.BLASTER && this.weaponLevel < 3) {
            this.upgradeWeapon();
            return;
        }

        this.weaponId = weaponId;
        this.weaponLevel = 1;
    }

    upgradeWeapon() {
        this.weaponLevel = Math.min(this.weaponLevel + 1, 3);
    }

    respawn(level) {
        // Use checkpoint position if available, otherwise level spawn
        if (state.checkpoint) {
            this.x = state.checkpoint.x;
            this.y = state.checkpoint.y;
            // Pickups remain collected after death, so keep their counters too.
        } else {
            this.x = level.spawn.x;
            this.y = level.spawn.y;
        }
        this.prevY = this.y;
        this.onGround = false;
        this.wasOnGround = false;
        this.coyoteTimer = 0;
        this.jumpBufferTimer = 0;
        this._wallJumpTimer = 0;
        this.velocityX = 0;
        this.velocityY = 0;
        this.shadowShift = false;
        this.shadowEnergy = 100;
        this.shadowDashTimer = 0;
        this.shadowDashCooldown = 0;
        this.wallSliding = false;
        this.wallSide = null;
        this.wallJumpCooldown = 0;
        this.dashTrail = [];
        this.resetCombo();
    }

    /**
     * Determine current animation state from player physics/state.
     */
    updateAnimation(dt) {
        const sprite = getPlayerSprite();

        // Determine which animation to play
        let animName = 'idle';

        if (this.wallSliding) {
            animName = 'wallslide';
        } else if (this.shadowDashTimer > 0) {
            animName = 'dash';
        } else if (!this.onGround) {
            animName = 'jump';
        } else if (Math.abs(this.velocityX) > 10) {
            animName = 'run';
        } else if (this.shootCooldown > 0.1) {
            animName = 'shoot';
        } else {
            animName = 'idle';
        }

        this.anim.play(animName);
        this.anim.update(dt, sprite);
    }

    draw(ctx, camera) {
        const screenX = this.x - camera.x;
        const screenY = this.y - camera.y;
        const sprite = getPlayerSprite();
        const time = Date.now();

        ctx.save();

        // Apply Squash & Stretch transformation
        const centerX = screenX + this.width / 2;
        const centerY = screenY + this.height; // anchor at feet
        ctx.translate(centerX, centerY);
        ctx.scale(this.scaleX, this.scaleY);
        ctx.translate(-centerX, -centerY);

        // ── Ground shadow ──
        const shadowPulse = Math.sin(time * 0.004) * 0.08 + 0.18;
        ctx.save();
        ctx.fillStyle = `rgba(0, 0, 0, ${shadowPulse})`;
        ctx.beginPath();
        ctx.ellipse(
            screenX + this.width / 2,
            screenY + this.height + 3,
            this.width * 0.55,
            5,
            0, 0, Math.PI * 2
        );
        ctx.fill();
        ctx.restore();

        // Shadow Shift / Dash aura — enhanced with pulse
        if (this.shadowShift || this.shadowDashTimer > 0) {
            const pulse = Math.sin(time * 0.008) * 0.06;
            const isDash = this.shadowDashTimer > 0;
            ctx.shadowColor = '#7c3cff';
            ctx.shadowBlur = isDash ? 52 : 34;

            // Outer glow ring
            ctx.fillStyle = isDash
                ? `rgba(124, 60, 255, ${0.18 + pulse})`
                : `rgba(124, 60, 255, ${0.12 + pulse})`;
            ctx.beginPath();
            ctx.ellipse(
                screenX + this.width / 2,
                screenY + this.height / 2,
                this.width * 1.2,
                this.height * 0.85,
                0, 0, Math.PI * 2
            );
            ctx.fill();

            // Inner bright core
            ctx.fillStyle = isDash
                ? 'rgba(160, 100, 255, 0.18)'
                : 'rgba(160, 100, 255, 0.10)';
            ctx.beginPath();
            ctx.ellipse(
                screenX + this.width / 2,
                screenY + this.height / 2,
                this.width * 0.75,
                this.height * 0.6,
                0, 0, Math.PI * 2
            );
            ctx.fill();
        }

        // Dash Trail — enhanced afterimages with color shift
        if (this.dashTrail.length > 0) {
            for (let i = 0; i < this.dashTrail.length; i++) {
                const trail = this.dashTrail[i];
                const alpha = (i + 1) / (this.dashTrail.length + 1) * 0.35;
                const trailX = trail.x - camera.x;
                const trailY = trail.y - camera.y;

                ctx.globalAlpha = alpha;
                ctx.fillStyle = this.shadowShift ? '#b388ff' : '#ff2bd6';
                ctx.shadowColor = this.shadowShift ? '#7c3cff' : '#ff2bd6';
                ctx.shadowBlur = 12;

                // Draw ghost silhouette
                ctx.fillRect(trailX + 4, trailY + 4, this.width - 8, this.height - 8);

                ctx.globalAlpha = 1;
                ctx.shadowBlur = 0;
            }
        }

        // Wall-slide visual: sparks on the touching side
        if (this.wallSliding) {
            ctx.shadowColor = '#facc15';
            ctx.shadowBlur = 20;
            ctx.fillStyle = '#facc15';

            const sparkX = this.wallSide === 'left'
                ? screenX - 2
                : screenX + this.width - 2;

            const sparkPhase = (time % 200) / 200;
            for (let i = 0; i < 5; i++) {
                const offsetY = (i * 14 + sparkPhase * 12) % 70;
                const sparkSize = 3 + Math.sin(time / 50 + i * 1.3) * 2;
                ctx.globalAlpha = 0.6 + Math.sin(time / 80 + i) * 0.4;
                ctx.fillRect(
                    sparkX - sparkSize / 2,
                    screenY + 8 + offsetY,
                    sparkSize,
                    sparkSize
                );
            }
            ctx.globalAlpha = 1;

            // Friction glow on wall contact side
            const glowX = this.wallSide === 'left' ? screenX - 6 : screenX + this.width - 6;
            const wallGlow = ctx.createRadialGradient(
                glowX + 3, screenY + this.height / 2, 0,
                glowX + 3, screenY + this.height / 2, 20
            );
            wallGlow.addColorStop(0, 'rgba(250, 204, 21, 0.25)');
            wallGlow.addColorStop(1, 'rgba(250, 204, 21, 0)');
            ctx.fillStyle = wallGlow;
            ctx.fillRect(glowX - 17, screenY - 5, 40, this.height + 10);
        }

        // Invincibility flash
        if (this.invincibleTimer > 0 && Math.floor(this.invincibleTimer * 10) % 2 === 0) {
            ctx.globalAlpha = 0.5;
        }

        // Draw sprite or fallback to canvas shapes
        if (this.useSprites && sprite && sprite.loaded) {
            // Sprite rendering — scale sprite to player hitbox
            const drawW = this.width;
            const drawH = this.height;

            const spriteFrameW = sprite.frameWidth;
            const spriteFrameH = sprite.frameHeight;

            // Scale factor to fit height
            const scale = drawH / spriteFrameH;
            const scaledW = spriteFrameW * scale;
            const offsetX = (drawW - scaledW) / 2;

            // Subtle outline glow behind sprite
            ctx.shadowColor = this.shadowShift ? '#7c3cff' : '#ff2bd6';
            ctx.shadowBlur = this.shadowShift ? 10 : 6;

            sprite.drawFrame(
                ctx,
                screenX + offsetX,
                screenY,
                this.anim.current,
                this.anim.frameIndex,
                this.facing,
                { width: scaledW, height: drawH }
            );

            ctx.shadowBlur = 0;

            // Shadow mode tint overlay with gradient
            if (this.shadowShift) {
                ctx.globalCompositeOperation = 'source-atop';
                const tintGrad = ctx.createLinearGradient(
                    screenX + offsetX, screenY,
                    screenX + offsetX, screenY + drawH
                );
                tintGrad.addColorStop(0, 'rgba(100, 60, 255, 0.35)');
                tintGrad.addColorStop(0.5, 'rgba(124, 60, 255, 0.20)');
                tintGrad.addColorStop(1, 'rgba(160, 100, 255, 0.30)');
                ctx.fillStyle = tintGrad;
                ctx.fillRect(screenX + offsetX, screenY, scaledW, drawH);
                ctx.globalCompositeOperation = 'source-over';
            }
        } else {
            // Fallback: Canvas shape drawing (original)
            ctx.shadowColor = this.shadowShift ? '#64f4ff' : '#ff2bd6';
            ctx.shadowBlur = this.shadowShift ? 26 : 18;

            ctx.fillStyle = this.shadowShift ? '#101033' : '#111827';
            ctx.fillRect(screenX, screenY, this.width, this.height);

            ctx.fillStyle = this.shadowShift ? '#64f4ff' : '#ff2bd6';
            ctx.fillRect(screenX + 8, screenY + 12, 26, 10);

            ctx.fillStyle = this.shadowShift ? '#b388ff' : '#21e6ff';
            ctx.fillRect(
                screenX + (this.facing === 1 ? 30 : 4),
                screenY + 28,
                10,
                8
            );
        }

        ctx.restore();
    }
}

