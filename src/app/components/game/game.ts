import {
  Component,
  ElementRef,
  ViewChild,
  AfterViewInit,
  OnDestroy,
  HostListener,
} from '@angular/core';
import { CommonModule } from '@angular/common';

interface Player {
  x: number;
  y: number;
  width: number;
  height: number;
  vy: number;
  grounded: boolean;
  frame: number;
}

interface Obstacle {
  x: number;
  y: number;
  width: number;
  height: number;
  type: string;
  label: string;
}

interface Collectible {
  x: number;
  y: number;
  radius: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
}

interface GroundDash {
  x: number;
  width: number;
}

type GameState = 'idle' | 'running' | 'gameover';
type Difficulty = 'easy' | 'medium' | 'hard';

interface DifficultyConfig {
  label: string;
  baseSpeed: number;
  maxSpeed: number;
  speedIncrement: number;
  gravity: number;
  jumpForce: number;
  obstacleIntervalInit: number;
  obstacleIntervalMin: number;
  obstacleSpawnFactor: number;
  clusterChance: number;
  clusterSpeedThreshold: number;
  collectibleInterval: number;
}

const DIFFICULTIES: Record<Difficulty, DifficultyConfig> = {
  easy: {
    label: 'Easy',
    baseSpeed: 4,
    maxSpeed: 10,
    speedIncrement: 0.002,
    gravity: 0.55,
    jumpForce: -11,
    obstacleIntervalInit: 110,
    obstacleIntervalMin: 55,
    obstacleSpawnFactor: 1.0,
    clusterChance: 0,
    clusterSpeedThreshold: 999,
    collectibleInterval: 100,
  },
  medium: {
    label: 'Medium',
    baseSpeed: 6,
    maxSpeed: 14,
    speedIncrement: 0.003,
    gravity: 0.65,
    jumpForce: -12,
    obstacleIntervalInit: 80,
    obstacleIntervalMin: 40,
    obstacleSpawnFactor: 1.4,
    clusterChance: 0.2,
    clusterSpeedThreshold: 9,
    collectibleInterval: 130,
  },
  hard: {
    label: 'Hard',
    baseSpeed: 8,
    maxSpeed: 18,
    speedIncrement: 0.005,
    gravity: 0.8,
    jumpForce: -13.5,
    obstacleIntervalInit: 55,
    obstacleIntervalMin: 28,
    obstacleSpawnFactor: 1.8,
    clusterChance: 0.4,
    clusterSpeedThreshold: 7,
    collectibleInterval: 160,
  },
};

const COLORS = {
  bg: '#0d1117',
  ground: '#30363d',
  groundLine: '#484f58',
  player: '#58a6ff',
  playerDark: '#388bfd',
  playerLight: '#79c0ff',
  obstacle: '#f85149',
  obstacleDark: '#da3633',
  collectible: '#3fb950',
  collectibleDark: '#2ea043',
  text: '#e6edf3',
  textMuted: '#8b949e',
  purple: '#bc8cff',
};

const OBSTACLE_TEMPLATES = [
  { type: 'bug', label: 'BUG', width: 28, height: 28 },
  { type: 'error', label: '404', width: 36, height: 24 },
  { type: 'error', label: 'ERR', width: 32, height: 24 },
  { type: 'bug', label: 'NaN', width: 30, height: 26 },
  { type: 'error', label: 'nil', width: 28, height: 24 },
  { type: 'bug', label: '🐛', width: 26, height: 26 },
  { type: 'error', label: 'FAIL', width: 40, height: 26 },
  { type: 'error', label: '500', width: 34, height: 24 },
  { type: 'tall', label: '||', width: 18, height: 44 },
  { type: 'tall', label: '{}', width: 20, height: 40 },
  { type: 'error', label: 'void', width: 36, height: 22 },
];

const CANVAS_HEIGHT = 250;

