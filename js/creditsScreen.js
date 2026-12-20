import { CONFIG } from './config.js';
import { state } from './gameState.js';

let phase = 'stats'; // 'stats' -> 'scroll' -> 'finale'
let scrollY = CONFIG.height + 120;
let creditsTime = 0;
let statsTime = 0;
let finaleStarted = false;
const finaleParticles = [];
let summary = null;

function buildCampaignSummary() {
    const { player } = state;

    // Running totals tallied level-by-level in completeLevel() (screens.js),
    // since getLevel() always hands out a fresh, pristine clone and can't be
    // re-queried for what the player actually did after the fact.
    const gemsCollected = state.campaignGemsCollected ?? 0;
    const gemsTotal = state.campaignGemsTotal ?? 0;
    const enemiesDefeated = state.campaignEnemiesDefeated ?? 0;
    const enemiesTotal = state.campaignEnemiesTotal ?? 0;

    const totalTime = (state.speedrunLevelTimes ?? []).reduce((sum, t) => sum + t.time, 0);
    const deaths = player.totalDeaths ?? 0;

    const gemPct = gemsTotal > 0 ? gemsCollected / gemsTotal : 1;
    const enemyPct = enemiesTotal > 0 ? enemiesDefeated / enemiesTotal : 1;
    const completionPct = (gemPct + enemyPct) / 2;

    let rank = 'C';
    if (completionPct >= 0.95 && deaths === 0) rank = 'S';
    else if (completionPct >= 0.85 && deaths <= 3) rank = 'A';
    else if (completionPct >= 0.6) rank = 'B';

    return {
        score: player.score ?? 0,
        gemsCollected,
        gemsTotal,
        enemiesDefeated,
        enemiesTotal,
        deaths,
        totalTime,
        completionPct,
        rank,
        perfect: rank === 'S',
    };
}

function formatTime(totalSeconds) {
    const m = Math.floor(totalSeconds / 60);
    const s = Math.floor(totalSeconds % 60);
    return `${m}:${String(s).padStart(2, '0')}`;
}

const credits = [
    {
        type: 'title',
        text: 'SHADOWRUNNER',
    },

    {
        type: 'space',
    },

    {
        type: 'section',
        text: 'CODING',
    },
    {
        type: 'normal',
        text: 'INGO RUDDAT',
    },

    {
        type: 'space',
    },

    {
        type: 'section',
        text: 'FAST CODING SESSION',
    },
    {
        type: 'normal',
        text: 'INGO RUDDAT & AI ASSISTANT',
    },

    {
        type: 'space',
    },

    {
        type: 'section',
        text: 'GAME IDEA',
    },
    {
        type: 'normal',
        text: 'INGO RUDDAT',
    },

    {
        type: 'space',
    },

    {
        type: 'section',
        text: 'GFX IDEA',
    },
    {
        type: 'normal',
        text: 'INGO RUDDAT',
    },

    {
        type: 'space',
    },

    {
        type: 'section',
        text: 'SOUNDTRACK',
    },
    {
        type: 'normal',
        text: 'CREATED WITH SUNO',
    },

    {
        type: 'space',
    },

    {
        type: 'section',
        text: 'INSPIRED BY',
    },
    {
        type: 'normal',
        text: 'AMIGA DEMOSCENE',
    },
    {
        type: 'normal',
        text: 'RETRO PLATFORMERS',
    },
    {
        type: 'normal',
        text: 'CYBERPUNK CLASSICS',
    },

    {
        type: 'space',
    },

    {
        type: 'big',
        text: 'THANK YOU',
    },

    {
        type: 'normal',
        text: 'FOR PLAYING',
    },

    {
        type: 'space',
    },

    {
        type: 'normal',
        text: 'SEE YOU IN THE NEON CITY...',
    },
];

const perfectRunCredits = [
    {
        type: 'space',
    },
    {
        type: 'section',
        text: '★ PERFECT RUN DETECTED ★',
    },
    {
        type: 'normal',
        text: 'EVERY GEM. EVERY ENEMY. ZERO DEATHS.',
    },
    {
        type: 'normal',
        text: 'THE CITY REMEMBERS YOUR NAME.',
    },
];

export function initCreditsScreen() {
    phase = 'stats';
    scrollY = CONFIG.height + 120;
    creditsTime = 0;
    statsTime = 0;
    finaleStarted = false;
    finaleParticles.length = 0;
    summary = buildCampaignSummary();
}

/** Advances stats -> scroll -> finale (called on Enter/Space while in credits). */
export function advanceCreditsPhase() {
    if (phase === 'stats') {
        phase = 'scroll';
    }
}

export function updateCreditsScreen(dt) {
    if (phase === 'stats') {
        statsTime += dt;
        return;
    }

    creditsTime += dt;

    if (!finaleStarted) {
        scrollY -= 52 * dt;

        if (scrollY < (summary?.perfect ? -1620 : -1450)) {
            finaleStarted = true;
            spawnFinaleParticles();
        }

        return;
    }

    updateFinaleParticles(dt);
}

