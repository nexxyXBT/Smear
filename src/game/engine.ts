import type { SmearAssets } from './assets';
import { smearAudio } from './audio';
import { triggerHaptic } from '../lib/telegram';

export interface RunSummary {
  height: number;
  bestStreak: number;
  shavingsGrams: number;
  erasedPercent: number;
  paperRipped: boolean;
}

interface StackBlock {
  x: number;
  y: number;
  w: number;
  h: number;
  smudged: boolean;
  smudgeAlpha: number;
}

interface FallingSlice {
  x: number;
  y: number;
  w: number;
  h: number;
  vx: number;
  vy: number;
  rot: number;
  vrot: number;
  alpha: number;
  smudged: boolean;
}

interface ShavingParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  alpha: number;
  kind: 'pink' | 'graphite';
}

interface FloatingNote {
  x: number;
  y: number;
  text: string;
  alpha: number;
  accent: boolean;
}

const MILESTONES: Record<number, string> = {
  5: '5 — FOMO entry',
  10: '10 — Bought the top',
  20: '20 — Texted my ex',
  30: '30 — 100x leverage',
  40: '40 — Trying to erase 2026',
  50: '50 — Almost UNDO'
};

/**
 * Draws a hand-inked horizontal eraser slab using 3-slice scaling so the left/right
 * comic corners and outline weights stay crisp at any trimmed width.
 */
function drawThreeSliceSlab(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
) {
  const sw = img.naturalWidth;
  const sh = img.naturalHeight;
  const capRatio = 0.2;
  const srcCap = Math.floor(sw * capRatio);
  const dstCap = Math.min(Math.floor(dh * (srcCap / sh) * 1.15), Math.floor(dw * 0.42));

  if (dw <= dstCap * 2 + 4) {
    ctx.drawImage(img, 0, 0, sw, sh, dx, dy, dw, dh);
    return;
  }

  ctx.drawImage(img, 0, 0, srcCap, sh, dx, dy, dstCap, dh);
  ctx.drawImage(img, srcCap, 0, sw - srcCap * 2, sh, dx + dstCap, dy, dw - dstCap * 2, dh);
  ctx.drawImage(img, sw - srcCap, 0, srcCap, sh, dx + dw - dstCap, dy, dstCap, dh);
}