@Component({
  selector: 'app-game',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './game.html',
  styleUrl: './game.scss',
})
export class GameComponent implements AfterViewInit, OnDestroy {
  @ViewChild('gameCanvas', { static: false })
  canvasRef!: ElementRef<HTMLCanvasElement>;
  @ViewChild('canvasContainer', { static: false })
  containerRef!: ElementRef<HTMLDivElement>;

  private ctx!: CanvasRenderingContext2D;
  private animationId = 0;
  private canvasWidth = 800;
  private canvasHeight = CANVAS_HEIGHT;

  gameState: GameState = 'idle';
  score = 0;
  highScore = 0;
  difficulty: Difficulty = 'medium';
  readonly difficulties: Difficulty[] = ['easy', 'medium', 'hard'];

  private get cfg(): DifficultyConfig {
    return DIFFICULTIES[this.difficulty];
  }

  private speed = 0;
  private groundY = 0;
  private frameCount = 0;
  private isVisible = false;
  private observer?: IntersectionObserver;

  private player: Player = {
    x: 60,
    y: 0,
    width: 28,
    height: 36,
    vy: 0,
    grounded: true,
    frame: 0,
  };

  private obstacles: Obstacle[] = [];
  private collectibles: Collectible[] = [];
  private particles: Particle[] = [];
  private groundDashes: GroundDash[] = [];

  private obstacleTimer = 0;
  private collectibleTimer = 0;
  private obstacleInterval = 70;
  private collectibleInterval = 130;

  // Audio
  private audioCtx?: AudioContext;
  muted = false;
  private lastMilestone = 0;

  setDifficulty(d: Difficulty): void {
    if (this.gameState === 'running') return;
    this.difficulty = d;
    localStorage.setItem('codeRunnerDifficulty', d);
    this.loadHighScore();
    this.drawFrame();
  }

  difficultyLabel(d: Difficulty): string {
    return DIFFICULTIES[d].label;
  }

  private loadHighScore(): void {
    this.highScore = parseInt(
      localStorage.getItem(`codeRunnerHighScore_${this.difficulty}`) || '0',
      10
    );
  }

  toggleMute(): void {
    this.muted = !this.muted;
    localStorage.setItem('codeRunnerMuted', this.muted ? '1' : '0');
  }

  private initAudio(): void {
    if (this.audioCtx) return;
    try {
      this.audioCtx = new AudioContext();
    } catch {
      // Web Audio API not supported
    }
  }