export function drawCreditsScreen(ctx) {
    drawBackground(ctx);
    drawFog(ctx);
    drawStars(ctx);

    if (phase === 'stats') {
        drawStatsScreen(ctx);
    } else if (!finaleStarted) {
        drawCredits(ctx);
    } else {
        drawFinale(ctx);
    }

    drawOverlay(ctx);
}

function drawBackground(ctx) {
    const gradient = ctx.createLinearGradient(0, 0, 0, CONFIG.height);

    gradient.addColorStop(0, '#020617');
    gradient.addColorStop(0.5, '#160025');
    gradient.addColorStop(1, '#020617');

    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
}

function drawFog(ctx) {
    ctx.save();

    ctx.globalCompositeOperation = 'screen';

    for (let i = 0; i < 6; i++) {
        const x = ((creditsTime * 20 + i * 180) % (CONFIG.width + 320)) - 160;
        const y = 180 + Math.sin(creditsTime * 0.5 + i) * 90;

        const color = i % 2 === 0
            ? '255,43,214'
            : '33,230,255';

        const g = ctx.createRadialGradient(x, y, 10, x, y, 260);

        g.addColorStop(0, `rgba(${color},0.16)`);
        g.addColorStop(1, `rgba(${color},0)`);

        ctx.fillStyle = g;
        ctx.fillRect(0, 0, CONFIG.width, CONFIG.height);
    }

    ctx.globalCompositeOperation = 'source-over';
    ctx.restore();
}

function drawStars(ctx) {
    ctx.save();

    for (let i = 0; i < 140; i++) {
        const x = (i * 97 + creditsTime * 8) % CONFIG.width;
        const y = (i * 57) % CONFIG.height;

        ctx.globalAlpha = 0.2 + Math.sin(creditsTime * 2 + i) * 0.2;
        ctx.fillStyle = i % 2 === 0 ? '#21e6ff' : '#ffffff';

        ctx.fillRect(x, y, 2, 2);
    }

    ctx.globalAlpha = 1;
    ctx.restore();
}

// --- Victory / Stats screen ---

const RANK_COLORS = {
    S: '#facc15',
    A: '#21e6ff',
    B: '#4ade80',
    C: '#94a3b8',
};

function drawStatsScreen(ctx) {
    if (!summary) return;

    const cx = CONFIG.width / 2;

    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    // Title
    const wave = Math.sin(statsTime * 2) * 4;
    ctx.shadowColor = '#ff2bd6';
    ctx.shadowBlur = 22;
    ctx.fillStyle = '#ff2bd6';
    ctx.font = '900 32px Arial';
    ctx.fillText('GAME COMPLETE', cx, 48 + wave);

    // Rank badge
    const rankColor = RANK_COLORS[summary.rank] ?? '#ffffff';
    const pulse = 1 + Math.sin(statsTime * 4) * 0.06;

    ctx.save();
    ctx.translate(cx, 128);
    ctx.scale(pulse, pulse);
    ctx.shadowColor = rankColor;
    ctx.shadowBlur = 36;
    ctx.fillStyle = rankColor;
    ctx.font = '900 70px Arial';
    ctx.fillText(summary.rank, 0, 0);
    ctx.restore();

    ctx.shadowBlur = 0;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 13px monospace';
    ctx.fillText('FINAL RANK', cx, 176);

    // Stat grid
    const rows = [
        ['SCORE', String(summary.score).padStart(6, '0')],
        ['GEMS', `${summary.gemsCollected} / ${summary.gemsTotal}`],
        ['ENEMIES DEFEATED', `${summary.enemiesDefeated} / ${summary.enemiesTotal}`],
        ['DEATHS', String(summary.deaths)],
        ['TOTAL TIME', formatTime(summary.totalTime)],
    ];

    let y = 216;
    const left = cx - 190;
    const right = cx + 190;

    for (const [label, value] of rows) {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#21e6ff';
        ctx.font = '900 16px monospace';
        ctx.fillText(label, left, y);

        ctx.textAlign = 'right';
        ctx.fillStyle = '#ffffff';
        ctx.fillText(value, right, y);

        y += 30;
    }

    if (summary.perfect) {
        ctx.textAlign = 'center';
        ctx.shadowColor = '#facc15';
        ctx.shadowBlur = 16;
        ctx.fillStyle = '#facc15';
        ctx.font = '900 17px monospace';
        const glow = 0.7 + Math.sin(statsTime * 6) * 0.3;
        ctx.globalAlpha = glow;
        ctx.fillText('★ PERFECT RUN ★', cx, y + 10);
        ctx.globalAlpha = 1;
    }

    ctx.restore();
}