export class SmearStackEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private assets: SmearAssets;
  private onHud: (height: number, streak: number, massPct: number) => void;
  private onGameOver: (summary: RunSummary) => void;

  private rafId = 0;
  private lastTime = 0;
  private width = 390;
  private height = 720;

  private blocks: StackBlock[] = [];
  private active: { x: number; y: number; w: number; h: number; dir: 1 | -1; speed: number } | null = null;
  private fallingSlices: FallingSlice[] = [];
  private particles: ShavingParticle[] = [];
  private notes: FloatingNote[] = [];

  private baseBlockW = 248;
  private blockH = 50;
  private blockStep = 45;
  private cameraY = 0;
  private targetCameraY = 0;
  private shakeTime = 0;
  private shakeAmp = 0;
  private reducedMotion = false;

  private score = 0;
  private streak = 0;
  private bestStreak = 0;
  private shavingsGrams = 0;
  private running = false;
  private gameOver = false;
  private smearMood: 'idle' | 'wobble' | 'strain' | 'defeat' = 'idle';
  private moodTimer = 0;

  // Smear character jump, fall-off, and squash-stretch physics
  private smearX = 195;
  private smearY = 560;
  private smearVx = 0;
  private smearVy = 0;
  private smearTargetX = 195;
  private smearTargetY = 560;
  private smearAirborne = false;
  private smearFalling = false;
  private smearScaleX = 1;
  private smearScaleY = 1;
  private smearRot = 0;
  private smearVrot = 0;
  private smearSpinRemaining = 0;
  private fallTrailTimer = 0;
  private readonly gravity = 2150;

  // High-score celebration sequence (rise -> glow burst -> NEW BEST SCORE)
  private previousBest = 0;
  private celebratingBest = false;
  private celebTime = 0;
  private celebBurstFired = false;
  private celebSparkles: Array<{
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    alpha: number;
    color: string;
  }> = [];
  private gameOverTimeoutId: number | null = null;
  private celebTimeoutId: number | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    assets: SmearAssets,
    callbacks: {
      onHud: (height: number, streak: number, massPct: number) => void;
      onGameOver: (summary: RunSummary) => void;
    },
    previousBest = 0
  ) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.assets = assets;
    this.onHud = callbacks.onHud;
    this.onGameOver = callbacks.onGameOver;
    this.previousBest = Math.max(0, previousBest);
    this.reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    this.resize();
    this.reset(this.previousBest);
  }

  resize() {
    const rect = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.width = Math.max(320, rect.width);
    this.height = Math.max(480, rect.height);
    this.canvas.width = Math.floor(this.width * dpr);
    this.canvas.height = Math.floor(this.height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.baseBlockW = Math.min(340, Math.max(224, Math.floor(this.width * 0.62)));
    this.blockH = Math.max(46, Math.min(64, Math.round(this.width * 0.125)));
    this.blockStep = Math.round(this.blockH * 0.9);
  }

  reset(nextPreviousBest?: number) {
    if (typeof nextPreviousBest === 'number') {
      this.previousBest = Math.max(0, nextPreviousBest);
    }
    if (this.gameOverTimeoutId !== null) {
      window.clearTimeout(this.gameOverTimeoutId);
      this.gameOverTimeoutId = null;
    }
    if (this.celebTimeoutId !== null) {
      window.clearTimeout(this.celebTimeoutId);
      this.celebTimeoutId = null;
    }
    this.celebratingBest = false;
    this.celebTime = 0;
    this.celebBurstFired = false;
    this.celebSparkles = [];
    this.score = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.shavingsGrams = 0;
    this.fallingSlices = [];
    this.particles = [];
    this.notes = [];
    this.cameraY = 0;
    this.targetCameraY = 0;
    this.shakeTime = 0;
    this.gameOver = false;
    this.running = true;
    this.smearMood = 'idle';
    this.moodTimer = 0;

    const baseY = this.height - Math.max(132, Math.round(this.height * 0.19));
    const startX = (this.width - this.baseBlockW) / 2;
    this.blocks = [
      {
        x: startX,
        y: baseY,
        w: this.baseBlockW,
        h: this.blockH + 4,
        smudged: false,
        smudgeAlpha: 0
      }
    ];

    this.smearX = startX + this.baseBlockW / 2;
    this.smearY = baseY;
    this.smearTargetX = this.smearX;
    this.smearTargetY = this.smearY;
    this.smearVx = 0;
    this.smearVy = 0;
    this.smearAirborne = false;
    this.smearFalling = false;
    this.smearScaleX = 1;
    this.smearScaleY = 1;
    this.smearRot = 0;
    this.smearVrot = 0;
    this.smearSpinRemaining = 0;
    this.fallTrailTimer = 0;

    this.spawnNextBlock();
    this.onHud(0, 0, 100);
  }

  private launchSmearJump(targetX: number, targetY: number, celebratory: boolean) {
    this.smearTargetX = targetX;
    this.smearTargetY = targetY;

    if (this.reducedMotion) {
      this.smearX = targetX;
      this.smearY = targetY;
      this.smearAirborne = false;
      this.smearScaleX = 1;
      this.smearScaleY = 1;
      this.smearRot = 0;
      this.smearSpinRemaining = 0;
      return;
    }

    const liftAboveTarget = celebratory
      ? Math.max(82, this.blockH * 1.85)
      : Math.max(58, this.blockH * 1.25);
    const totalRise = Math.max(liftAboveTarget, this.smearY - targetY + liftAboveTarget);

    this.smearVy = -Math.sqrt(2 * this.gravity * totalRise);
    this.smearAirborne = true;
    this.smearScaleX = 0.84;
    this.smearScaleY = 1.2;
    this.smearRot = (targetX - this.smearX) * 0.004;
    this.smearSpinRemaining = celebratory ? Math.PI * 2 : 0;
  }

  private spawnNextBlock() {
    const top = this.blocks[this.blocks.length - 1];
    const fromLeft = this.blocks.length % 2 === 1;
    const startSpeed = Math.max(108, Math.min(138, this.width * 0.28));
    const maxSpeed = Math.max(440, Math.min(520, this.width * 1.15));
    const floors = Math.max(0, this.blocks.length - 1);
    const ramp = floors * 5.2 + Math.pow(floors, 1.38) * 1.15;
    const speed = Math.min(maxSpeed, startSpeed + ramp);
    this.active = {
      x: fromLeft ? 18 : this.width - top.w - 18,
      y: top.y - this.blockStep,
      w: top.w,
      h: this.blockH,
      dir: fromLeft ? 1 : -1,
      speed
    };

    const desiredTopScreenY = this.height * 0.56;
    const currentTopScreenY = this.active.y + this.cameraY;
    if (currentTopScreenY < desiredTopScreenY) {
      this.targetCameraY = desiredTopScreenY - this.active.y;
    }
  }

  drop() {
    if (!this.running || this.gameOver || !this.active) return;

    const cur = this.active;
    const prev = this.blocks[this.blocks.length - 1];
    const delta = cur.x - prev.x;
    const absDelta = Math.abs(delta);
    const perfectTol = Math.max(6, Math.min(12, cur.w * 0.055));

    // Complete miss -> missed slab drops and Smear slips & tumbles off the stack
    if (absDelta >= cur.w) {
      const fallDir = delta >= 0 ? 1 : -1;
      this.gameOver = true;
      this.running = false;
      this.smearMood = 'wobble';
      this.shakeTime = this.reducedMotion ? 0 : 0.18;
      this.shakeAmp = 5;

      // Missed slab tumbles off into the void
      this.fallingSlices.push({
        x: cur.x,
        y: cur.y,
        w: cur.w,
        h: cur.h,
        vx: fallDir * 85,
        vy: -60,
        rot: 0,
        vrot: fallDir * 2.6,
        alpha: 1,
        smudged: true
      });

      // Launch Smear off the edge of the stack toward the missed side
      this.smearFalling = true;
      this.smearAirborne = true;
      this.smearVx = fallDir * (this.reducedMotion ? 95 : 165);
      this.smearVy = this.reducedMotion ? -140 : -430;
      this.smearVrot = this.reducedMotion ? 0 : fallDir * 6.4;
      this.smearSpinRemaining = 0;
      this.smearScaleX = 0.9;
      this.smearScaleY = 1.14;

      this.spawnShavings(this.smearX, this.smearY, 16, 'pink');
      this.spawnShavings(cur.x + cur.w / 2, cur.y + cur.h / 2, 12, 'graphite');
      this.shavingsGrams += Math.round(cur.w * 0.35);
      smearAudio.playFall();
      triggerHaptic('rip');

      const erasedPercent = Number(Math.min(18.5, this.score * 0.12).toFixed(1));
      const summary: RunSummary = {
        height: this.score,
        bestStreak: this.bestStreak,
        shavingsGrams: this.shavingsGrams,
        erasedPercent,
        paperRipped: false
      };

      const isNewHighScore = this.score > 0 && this.score > this.previousBest;
      if (isNewHighScore) {
        this.previousBest = this.score;
        this.celebTimeoutId = window.setTimeout(() => {
          this.celebratingBest = true;
          this.celebTime = 0;
          this.celebBurstFired = false;
          this.celebSparkles = [];
        }, 620);

        this.gameOverTimeoutId = window.setTimeout(() => {
          this.celebratingBest = false;
          this.celebSparkles = [];
          this.onGameOver(summary);
        }, 2650);
      } else {
        this.gameOverTimeoutId = window.setTimeout(() => {
          this.onGameOver(summary);
        }, 680);
      }
      return;
    }

    let placedX = cur.x;
    let placedW = cur.w;
    let smudged = false;
    let celebratory = false;
    let pointsEarned = 1;

    if (absDelta <= perfectTol) {
      placedX = prev.x;
      this.streak += 1;
      if (this.streak > this.bestStreak) this.bestStreak = this.streak;

      // Perfect placement = 2x (2 pts), 3+ streak = 3x (3 pts)
      pointsEarned = this.streak >= 3 ? 3 : 2;
      const multLabel = pointsEarned === 3 ? '+3 (3×)' : '+2 (2×)';

      if (this.streak >= 3 && placedW < this.baseBlockW) {
        const bonus = Math.min(18, this.baseBlockW - placedW);
        placedW += bonus;
        placedX = Math.max(18, Math.min(this.width - placedW - 18, placedX - bonus / 2));
        celebratory = true;
        this.notes.push({
          x: placedX + placedW / 2,
          y: cur.y - 16,
          text: `Clean wipe ${multLabel}`,
          alpha: 1,
          accent: true
        });
      } else {
        celebratory = this.streak >= 3;
        this.notes.push({
          x: placedX + placedW / 2,
          y: cur.y - 16,
          text: this.streak >= 3 ? `Streak ×${this.streak} ${multLabel}` : `Perfect ${multLabel}`,
          alpha: 1,
          accent: true
        });
      }

      smearAudio.playPerfect(this.streak);
      triggerHaptic('perfect');
      this.smearMood = 'idle';
      this.moodTimer = 0.45;
    } else {
      this.streak = 0;
      const overlapLeft = Math.max(cur.x, prev.x);
      const overlapRight = Math.min(cur.x + cur.w, prev.x + prev.w);
      placedX = overlapLeft;
      placedW = overlapRight - overlapLeft;
      smudged = absDelta > 12;

      const cutWidth = cur.w - placedW;
      const cutX = delta > 0 ? overlapRight : cur.x;
      const cutCenterX = cutX + cutWidth / 2;

      if (cutWidth > 4) {
        this.fallingSlices.push({
          x: cutX,
          y: cur.y,
          w: cutWidth,
          h: cur.h,
          vx: delta > 0 ? 68 + Math.random() * 45 : -(68 + Math.random() * 45),
          vy: -75,
          rot: 0,
          vrot: delta > 0 ? 3.2 : -3.2,
          alpha: 1,
          smudged
        });
      }

      const particleCount = Math.max(7, Math.min(22, Math.round(cutWidth / 4)));
      this.spawnShavings(cutCenterX, cur.y + cur.h / 2, particleCount, 'pink');
      this.spawnShavings(cutCenterX, cur.y + cur.h, Math.ceil(particleCount * 0.5), 'graphite');

      this.shavingsGrams += Math.max(2, Math.round(cutWidth * 0.28));
      this.shakeTime = this.reducedMotion ? 0 : 0.1;
      this.shakeAmp = Math.min(4.5, cutWidth * 0.04);
      smearAudio.playDrop(this.score);
      triggerHaptic('drop');

      this.smearMood = placedW < this.baseBlockW * 0.44 ? 'wobble' : 'strain';
      this.moodTimer = 0.55;
    }

    this.blocks.push({
      x: placedX,
      y: cur.y,
      w: placedW,
      h: cur.h,
      smudged,
      smudgeAlpha: smudged ? 0.44 : 0.12
    });

    this.launchSmearJump(placedX + placedW / 2, cur.y, celebratory);

    this.score += pointsEarned;
    const massPct = Math.max(5, Math.round((placedW / this.baseBlockW) * 100));
    this.onHud(this.score, this.streak, massPct);
    this.spawnNextBlock();
  }

  private spawnShavings(x: number, y: number, count: number, kind: 'pink' | 'graphite') {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 26,
        y: y + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 175,
        vy: -45 - Math.random() * 125,
        size: kind === 'pink' ? 4.5 + Math.random() * 6.5 : 2.2 + Math.random() * 3.8,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 9,
        alpha: 1,
        kind
      });
    }
  }

  start() {
    this.lastTime = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - this.lastTime) / 1000);
      this.lastTime = now;
      this.update(dt);
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  stop() {
    cancelAnimationFrame(this.rafId);
    if (this.gameOverTimeoutId !== null) {
      window.clearTimeout(this.gameOverTimeoutId);
      this.gameOverTimeoutId = null;
    }
    if (this.celebTimeoutId !== null) {
      window.clearTimeout(this.celebTimeoutId);
      this.celebTimeoutId = null;
    }
  }

  private update(dt: number) {
    this.cameraY += (this.targetCameraY - this.cameraY) * Math.min(1, dt * 8.5);

    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
    }

    if (this.moodTimer > 0 && !this.gameOver) {
      this.moodTimer -= dt;
      if (this.moodTimer <= 0) {
        const top = this.blocks[this.blocks.length - 1];
        this.smearMood = top.w < this.baseBlockW * 0.45 ? 'wobble' : 'idle';
      }
    }

    if (this.smearFalling) {
      // Smear plummets off the side of the tower past the bottom edge
      this.smearVy += this.gravity * 0.85 * dt;
      this.smearX += this.smearVx * dt;
      this.smearY += this.smearVy * dt;
      this.smearRot += this.smearVrot * dt;
      this.fallTrailTimer += dt;
      if (this.fallTrailTimer >= 0.055 && this.smearY + this.cameraY < this.height + 80) {
        this.fallTrailTimer = 0;
        this.spawnShavings(this.smearX, this.smearY - 30, 2, 'pink');
      }
    } else if (this.smearAirborne) {
      this.smearVy += this.gravity * dt;
      this.smearY += this.smearVy * dt;
      this.smearX += (this.smearTargetX - this.smearX) * Math.min(1, dt * 13);

      if (this.smearSpinRemaining > 0) {
        const step = Math.min(this.smearSpinRemaining, dt * 18);
        this.smearRot += step;
        this.smearSpinRemaining -= step;
      } else {
        this.smearRot *= Math.max(0, 1 - dt * 10);
      }

      if (this.smearVy > 0 && this.smearY >= this.smearTargetY) {
        this.smearY = this.smearTargetY;
        this.smearX = this.smearTargetX;
        this.smearVy = 0;
        this.smearAirborne = false;
        this.smearRot = 0;
        this.smearSpinRemaining = 0;
        this.smearScaleX = 1.18;
        this.smearScaleY = 0.82;
        this.spawnShavings(this.smearX, this.smearY + 2, 4, 'pink');
      }
    } else {
      this.smearX += (this.smearTargetX - this.smearX) * Math.min(1, dt * 14);
      this.smearY = this.smearTargetY;
      this.smearRot *= Math.max(0, 1 - dt * 12);
    }

    this.smearScaleX += (1 - this.smearScaleX) * Math.min(1, dt * 16);
    this.smearScaleY += (1 - this.smearScaleY) * Math.min(1, dt * 16);

    if (this.running && this.active) {
      this.active.x += this.active.dir * this.active.speed * dt;
      const minX = 14;
      const maxX = this.width - this.active.w - 14;
      if (this.active.x <= minX) {
        this.active.x = minX;
        this.active.dir = 1;
      } else if (this.active.x >= maxX) {
        this.active.x = maxX;
        this.active.dir = -1;
      }
    }

    for (let i = this.fallingSlices.length - 1; i >= 0; i--) {
      const s = this.fallingSlices[i];
      s.vy += 980 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.vrot * dt;
      s.alpha -= dt * 1.1;
      if (s.alpha <= 0) this.fallingSlices.splice(i, 1);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.vy += 520 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;
      p.alpha -= dt * 0.9;
      if (p.alpha <= 0) this.particles.splice(i, 1);
    }

    for (let i = this.notes.length - 1; i >= 0; i--) {
      const n = this.notes[i];
      n.y -= 38 * dt;
      n.alpha -= dt * 1.15;
      if (n.alpha <= 0) this.notes.splice(i, 1);
    }

    if (this.celebratingBest) {
      this.celebTime += dt;
      const apexX = this.width / 2;
      const apexY = this.height * 0.34;

      if (!this.celebBurstFired && this.celebTime >= 0.52) {
        this.celebBurstFired = true;
        smearAudio.playNewBest();
        triggerHaptic('perfect');
        const colors = ['#F7C948', '#FFE89E', '#E08C9D', '#9E3249', '#FFFFFF'];
        const count = this.reducedMotion ? 10 : 34;
        for (let i = 0; i < count; i++) {
          const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.22;
          const speed = 120 + Math.random() * 240;
          this.celebSparkles.push({
            x: apexX,
            y: apexY,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 3.5 + Math.random() * 5.5,
            alpha: 1,
            color: colors[i % colors.length]
          });
        }
      }

      for (let i = this.celebSparkles.length - 1; i >= 0; i--) {
        const sp = this.celebSparkles[i];
        sp.x += sp.vx * dt;
        sp.y += sp.vy * dt;
        sp.vx *= Math.max(0, 1 - dt * 2.4);
        sp.vy *= Math.max(0, 1 - dt * 2.4);
        sp.alpha -= dt * 0.72;
        if (sp.alpha <= 0) this.celebSparkles.splice(i, 1);
      }
    }
  }

  private drawBackdrop() {
    const ctx = this.ctx;
    ctx.fillStyle = '#F2F6FA';
    ctx.fillRect(0, 0, this.width, this.height);

    const img = this.assets.stageBg;
    const scale = Math.max(this.width / img.naturalWidth, this.height / img.naturalHeight);
    const dw = img.naturalWidth * scale;
    const dh = img.naturalHeight * scale;
    const dx = (this.width - dw) / 2;
    const scrollOffset = (this.cameraY * 0.16) % 28;
    ctx.drawImage(img, dx, scrollOffset - 28, dw, dh + 28);

    const baseY = this.blocks[0]?.y ?? this.height - 146;
    ctx.save();
    ctx.font = '600 14px "IBM Plex Sans", sans-serif';
    ctx.fillStyle = '#44556B';
    for (const [floorStr, label] of Object.entries(MILESTONES)) {
      const floor = Number(floorStr);
      const wy = baseY - floor * this.blockStep + this.cameraY;
      if (wy < 84 || wy > this.height - 44) continue;
      ctx.strokeStyle = '#7E93AB';
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(30, wy);
      ctx.lineTo(this.width - 16, wy);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillText(label, 36, wy - 7);
    }
    ctx.restore();
  }

  private drawBlock(b: { x: number; y: number; w: number; h: number; smudged?: boolean; smudgeAlpha?: number }) {
    const ctx = this.ctx;
    const sy = b.y + this.cameraY;
    if (sy > this.height + 70 || sy + b.h < -70) return;

    const sprite = b.smudged ? this.assets.blockSmudged : this.assets.blockClean;
    drawThreeSliceSlab(ctx, sprite, b.x, sy, b.w, b.h);

    if (b.smudgeAlpha && b.smudgeAlpha > 0.2) {
      ctx.fillStyle = `rgba(19, 29, 43, ${b.smudgeAlpha * 0.3})`;
      ctx.fillRect(b.x + 8, sy + b.h - 7, Math.max(0, b.w - 16), 3);
    }
  }

  private drawSmearCharacter() {
    const ctx = this.ctx;
    const spriteMap = {
      idle: this.assets.smearIdle,
      wobble: this.assets.smearWobble,
      strain: this.assets.smearStrain,
      defeat: this.assets.smearDefeat
    };

    const activeMood =
      this.smearFalling
        ? 'wobble'
        : this.smearAirborne && this.smearVy < -120 && this.smearMood === 'idle'
          ? 'wobble'
          : this.smearMood;

    const sprite = spriteMap[activeMood];
    const drawH = Math.max(102, Math.round(this.blockH * 2.18));
    const aspect = sprite.naturalWidth / sprite.naturalHeight;
    const drawW = drawH * aspect;

    const screenX = this.smearX;
    const screenBottomY = this.smearY + this.cameraY + 8;

    // Skip drawing once Smear has fallen well below the screen
    if (screenBottomY - drawH > this.height + 120) return;

    // Ground shadow only while on or jumping over the stack
    if (!this.smearFalling) {
      const groundY = this.smearTargetY + this.cameraY + 4;
      const heightOffGround = Math.max(0, this.smearTargetY - this.smearY);
      const shadowScale = Math.max(0.35, 1 - heightOffGround / 180);
      ctx.save();
      ctx.fillStyle = `rgba(19, 29, 43, ${0.18 * shadowScale})`;
      ctx.beginPath();
      ctx.ellipse(
        screenX,
        groundY,
        Math.max(14, drawW * 0.34 * shadowScale),
        5 * shadowScale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    if (this.smearFalling) {
      // Rotate around Smear's center of mass while tumbling off the tower
      ctx.translate(screenX, screenBottomY - drawH / 2);
      ctx.rotate(this.smearRot);
      ctx.scale(this.smearScaleX, this.smearScaleY);
      ctx.drawImage(sprite, -drawW / 2, -drawH / 2, drawW, drawH);
    } else {
      // Anchor at feet so landing squash compresses cleanly into the slab
      ctx.translate(screenX, screenBottomY);
      ctx.rotate(this.smearRot);
      ctx.scale(this.smearScaleX, this.smearScaleY);
      ctx.drawImage(sprite, -drawW / 2, -drawH, drawW, drawH);
    }
    ctx.restore();
  }

  private render() {
    const ctx = this.ctx;
    ctx.save();

    if (this.shakeTime > 0) {
      const sx = (Math.random() - 0.5) * this.shakeAmp * 2;
      const sy = (Math.random() - 0.5) * this.shakeAmp * 2;
      ctx.translate(sx, sy);
    }

    this.drawBackdrop();

    // Pinned UNDO note sprite in upper-right corner
    const undo = this.assets.undoNote;
    const undoW = Math.max(82, Math.min(110, Math.round(this.width * 0.21)));
    const undoH = undoW * (undo.naturalHeight / undo.naturalWidth);
    ctx.drawImage(undo, this.width - undoW - 14, 92, undoW, undoH);

    // Growing pink shavings mound at the base of the tower
    const base = this.blocks[0];
    if (base && this.shavingsGrams > 0) {
      const shv = this.assets.shavingsPile;
      const growth = Math.min(1, 0.4 + this.shavingsGrams / 150);
      const sw = this.baseBlockW * 0.82 * growth;
      const sh = sw * (shv.naturalHeight / shv.naturalWidth);
      const sy = base.y + base.h + this.cameraY - sh * 0.42;
      if (sy < this.height + 90) {
        ctx.drawImage(shv, base.x + base.w / 2 - sw / 2, sy, sw, sh);
      }
    }

    for (const b of this.blocks) {
      this.drawBlock(b);
    }

    if (this.active && !this.gameOver) {
      this.drawBlock(this.active);
    }

    for (const s of this.fallingSlices) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, s.alpha);
      ctx.translate(s.x + s.w / 2, s.y + this.cameraY + s.h / 2);
      ctx.rotate(s.rot);
      const sprite = s.smudged ? this.assets.blockSmudged : this.assets.blockClean;
      drawThreeSliceSlab(ctx, sprite, -s.w / 2, -s.h / 2, s.w, s.h);
      ctx.restore();
    }

    this.drawSmearCharacter();

    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.translate(p.x, p.y + this.cameraY);
      ctx.rotate(p.rot);
      if (p.kind === 'pink') {
        ctx.fillStyle = '#E09CA7';
        ctx.strokeStyle = '#131D2B';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(0, 0, p.size, p.size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = '#364354';
        ctx.beginPath();
        ctx.arc(0, 0, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    ctx.font = '700 16px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    for (const n of this.notes) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, n.alpha);
      ctx.fillStyle = n.accent ? '#9E3249' : '#131D2B';
      ctx.fillText(n.text, n.x, n.y + this.cameraY);
      ctx.restore();
    }

    if (this.celebratingBest) {
      this.drawHighScoreCelebration();
    }

    ctx.restore();
  }

  private drawHighScoreCelebration() {
    const ctx = this.ctx;
    const t = this.celebTime;
    const cx = this.width / 2;
    const startY = this.height + 110;
    const apexY = this.height * 0.34;

    // 1. Subtle dim backdrop so the glow burst and text pop cleanly
    const dimAlpha = Math.min(0.42, t * 0.85);
    ctx.save();
    ctx.fillStyle = `rgba(19, 29, 43, ${dimAlpha})`;
    ctx.fillRect(0, 0, this.width, this.height);

    // 2. Smooth rise from bottom to upper-center (0.0s -> 0.52s)
    const riseProgress = Math.min(1, t / 0.52);
    const easeOutCubic = 1 - Math.pow(1 - riseProgress, 3);
    const smearCenterY = this.reducedMotion
      ? apexY
      : startY + (apexY - startY) * easeOutCubic;

    // Gentle hover after reaching apex
    const hoverOffset =
      riseProgress >= 1 && !this.reducedMotion ? Math.sin((t - 0.52) * 5.2) * 5 : 0;
    const drawCenterY = smearCenterY + hoverOffset;

    // 3. Burst of glow at apex (t >= 0.52s)
    if (t >= 0.52) {
      const bt = t - 0.52;
      const glowPulse = Math.min(1, bt / 0.24);
      const glowRadius = 115 + glowPulse * 85;

      // Soft warm golden-rose radial glow
      const grad = ctx.createRadialGradient(cx, drawCenterY, 12, cx, drawCenterY, glowRadius);
      grad.addColorStop(0, `rgba(255, 236, 168, ${0.88 * glowPulse})`);
      grad.addColorStop(0.45, `rgba(247, 201, 72, ${0.42 * glowPulse})`);
      grad.addColorStop(1, 'rgba(247, 201, 72, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(cx, drawCenterY, glowRadius, 0, Math.PI * 2);
      ctx.fill();

      // Rotating light rays behind Smear
      const rayCount = 12;
      const rayRot = this.reducedMotion ? 0 : bt * 0.55;
      ctx.save();
      ctx.translate(cx, drawCenterY);
      ctx.rotate(rayRot);
      ctx.fillStyle = `rgba(255, 244, 198, ${0.28 * glowPulse})`;
      for (let i = 0; i < rayCount; i++) {
        ctx.rotate((Math.PI * 2) / rayCount);
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(-10, -glowRadius * 0.95);
        ctx.lineTo(10, -glowRadius * 0.95);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();

      // Expanding crisp shockwave ring
      if (bt < 0.7) {
        const ringP = bt / 0.7;
        const ringR = 36 + ringP * 155;
        ctx.strokeStyle = `rgba(255, 240, 180, ${(1 - ringP) * 0.9})`;
        ctx.lineWidth = 4 * (1 - ringP) + 1;
        ctx.beginPath();
        ctx.arc(cx, drawCenterY, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Sparkle burst particles
    for (const sp of this.celebSparkles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, sp.alpha);
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 4. Draw Smear rising proudly at upper-center
    const sprite = this.assets.smearIdle;
    const drawH = Math.max(122, Math.round(this.blockH * 2.45));
    const drawW = drawH * (sprite.naturalWidth / sprite.naturalHeight);
    const popScale =
      t >= 0.52 && t < 0.78 && !this.reducedMotion
        ? 1 + Math.sin(((t - 0.52) / 0.26) * Math.PI) * 0.14
        : 1;

    ctx.save();
    ctx.translate(cx, drawCenterY);
    ctx.scale(popScale, popScale);
    ctx.drawImage(sprite, -drawW / 2, -drawH / 2, drawW, drawH);
    ctx.restore();

    // 5. "NEW BEST SCORE" banner reveal (t >= 0.68s)
    if (t >= 0.68) {
      const tt = Math.min(1, (t - 0.68) / 0.26);
      const textEase = 1 - Math.pow(1 - tt, 3);
      const textY = drawCenterY + drawH / 2 + 46 + (1 - textEase) * 14;

      ctx.save();
      ctx.globalAlpha = textEase;
      ctx.translate(cx, textY);
      const s = 0.88 + textEase * 0.12;
      ctx.scale(s, s);

      ctx.textAlign = 'center';
      ctx.font = '700 30px Bitter, Georgia, serif';
      ctx.lineWidth = 6;
      ctx.strokeStyle = '#131D2B';
      ctx.strokeText('NEW BEST SCORE', 0, 0);
      ctx.fillStyle = '#FFE89E';
      ctx.fillText('NEW BEST SCORE', 0, 0);

      ctx.font = '700 22px "IBM Plex Sans", sans-serif';
      ctx.lineWidth = 4;
      ctx.strokeText(`Height ${this.score}`, 0, 32);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(`Height ${this.score}`, 0, 32);
      ctx.restore();
    }

    ctx.restore();
  }
}

export function exportScoreCardPng(summary: RunSummary, username: string, assets: SmearAssets) {
  const c = document.createElement('canvas');
  c.width = 720;
  c.height = 420;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#F2F6FA';
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.strokeStyle = '#D3DFEC';
  ctx.lineWidth = 1;
  for (let x = 0; x <= c.width; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, c.height);
    ctx.stroke();
  }
  for (let y = 0; y <= c.height; y += 28) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(c.width, y);
    ctx.stroke();
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.strokeStyle = '#7E93AB';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(36, 36, 648, 348, 14);
  ctx.fill();
  ctx.stroke();

  const undo = assets.undoNote;
  const uw = 86;
  const uh = uw * (undo.naturalHeight / undo.naturalWidth);
  ctx.drawImage(undo, 578, 52, uw, uh);

  const defeat = assets.smearDefeat;
  const dw = 112;
  const dh = dw * (defeat.naturalHeight / defeat.naturalWidth);
  ctx.drawImage(defeat, 456, 76, dw, dh);

  ctx.fillStyle = '#131D2B';
  ctx.font = '700 38px Bitter, Georgia, serif';
  ctx.fillText('SMEAR STACK', 68, 98);

  ctx.fillStyle = '#44556B';
  ctx.font = '600 18px "IBM Plex Sans", sans-serif';
  ctx.fillText(`${username} — trying to erase 2026`, 68, 132);

  const cells = [
    ['Height', `${summary.height}`],
    ['Best streak', `${summary.bestStreak}`],
    ['Shavings left', `${summary.shavingsGrams}g`],
    ['2026 erased', `${summary.erasedPercent}%`]
  ];

  cells.forEach(([label, val], idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = 68 + col * 296;
    const y = 168 + row * 94;
    ctx.fillStyle = '#E5EEF7';
    ctx.beginPath();
    ctx.roundRect(x, y, 276, 78, 8);
    ctx.fill();

    ctx.fillStyle = '#131D2B';
    ctx.font = '700 32px Bitter, Georgia, serif';
    ctx.fillText(val, x + 18, y + 42);

    ctx.fillStyle = '#44556B';
    ctx.font = '400 16px "IBM Plex Sans", sans-serif';
    ctx.fillText(label, x + 18, y + 66);
  });

  const a = document.createElement('a');
  a.download = `smear-stack-${summary.height}.png`;
  a.href = c.toDataURL('image/png');
  a.click();
}
