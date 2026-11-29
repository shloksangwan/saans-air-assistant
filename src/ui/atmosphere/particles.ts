/**
 * Drifting particulate matter on a canvas. Density, colour and speed follow the air.
 *
 * Efficiency: particles live in one Float32Array, the loop pauses when the canvas is
 * off-screen or the tab is hidden, and the pixel ratio is capped at 2. With reduced
 * motion the field is drawn once, still showing how dense the air is, and never animates.
 */

const FIELDS = 6; // x, y, radius, alpha, phase, depth
const MAX_PARTICLES = 700;

export interface ParticleSettings {
  /** Particles per 10,000 css px². */
  density: number;
  /** Drift speed in css px per second. */
  speed: number;
  /** "r g b" */
  color: string;
}

export class ParticleField {
  private particles = new Float32Array(0);
  private count = 0;
  private settings: ParticleSettings = { density: 0, speed: 10, color: '255 255 255' };
  private frame = 0;
  private lastTime = 0;
  private visible = true;
  private width = 0;
  private height = 0;
  private inhaleUntil = 0;
  private readonly context: CanvasRenderingContext2D | null;
  private readonly resizeObserver: ResizeObserver;
  private readonly intersectionObserver: IntersectionObserver;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly reducedMotion: () => boolean,
  ) {
    this.context = canvas.getContext('2d');
    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(canvas);
    this.intersectionObserver = new IntersectionObserver(([entry]) => {
      this.visible = entry?.isIntersecting ?? true;
      this.schedule();
    });
    this.intersectionObserver.observe(canvas);
    document.addEventListener('visibilitychange', () => this.schedule());
  }

  update(settings: ParticleSettings): void {
    this.settings = settings;
    this.populate();
    this.schedule();
  }

  /** Pulls the particles toward the bottom centre for `durationMs`, like a breath in. */
  inhale(durationMs: number): void {
    this.inhaleUntil = performance.now() + durationMs;
    this.schedule();
  }

  private resize(): void {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = this.canvas.getBoundingClientRect();
    if (width === 0 || height === 0) return;
    this.width = width;
    this.height = height;
    this.canvas.width = Math.round(width * ratio);
    this.canvas.height = Math.round(height * ratio);
    this.context?.setTransform(ratio, 0, 0, ratio, 0, 0);
    this.populate();
    this.schedule();
  }

  private populate(): void {
    const target = Math.min(
      MAX_PARTICLES,
      Math.round(((this.width * this.height) / 10_000) * this.settings.density),
    );
    const next = new Float32Array(target * FIELDS);
    next.set(this.particles.subarray(0, Math.min(this.particles.length, next.length)));
    for (let i = this.count; i < target; i += 1) this.spawn(next, i);
    this.particles = next;
    this.count = target;
  }

  private spawn(buffer: Float32Array, i: number, atEdge = false): void {
    const o = i * FIELDS;
    const depth = Math.random();
    buffer[o] = atEdge ? -4 : Math.random() * this.width;
    buffer[o + 1] = Math.random() * this.height;
    buffer[o + 2] = 0.5 + depth * 1.9;
    buffer[o + 3] = 0.15 + depth * 0.55;
    buffer[o + 4] = Math.random() * Math.PI * 2;
    buffer[o + 5] = depth;
  }

  private schedule(): void {
    if (this.frame) cancelAnimationFrame(this.frame);
    this.frame = 0;
    if (this.reducedMotion()) {
      this.draw();
      return;
    }
    if (!this.visible || document.hidden || this.count === 0) {
      this.draw();
      return;
    }
    this.lastTime = performance.now();
    this.frame = requestAnimationFrame((time) => this.tick(time));
  }

  private tick(time: number): void {
    const dt = Math.min(0.05, (time - this.lastTime) / 1000);
    this.lastTime = time;
    this.step(dt, time);
    this.draw();
    this.frame = requestAnimationFrame((next) => this.tick(next));
  }

  /** Reads one field of one particle (the buffer is always sized to `count`). */
  private field(index: number): number {
    return this.particles[index] ?? 0;
  }

  private step(dt: number, time: number): void {
    const { speed } = this.settings;
    const inhaling = time < this.inhaleUntil;
    const targetX = this.width / 2;
    const targetY = this.height * 0.92;
    for (let i = 0; i < this.count; i += 1) {
      const o = i * FIELDS;
      const depth = this.field(o + 5);
      const phase = this.field(o + 4) + dt * (0.6 + depth);
      this.particles[o + 4] = phase;
      let x = this.field(o);
      let y = this.field(o + 1);
      if (inhaling) {
        x += (targetX - x) * dt * 1.6;
        y += (targetY - y) * dt * 1.6;
        if (Math.hypot(targetX - x, targetY - y) < 6) {
          this.spawn(this.particles, i);
          continue;
        }
      } else {
        x += (speed * (0.4 + depth) + Math.sin(phase) * 4) * dt;
        y += Math.cos(phase * 0.7) * 3 * dt - speed * 0.08 * dt;
      }
      if (x > this.width + 4) x = -4;
      if (y < -4) y = this.height + 4;
      if (y > this.height + 4) y = -4;
      this.particles[o] = x;
      this.particles[o + 1] = y;
    }
  }

  private draw(): void {
    const ctx = this.context;
    if (!ctx) return;
    ctx.clearRect(0, 0, this.width, this.height);
    ctx.fillStyle = `rgb(${this.settings.color})`;
    for (let i = 0; i < this.count; i += 1) {
      const o = i * FIELDS;
      ctx.globalAlpha = this.field(o + 3);
      ctx.beginPath();
      ctx.arc(this.field(o), this.field(o + 1), this.field(o + 2), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}