  private playTone(
    freq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number,
    delay = 0
  ): void {
    if (this.muted || !this.audioCtx) return;
    const ctx = this.audioCtx;
    const now = ctx.currentTime + delay;

    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.linearRampToValueAtTime(endFreq, now + duration);
    gain.gain.setValueAtTime(volume, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  private sfxJump(): void {
    this.playTone(350, 700, 0.12, 'square', 0.08);
  }

  private sfxCollect(): void {
    this.playTone(880, 880, 0.06, 'sine', 0.1);
    this.playTone(1320, 1320, 0.08, 'sine', 0.08, 0.06);
  }

  private sfxHit(): void {
    this.playTone(220, 40, 0.35, 'sawtooth', 0.12);
  }

  private sfxMilestone(): void {
    this.playTone(660, 660, 0.07, 'sine', 0.09);
    this.playTone(880, 880, 0.07, 'sine', 0.09, 0.07);
    this.playTone(1100, 1100, 0.1, 'sine', 0.07, 0.14);
  }

  ngAfterViewInit(): void {
    this.muted = localStorage.getItem('codeRunnerMuted') === '1';
    const saved = localStorage.getItem('codeRunnerDifficulty') as Difficulty | null;
    if (saved && this.difficulties.includes(saved)) {
      this.difficulty = saved;
    }
    this.loadHighScore();
    this.setupCanvas();
    this.groundY = this.canvasHeight - 40;
    this.player.y = this.groundY - this.player.height;
    this.initGroundDashes();
    this.drawFrame();

    this.observer = new IntersectionObserver(
      (entries) => {
        this.isVisible = entries[0].isIntersecting;
      },
      { threshold: 0.2 }
    );
    this.observer.observe(this.canvasRef.nativeElement);
  }

  ngOnDestroy(): void {
    cancelAnimationFrame(this.animationId);
    this.observer?.disconnect();
  }

  @HostListener('window:resize')
  onResize(): void {
    if (!this.canvasRef) return;
    this.setupCanvas();
    this.groundY = this.canvasHeight - 40;
    if (this.gameState === 'idle') {
      this.player.y = this.groundY - this.player.height;
      this.drawFrame();
    }
  }

  @HostListener('window:keydown', ['$event'])
  onKeyDown(event: KeyboardEvent): void {
    if (
      (event.code === 'Space' || event.code === 'ArrowUp') &&
      this.isVisible
    ) {
      event.preventDefault();
      this.handleInput();
    }
  }

  onCanvasClick(): void {
    this.handleInput();
  }

  onTouch(event: TouchEvent): void {
    event.preventDefault();
    this.handleInput();
  }

  private setupCanvas(): void {
    const canvas = this.canvasRef.nativeElement;
    const container = this.containerRef.nativeElement;
    const dpr = window.devicePixelRatio || 1;

    this.canvasWidth = container.clientWidth;
    this.canvasHeight = window.innerWidth <= 576 ? 200 : CANVAS_HEIGHT;

    canvas.width = this.canvasWidth * dpr;
    canvas.height = this.canvasHeight * dpr;
    canvas.style.width = this.canvasWidth + 'px';
    canvas.style.height = this.canvasHeight + 'px';

    this.ctx = canvas.getContext('2d')!;
    this.ctx.scale(dpr, dpr);
  }

  private handleInput(): void {
    this.initAudio();
    if (this.audioCtx?.state === 'suspended') {
      this.audioCtx.resume();
    }
    if (this.gameState === 'idle') {
      this.startGame();
    } else if (this.gameState === 'running') {
      this.jump();
    } else if (this.gameState === 'gameover') {
      this.startGame();
    }
  }

  private startGame(): void {
    const c = this.cfg;
    this.gameState = 'running';
    this.speed = c.baseSpeed;
    this.frameCount = 0;
    this.score = 0;
    this.obstacles = [];
    this.collectibles = [];
    this.particles = [];
    this.obstacleTimer = 0;
    this.collectibleTimer = 0;
    this.obstacleInterval = c.obstacleIntervalInit;
    this.collectibleInterval = c.collectibleInterval;
    this.player.y = this.groundY - this.player.height;
    this.player.vy = 0;
    this.player.grounded = true;
    this.lastMilestone = 0;
    this.initGroundDashes();
    this.gameLoop();
  }

  private jump(): void {
    if (this.player.grounded) {
      this.player.vy = this.cfg.jumpForce;
      this.player.grounded = false;
      this.sfxJump();
    }
  }

  private gameLoop(): void {
    if (this.gameState !== 'running') return;
    this.update();
    this.drawFrame();
    this.animationId = requestAnimationFrame(() => this.gameLoop());
  }

  // --- Update Logic ---

  private update(): void {
    this.frameCount++;
    const c = this.cfg;

    if (this.speed < c.maxSpeed) {
      this.speed += c.speedIncrement;
    }

    this.score = Math.floor(this.frameCount / 5);
    this.updatePlayer();
    this.spawnEntities();
    this.moveEntities();
    this.updateParticles();
    this.moveGroundDashes();
    this.checkCollisions();
  }

  private updatePlayer(): void {
    this.player.vy += this.cfg.gravity;
    this.player.y += this.player.vy;

    if (this.player.y >= this.groundY - this.player.height) {
      this.player.y = this.groundY - this.player.height;
      this.player.vy = 0;
      this.player.grounded = true;
    }

    if (this.player.grounded) {
      this.player.frame = Math.floor(this.frameCount / 8) % 2;
    }
  }

  private spawnEntities(): void {
    const c = this.cfg;
    this.obstacleTimer++;
    if (this.obstacleTimer >= this.obstacleInterval) {
      this.spawnObstacle();
      if (this.speed > c.clusterSpeedThreshold && Math.random() < c.clusterChance) {
        this.spawnObstacle(60 + Math.random() * 40);
      }
      this.obstacleTimer = 0;
      this.obstacleInterval = Math.max(
        c.obstacleIntervalMin,
        c.obstacleIntervalInit - this.speed * c.obstacleSpawnFactor + Math.random() * 40
      );
    }

    this.collectibleTimer++;
    if (this.collectibleTimer >= this.collectibleInterval) {
      this.spawnCollectible();
      this.collectibleTimer = 0;
      this.collectibleInterval = c.collectibleInterval * 0.8 + Math.random() * c.collectibleInterval * 0.6;
    }
  }

  private moveEntities(): void {
    for (let i = this.obstacles.length - 1; i >= 0; i--) {
      this.obstacles[i].x -= this.speed;
      if (this.obstacles[i].x + this.obstacles[i].width < 0) {
        this.obstacles.splice(i, 1);
      }
    }
    for (let i = this.collectibles.length - 1; i >= 0; i--) {
      this.collectibles[i].x -= this.speed;
      if (this.collectibles[i].x + this.collectibles[i].radius < 0) {
        this.collectibles.splice(i, 1);
      }
    }
  }

  private updateParticles(): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.05;
      p.life -= 0.025;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
      }
    }
  }

  private moveGroundDashes(): void {
    for (const dash of this.groundDashes) {
      dash.x -= this.speed;
      if (dash.x + dash.width < 0) {
        dash.x = this.canvasWidth + Math.random() * 20;
        dash.width = 10 + Math.random() * 30;
      }
    }
  }

  private checkCollisions(): void {
    const px = this.player.x + 5;
    const py = this.player.y + 4;
    const pw = this.player.width - 10;
    const ph = this.player.height - 6;

    for (const obs of this.obstacles) {
      if (this.rectOverlap(px, py, pw, ph, obs.x + 3, obs.y + 3, obs.width - 6, obs.height - 6)) {
        this.gameOver();
        return;
      }
    }

    for (let i = this.collectibles.length - 1; i >= 0; i--) {
      const col = this.collectibles[i];
      const cx = this.player.x + this.player.width / 2;
      const cy = this.player.y + this.player.height / 2;
      const dist = Math.hypot(cx - col.x, cy - col.y);

      if (dist < col.radius + 16) {
        this.score += 10;
        this.emitParticles(col.x, col.y, COLORS.collectible, 8);
        this.collectibles.splice(i, 1);
        this.sfxCollect();
      }
    }

    // Milestone sound every 100 points
    const milestone = Math.floor(this.score / 100);
    if (milestone > this.lastMilestone) {
      this.lastMilestone = milestone;
      this.sfxMilestone();
    }
  }

  private spawnObstacle(extraOffset = 0): void {
    const t =
      OBSTACLE_TEMPLATES[Math.floor(Math.random() * OBSTACLE_TEMPLATES.length)];
    this.obstacles.push({
      x: this.canvasWidth + Math.random() * 40 + extraOffset,
      y: this.groundY - t.height,
      width: t.width,
      height: t.height,
      type: t.type,
      label: t.label,
    });
  }

  private spawnCollectible(): void {
    const h = 40 + Math.random() * 70;
    this.collectibles.push({
      x: this.canvasWidth + Math.random() * 60,
      y: this.groundY - h,
      radius: 8,
    });
  }

  private emitParticles(
    x: number,
    y: number,
    color: string,
    count: number
  ): void {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 5,
        vy: (Math.random() - 1) * 4,
        life: 1,
        color,
        size: 2 + Math.random() * 3,
      });
    }
  }

  private rectOverlap(
    ax: number, ay: number, aw: number, ah: number,
    bx: number, by: number, bw: number, bh: number
  ): boolean {
    return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
  }

  private gameOver(): void {
    this.gameState = 'gameover';
    cancelAnimationFrame(this.animationId);
    this.sfxHit();

    if (this.score > this.highScore) {
      this.highScore = this.score;
      localStorage.setItem(
        `codeRunnerHighScore_${this.difficulty}`,
        this.highScore.toString()
      );
    }

    this.emitParticles(
      this.player.x + this.player.width / 2,
      this.player.y + this.player.height / 2,
      COLORS.obstacle,
      12
    );
    this.drawFrame();
  }

  // --- Drawing ---

  private drawFrame(): void {
    const ctx = this.ctx;
    if (!ctx) return;

    ctx.fillStyle = COLORS.bg;
    ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);

    this.drawGrid();
    this.drawGround();

    for (const obs of this.obstacles) this.drawObstacle(obs);
    for (const col of this.collectibles) this.drawCollectible(col);

    this.drawParticles();
    this.drawPlayer();

    if (this.gameState === 'running') {
      this.drawHUD();
    } else if (this.gameState === 'idle') {
      this.drawIdleOverlay();
    } else {
      this.drawGameOverOverlay();
    }
  }

  private drawGrid(): void {
    const ctx = this.ctx;
    ctx.strokeStyle = 'rgba(48, 54, 61, 0.25)';
    ctx.lineWidth = 0.5;

    const size = 40;
    const ox =
      this.gameState === 'running' ? -(this.frameCount * 0.5) % size : 0;

    for (let x = ox; x < this.canvasWidth; x += size) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, this.canvasHeight);
      ctx.stroke();
    }
    for (let y = 0; y < this.canvasHeight; y += size) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(this.canvasWidth, y);
      ctx.stroke();
    }
  }

  private drawGround(): void {
    const ctx = this.ctx;
    ctx.strokeStyle = COLORS.groundLine;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, this.groundY);
    ctx.lineTo(this.canvasWidth, this.groundY);
    ctx.stroke();

    ctx.strokeStyle = COLORS.ground;
    ctx.lineWidth = 1;
    for (const d of this.groundDashes) {
      ctx.beginPath();
      ctx.moveTo(d.x, this.groundY + 12);
      ctx.lineTo(d.x + d.width, this.groundY + 12);
      ctx.stroke();
    }
  }

  private initGroundDashes(): void {
    this.groundDashes = [];
    for (let x = 0; x < this.canvasWidth; x += 50) {
      this.groundDashes.push({
        x: x + Math.random() * 30,
        width: 10 + Math.random() * 30,
      });
    }
  }

  private drawPlayer(): void {
    const ctx = this.ctx;
    const p = this.player;

    ctx.save();

    // Shadow on ground
    ctx.fillStyle = 'rgba(88, 166, 255, 0.08)';
    ctx.beginPath();
    ctx.ellipse(
      p.x + p.width / 2,
      this.groundY + 2,
      p.width / 2 + 3,
      3,
      0,
      0,
      Math.PI * 2
    );
    ctx.fill();

    // Head
    const headSize = 14;
    const headX = p.x + (p.width - headSize) / 2;
    const headY = p.y;

    ctx.fillStyle = COLORS.playerLight;
    ctx.fillRect(headX, headY, headSize, headSize);

    // Glasses frames
    ctx.fillStyle = '#1a1e24';
    ctx.fillRect(headX + 1, headY + 4, 5, 4);
    ctx.fillRect(headX + 8, headY + 4, 5, 4);
    // Lens glow
    ctx.fillStyle = 'rgba(121, 192, 255, 0.7)';
    ctx.fillRect(headX + 2, headY + 5, 3, 2);
    ctx.fillRect(headX + 9, headY + 5, 3, 2);
    // Bridge
    ctx.fillStyle = '#1a1e24';
    ctx.fillRect(headX + 6, headY + 5, 2, 1);

    // Body
    const bodyX = p.x + 4;
    const bodyY = p.y + headSize;
    const bodyW = p.width - 8;
    const bodyH = p.height - headSize - 8;
    ctx.fillStyle = COLORS.player;
    ctx.fillRect(bodyX, bodyY, bodyW, bodyH);

    // Code symbol on body
    ctx.fillStyle = 'rgba(13, 17, 23, 0.4)';
    ctx.font = "bold 8px 'JetBrains Mono', monospace";
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('</>', bodyX + bodyW / 2, bodyY + bodyH / 2);

    // Legs
    const legW = 6;
    const legH = 8;
    const legY = bodyY + bodyH;
    ctx.fillStyle = COLORS.playerDark;

    if (this.player.grounded && this.gameState === 'running') {
      const shift = p.frame === 0 ? 3 : -1;
      ctx.fillRect(bodyX + 1, legY, legW, legH + shift);
      ctx.fillRect(bodyX + bodyW - legW - 1, legY, legW, legH - shift);
    } else {
      ctx.fillRect(bodyX + 1, legY, legW, legH);
      ctx.fillRect(bodyX + bodyW - legW - 1, legY, legH, legH);
    }

    ctx.restore();
  }

  private drawObstacle(obs: Obstacle): void {
    const ctx = this.ctx;
    ctx.save();

    if (obs.type === 'bug') {
      const cx = obs.x + obs.width / 2;
      const cy = obs.y + obs.height / 2;
      const rx = obs.width / 2 - 2;
      const ry = obs.height / 2 - 2;

      // Body
      ctx.fillStyle = COLORS.obstacle;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();

      // Legs
      ctx.strokeStyle = COLORS.obstacleDark;
      ctx.lineWidth = 1.5;
      for (let i = -1; i <= 1; i++) {
        const ly = cy + i * (ry * 0.5);
        ctx.beginPath();
        ctx.moveTo(cx - rx, ly);
        ctx.lineTo(cx - rx - 5, ly - 4);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(cx + rx, ly);
        ctx.lineTo(cx + rx + 5, ly - 4);
        ctx.stroke();
      }

      // Antennae
      ctx.beginPath();
      ctx.moveTo(cx - 3, cy - ry);
      ctx.lineTo(cx - 7, cy - ry - 7);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 3, cy - ry);
      ctx.lineTo(cx + 7, cy - ry - 7);
      ctx.stroke();

      // Eyes
      ctx.fillStyle = '#fff';
      ctx.fillRect(cx - 5, cy - 3, 3, 3);
      ctx.fillRect(cx + 2, cy - 3, 3, 3);
    } else if (obs.type === 'tall') {
      // Tall pillar obstacle
      ctx.fillStyle = COLORS.obstacleDark;
      ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
      ctx.fillStyle = COLORS.obstacle;
      ctx.fillRect(obs.x + 1, obs.y + 1, obs.width - 2, obs.height - 2);

      // Danger stripes
      ctx.strokeStyle = COLORS.obstacleDark;
      ctx.lineWidth = 2;
      for (let sy = obs.y + 6; sy < obs.y + obs.height - 4; sy += 8) {
        ctx.beginPath();
        ctx.moveTo(obs.x + 3, sy);
        ctx.lineTo(obs.x + obs.width - 3, sy);
        ctx.stroke();
      }

      ctx.fillStyle = '#fff';
      ctx.font = "bold 9px 'JetBrains Mono', monospace";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(obs.label, obs.x + obs.width / 2, obs.y + obs.height / 2);
    } else {
      // Error block
      ctx.fillStyle = COLORS.obstacleDark;
      ctx.fillRect(obs.x, obs.y, obs.width, obs.height);
      ctx.fillStyle = COLORS.obstacle;
      ctx.fillRect(obs.x + 1, obs.y + 1, obs.width - 2, obs.height - 2);

      ctx.fillStyle = '#fff';
      ctx.font = "bold 10px 'JetBrains Mono', monospace";
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(obs.label, obs.x + obs.width / 2, obs.y + obs.height / 2);
    }

    ctx.restore();
  }

  private drawCollectible(col: Collectible): void {
    const ctx = this.ctx;
    ctx.save();

    const bob = Math.sin(this.frameCount * 0.08 + col.x * 0.05) * 3;
    const cy = col.y + bob;

    // Glow
    ctx.shadowColor = COLORS.collectible;
    ctx.shadowBlur = 12;

    // Outer ring
    ctx.fillStyle = COLORS.collectible;
    ctx.beginPath();
    ctx.arc(col.x, cy, col.radius, 0, Math.PI * 2);
    ctx.fill();

    // Inner
    ctx.shadowBlur = 0;
    ctx.fillStyle = COLORS.collectibleDark;
    ctx.beginPath();
    ctx.arc(col.x, cy, col.radius - 3, 0, Math.PI * 2);
    ctx.fill();

    // Dot
    ctx.fillStyle = COLORS.collectible;
    ctx.beginPath();
    ctx.arc(col.x, cy, 2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawParticles(): void {
    const ctx = this.ctx;
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  private drawHUD(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.font = "13px 'JetBrains Mono', monospace";
    ctx.textAlign = 'right';
    ctx.textBaseline = 'top';

    ctx.fillStyle = COLORS.text;
    ctx.fillText(`Score: ${this.score}`, this.canvasWidth - 16, 14);

    ctx.fillStyle = COLORS.textMuted;
    ctx.fillText(`Best: ${this.highScore}`, this.canvasWidth - 16, 32);

    ctx.textAlign = 'left';
    ctx.fillStyle = COLORS.purple;
    ctx.font = "11px 'JetBrains Mono', monospace";
    ctx.fillText(this.cfg.label, 16, 16);
    ctx.restore();
  }

  private drawIdleOverlay(): void {
    const ctx = this.ctx;
    ctx.save();

    ctx.fillStyle = 'rgba(13, 17, 23, 0.55)';
    ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    ctx.font = '36px serif';
    ctx.fillStyle = COLORS.text;
    ctx.fillText('🎮', this.canvasWidth / 2, this.canvasHeight / 2 - 30);

    ctx.font = "11px 'JetBrains Mono', monospace";
    ctx.fillStyle = COLORS.purple;
    ctx.fillText(
      `[ ${this.cfg.label.toUpperCase()} ]`,
      this.canvasWidth / 2,
      this.canvasHeight / 2 + 4
    );

    ctx.font = "13px 'JetBrains Mono', monospace";
    ctx.fillStyle = COLORS.textMuted;
    ctx.fillText(
      'Press Space or Tap to Start',
      this.canvasWidth / 2,
      this.canvasHeight / 2 + 26
    );

    ctx.restore();
  }

  private drawGameOverOverlay(): void {
    const ctx = this.ctx;
    ctx.save();

    ctx.fillStyle = 'rgba(13, 17, 23, 0.7)';
    ctx.fillRect(0, 0, this.canvasWidth, this.canvasHeight);

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const centerY = this.canvasHeight / 2;

    ctx.font = "bold 22px 'JetBrains Mono', monospace";
    ctx.fillStyle = COLORS.obstacle;
    ctx.fillText('GAME OVER', this.canvasWidth / 2, centerY - 32);

    ctx.font = "15px 'JetBrains Mono', monospace";
    ctx.fillStyle = COLORS.text;
    ctx.fillText(`Score: ${this.score}`, this.canvasWidth / 2, centerY + 2);

    ctx.fillStyle = COLORS.collectible;
    ctx.fillText(`Best: ${this.highScore}`, this.canvasWidth / 2, centerY + 26);

    ctx.font = "11px 'JetBrains Mono', monospace";
    ctx.fillStyle = COLORS.textMuted;
    ctx.fillText(
      'Press Space or Tap to Restart',
      this.canvasWidth / 2,
      centerY + 56
    );

    ctx.restore();
  }
}