function drawCredits(ctx) {
    let y = scrollY;

    ctx.save();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const lines = summary?.perfect ? [...credits, ...perfectRunCredits] : credits;

    for (const line of lines) {
        if (line.type === 'space') {
            y += 70;
            continue;
        }

        if (line.type === 'title') {
            ctx.shadowColor = '#ff2bd6';
            ctx.shadowBlur = 35;

            ctx.fillStyle = '#ff2bd6';
            ctx.font = '900 78px Arial';

            const wave = Math.sin(creditsTime * 2) * 10;

            ctx.fillText(line.text, CONFIG.width / 2, y + wave);

            y += 120;
            continue;
        }

        if (line.type === 'big') {
            ctx.shadowColor = '#21e6ff';
            ctx.shadowBlur = 30;

            ctx.fillStyle = '#21e6ff';
            ctx.font = '900 52px Arial';

            const pulse = 1 + Math.sin(creditsTime * 4) * 0.05;

            ctx.save();
            ctx.translate(CONFIG.width / 2, y);
            ctx.scale(pulse, pulse);

            ctx.fillText(line.text, 0, 0);

            ctx.restore();

            y += 90;
            continue;
        }

        if (line.type === 'section') {
            ctx.shadowColor = '#ff2bd6';
            ctx.shadowBlur = 16;

            ctx.fillStyle = '#ff2bd6';
            ctx.font = '900 28px monospace';

            ctx.fillText(line.text, CONFIG.width / 2, y);

            y += 54;
            continue;
        }

        ctx.shadowColor = '#21e6ff';
        ctx.shadowBlur = 12;

        ctx.fillStyle = '#ffffff';
        ctx.font = '900 22px monospace';

        ctx.fillText(line.text, CONFIG.width / 2, y);

        y += 42;
    }

    ctx.restore();
}

function drawOverlay(ctx) {
    ctx.save();

    ctx.globalAlpha = 0.08;
    ctx.fillStyle = '#000';

    for (let y = 0; y < CONFIG.height; y += 4) {
        ctx.fillRect(0, y, CONFIG.width, 1);
    }

    ctx.globalAlpha = 1;

    ctx.fillStyle = '#21e6ff';
    ctx.font = '900 14px monospace';
    ctx.textAlign = 'center';

    const blink = Math.floor(creditsTime * 2) % 2 === 0 || Math.floor(statsTime * 2) % 2 === 0;

    if (blink) {
        const label = phase === 'stats' ? 'PRESS ENTER FOR CREDITS' : 'PRESS ESC TO RETURN';
        ctx.fillText(label, CONFIG.width / 2, CONFIG.height - 24);
    }

    ctx.restore();
}


function spawnFinaleParticles() {
    finaleParticles.length = 0;

    const count = summary?.perfect ? 360 : 220;

    for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 80 + Math.random() * 360;

        finaleParticles.push({
            x: CONFIG.width / 2,
            y: CONFIG.height / 2,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 2 + Math.random() * 5,
            life: 1.8 + Math.random() * 2.2,
            maxLife: 4,
            color: Math.random() > 0.5 ? '#ff2bd6' : '#21e6ff',
        });
    }
}

function updateFinaleParticles(dt) {
    for (const p of finaleParticles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;

        p.vx *= 0.985;
        p.vy *= 0.985;

        p.life -= dt;

        if (p.life <= 0) {
            const angle = Math.random() * Math.PI * 2;
            const speed = 80 + Math.random() * 320;

            p.x = CONFIG.width / 2;
            p.y = CONFIG.height / 2;
            p.vx = Math.cos(angle) * speed;
            p.vy = Math.sin(angle) * speed;
            p.life = 1.8 + Math.random() * 2.2;
            p.color = Math.random() > 0.5 ? '#ff2bd6' : '#21e6ff';
        }
    }
}

function drawFinale(ctx) {
    ctx.save();

    for (const p of finaleParticles) {
        const alpha = Math.max(0, p.life / p.maxLife);

        ctx.globalAlpha = alpha;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 18;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x, p.y, p.size, p.size);
    }

    ctx.globalAlpha = 1;

    const pulse = 1 + Math.sin(creditsTime * 4) * 0.05;

    ctx.translate(CONFIG.width / 2, CONFIG.height / 2 - 20);
    ctx.scale(pulse, pulse);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.shadowColor = '#ff2bd6';
    ctx.shadowBlur = 35;
    ctx.fillStyle = '#ffffff';
    ctx.font = '900 58px Arial';
    ctx.fillText('THANK YOU', 0, -25);

    ctx.shadowColor = '#21e6ff';
    ctx.shadowBlur = 24;
    ctx.fillStyle = '#21e6ff';
    ctx.font = '900 24px monospace';
    ctx.fillText('FOR PLAYING SHADOWRUNNER', 0, 35);

    if (summary?.perfect) {
        ctx.shadowColor = '#facc15';
        ctx.shadowBlur = 24;
        ctx.fillStyle = '#facc15';
        ctx.font = '900 18px monospace';
        ctx.fillText('★ S-RANK — TRUE SHADOWRUNNER ★', 0, 75);
    }

    ctx.restore();
}
