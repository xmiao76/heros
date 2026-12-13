import Phaser from "phaser";
import { DuelSim, EMPTY_INPUT, Fighter, InputFrame, SimEvent, mulberry32 } from "../combat/sim";
import { LuBuAI } from "../combat/ai";
import { AudioEngine } from "../audio";
import { RecordStore } from "../storage";
import { poseTransform, resolveFrame, type VideoActions } from "./animation";

const W = 1280;
const H = 720;
const STEP_MS = 1000 / 60;

function formatTime(ticks: number): string {
  const s = Math.floor(ticks / 60);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

interface FighterView {
  sprite: Phaser.GameObjects.Image;
  shadow: Phaser.GameObjects.Image;
  pivots: Record<string, { x: number; y: number }>;
  videoActions: VideoActions;
  canonicalH: number;
  baseScale: number;
  nativeFacing: 1 | -1;
  lastPose: string;
  flashUntil: number;
}

export class DuelScene extends Phaser.Scene {
  sim!: DuelSim;
  ai = new LuBuAI();
  aiEnabled = true;
  audio = new AudioEngine();
  records = new RecordStore();
  paused = false;
  private acc = 0;
  private views!: Record<"guan" | "lu", FighterView>;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private pendingJ = false;
  private pendingK = false;
  private pendingDash: -1 | 0 | 1 = 0;
  private lastTap = { dir: 0, at: 0 };
  private dust!: Phaser.GameObjects.Particles.ParticleEmitter;
  private guanBar!: Phaser.GameObjects.Rectangle;
  private luBar!: Phaser.GameObjects.Rectangle;
  private timerText!: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private phaseText!: Phaser.GameObjects.Text;
  private muteText!: Phaser.GameObjects.Text;
  private bannerText!: Phaser.GameObjects.Text;
  private readyOverlay!: Phaser.GameObjects.Container;
  private pauseOverlay!: Phaser.GameObjects.Container;
  private resultOverlay!: Phaser.GameObjects.Container;
  private resultTitle!: Phaser.GameObjects.Text;
  private resultDetail!: Phaser.GameObjects.Text;
  private resultAtMs = 0;
  private resultShown = false;
  private finishedRecorded = false;

  constructor() { super("duel"); }

  preload(): void {
    this.load.image("clearing", "assets/clearing.webp");
    this.load.atlas("guan", "assets/guan.webp", "assets/guan.json");
    this.load.atlas("lu", "assets/lu.webp", "assets/lu.json");
    this.load.json("guan-pivots", "assets/guan.json");
    this.load.json("lu-pivots", "assets/lu.json");
  }

  create(): void {
    const params = new URLSearchParams(window.location.search);
    const seed = Number(params.get("seed") ?? "");
    this.sim = new DuelSim(Number.isFinite(seed) && seed > 0 ? mulberry32(seed) : Math.random);
    this.sim.resetToReady();
    this.audio.setMuted(this.records.get().muted);
    this.audio.muted = this.records.get().muted;

    this.add.image(W / 2, H / 2, "clearing").setDisplaySize(W, H).setDepth(0);

    const g = this.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xd8c39a, 1);
    g.fillCircle(8, 8, 8);
    g.generateTexture("dust", 16, 16);
    g.clear();
    g.fillStyle(0x000000, 1);
    g.fillEllipse(50, 10, 100, 20);
    g.generateTexture("shadow", 100, 20);
    g.destroy();

    this.dust = this.add.particles(0, 0, "dust", {
      emitting: false, speed: { min: 12, max: 60 }, lifespan: { min: 260, max: 620 },
      scale: { start: 0.7, end: 2.1 }, alpha: { start: 0.34, end: 0 },
      gravityY: -18,
    }).setDepth(4);
    // Slow ambient dust drifting through the light.
    this.add.particles(0, 0, "dust", {
      x: { min: 0, max: W }, y: { min: 240, max: 620 }, emitting: true, frequency: 700,
      speed: { min: 4, max: 14 }, lifespan: 4200, scale: { start: 0.35, end: 0.8 },
      alpha: { start: 0.10, end: 0 },
    }).setDepth(3);

    this.views = {
      guan: this.makeView("guan", 1, 298),
      lu: this.makeView("lu", -1, 338),
    };
    this.buildHud();
    this.buildOverlays();
    this.setupInput();
    this.syncViews(0);
    this.refreshHud();

    // Test/debug hook, only exposed when explicitly requested (?seed= or
    // ?debug=1, as used by the browser tests); normal play has no handle
    // through which the simulation can be edited from the console.
    if (params.has("seed") || params.has("debug")) {
      const w = window as unknown as { __duel?: unknown };
      w.__duel = {
        sim: this.sim, ai: this.ai, scene: this, records: this.records,
        start: () => this.startFight(),
        retry: () => this.startFight(),
        setAiEnabled: (v: boolean) => { this.aiEnabled = v; },
      };
    }
  }

  private makeView(id: "guan" | "lu", nativeFacing: 1 | -1, displayH: number): FighterView {
    const data = this.cache.json.get(`${id}-pivots`) as {
      frames: Record<string, { pivot: { x: number; y: number }; frame: { h: number } }>;
      meta?: { bodyHeightPx?: number; videoActions?: VideoActions };
    };
    const pivots: Record<string, { x: number; y: number }> = {};
    for (const [name, fr] of Object.entries(data.frames)) pivots[name] = fr.pivot;
    // Scale by measured body height, not the idle frame height (a raised
    // polearm extends the frame well above the head).
    const canonicalH = data.meta?.bodyHeightPx ?? data.frames["idle"].frame.h;
    const shadow = this.add.image(0, 0, "shadow").setAlpha(0.34).setDepth(5);
    const sprite = this.add.image(0, 0, id, "idle");
    return {
      sprite, shadow, pivots, videoActions: data.meta?.videoActions ?? {}, canonicalH,
      baseScale: displayH / canonicalH, nativeFacing, lastPose: "", flashUntil: 0,
    };
  }

  private buildHud(): void {
    const barY = 34, barH = 18, barW = 470;
    const label = (x: number, text: string, alignRight = false) =>
      this.add.text(x, 10, text, {
        fontFamily: "Georgia, 'Times New Roman', serif", fontSize: "17px", color: "#f2e7c9",
        stroke: "#000000", strokeThickness: 3,
      }).setOrigin(alignRight ? 1 : 0, 0).setDepth(40);
    label(30, "GUAN YU");
    label(W - 30, "LÜ BU", true);
    const frame = (x: number) => this.add.rectangle(x, barY, barW, barH, 0x171310, 0.78)
      .setOrigin(0, 0).setDepth(39).setStrokeStyle(1, 0xcbb37a, 0.55);
    frame(30);
    frame(W - 30 - barW);
    this.guanBar = this.add.rectangle(31, barY + 1, barW - 2, barH - 2, 0x4d8f57)
      .setOrigin(0, 0).setDepth(40);
    this.luBar = this.add.rectangle(W - 31, barY + 1, barW - 2, barH - 2, 0xa12722)
      .setOrigin(1, 0).setDepth(40);
    // Lü Bu phase thresholds on his bar (60% and 30% remaining HP).
    for (const p of [0.6, 0.3]) {
      const x = W - 30 - barW * p;
      this.add.rectangle(x, barY - 3, 2, barH + 6, 0xf2e7c9).setDepth(41);
      this.add.text(x, barY + barH + 4, `${Math.round(p * 100)}%`, {
        fontFamily: "Georgia, serif", fontSize: "10px", color: "#e8ddba",
        stroke: "#000000", strokeThickness: 2,
      }).setOrigin(0.5, 0).setDepth(41);
    }
    this.phaseText = this.add.text(W - 30, barY + barH + 4, "", {
      fontFamily: "Georgia, serif", fontSize: "12px", color: "#f0b09a",
      stroke: "#000000", strokeThickness: 2,
    }).setOrigin(1, 0).setDepth(41);
    this.timerText = this.add.text(W / 2, 12, "0:00", {
      fontFamily: "Georgia, serif", fontSize: "24px", color: "#f2e7c9",
      stroke: "#000000", strokeThickness: 4,
    }).setOrigin(0.5, 0).setDepth(41);
    this.comboText = this.add.text(W - 36, 120, "", {
      fontFamily: "Georgia, serif", fontSize: "30px", color: "#ffd97a",
      stroke: "#000000", strokeThickness: 4, align: "right",
    }).setOrigin(1, 0).setDepth(41);
    this.muteText = this.add.text(W - 16, H - 26, "", {
      fontFamily: "Georgia, serif", fontSize: "13px", color: "#d9cfb0",
      stroke: "#000000", strokeThickness: 2,
    }).setOrigin(1, 0).setDepth(41);
    this.bannerText = this.add.text(W / 2, 96, "", {
      fontFamily: "Georgia, serif", fontSize: "26px", color: "#f2e7c9",
      stroke: "#000000", strokeThickness: 5,
    }).setOrigin(0.5, 0).setDepth(42).setAlpha(0);
  }

  private overlayPanel(alpha: number): Phaser.GameObjects.Container {
    const bg = this.add.rectangle(W / 2, H / 2, W, H, 0x0b0906, alpha).setDepth(0);
    return this.add.container(0, 0, [bg]).setDepth(60);
  }

  private text(x: number, y: number, s: string, size: number, color = "#f2e7c9", align = "center"): Phaser.GameObjects.Text {
    return this.add.text(x, y, s, {
      fontFamily: "Georgia, 'Times New Roman', serif", fontSize: `${size}px`, color,
      align, stroke: "#000000", strokeThickness: size > 24 ? 5 : 3, lineSpacing: 6,
    }).setOrigin(0.5, 0);
  }

  private controlsText(): string {
    return [
      "Move: WASD / Arrows (horizontal movement sets facing)",
      "Double-tap ◀ ▶: Dash — J during dash: Shoulder Rush",
      "J: Strike (chain up to 4 confirmed hits)    K: Jump, then J: Jump Kick",
      "J + K: Dragon Burst (a hit costs 5 HP, never below 1)",
      "Enter: Start / Resume / Retry    P or Esc: Pause    M: Sound",
    ].join("\n");
  }

  private buildOverlays(): void {
    const rec = this.records.get();
    const recLine = rec.fastestVictoryTicks !== null || rec.longestCombo > 0
      ? `Fastest victory ${rec.fastestVictoryTicks ? formatTime(rec.fastestVictoryTicks) : "—"}   ·   Longest combo ${rec.longestCombo}`
      : "";
    this.readyOverlay = this.overlayPanel(0.34);
    this.readyOverlay.add([
      this.text(W / 2, 108, "DUEL ON HUARONG ROAD", 44),
      this.text(W / 2, 166, "Guan Yu and his Green Dragon blade face Lü Bu and his sky-piercer halberd.", 19, "#d9cfb0"),
      this.text(W / 2, 470, this.controlsText(), 16, "#e6dcc0"),
      this.text(W / 2, 616, "Press Enter to fight", 26, "#ffd97a"),
      this.text(W / 2, 656, recLine, 14, "#b9ac8a"),
    ]);

    this.pauseOverlay = this.overlayPanel(0.62);
    this.pauseOverlay.add([
      this.text(W / 2, 190, "PAUSED", 38),
      this.text(W / 2, 268, this.controlsText(), 17, "#e6dcc0"),
      this.text(W / 2, 430, "Enter / P / Esc: Resume        R: Restart duel        M: Sound on/off", 18, "#ffd97a"),
    ]);
    this.pauseOverlay.setVisible(false);

    this.resultOverlay = this.overlayPanel(0.45);
    this.resultTitle = this.text(W / 2, 200, "", 52);
    this.resultDetail = this.text(W / 2, 292, "", 20, "#e6dcc0");
    this.resultOverlay.add([
      this.resultTitle, this.resultDetail,
      this.text(W / 2, 430, "Enter to retry", 24, "#ffd97a"),
    ]);
    this.resultOverlay.setVisible(false);
  }

  private setupInput(): void {
    const kb = this.input.keyboard!;
    this.keys = kb.addKeys("W,A,S,D,UP,DOWN,LEFT,RIGHT,J,K") as Record<string, Phaser.Input.Keyboard.Key>;
    kb.on("keydown-J", () => { this.pendingJ = true; });
    kb.on("keydown-K", () => { this.pendingK = true; });
    const tap = (dir: -1 | 1) => () => {
      const now = performance.now();
      if (this.lastTap.dir === dir && now - this.lastTap.at < 270) this.pendingDash = dir;
      this.lastTap = { dir, at: now };
    };
    kb.on("keydown-A", tap(-1));
    kb.on("keydown-LEFT", tap(-1));
    kb.on("keydown-D", tap(1));
    kb.on("keydown-RIGHT", tap(1));

    kb.on("keydown-ENTER", () => this.onEnter());
    kb.on("keydown-P", () => this.togglePause());
    kb.on("keydown-ESC", () => this.togglePause());
    kb.on("keydown-M", () => this.toggleMute());
    kb.on("keydown-R", () => { if (this.paused) this.startFight(); });

    this.game.events.on(Phaser.Core.Events.BLUR, () => this.focusLost());
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) this.focusLost();
    });
  }

  private focusLost(): void {
    this.pendingJ = this.pendingK = false;
    this.pendingDash = 0;
    this.lastTap = { dir: 0, at: 0 };
    this.input.keyboard?.resetKeys();
    if (this.sim.state === "fighting" && !this.paused) this.setPaused(true);
  }

  private onEnter(): void {
    this.audio.unlock();
    if (this.paused) { this.setPaused(false); return; }
    if (this.sim.state === "ready") this.startFight();
    else if (this.sim.state === "finished") this.startFight();
  }

  private togglePause(): void {
    if (this.sim.state !== "fighting") return;
    this.setPaused(!this.paused);
  }

  private setPaused(p: boolean): void {
    this.paused = p;
    this.pauseOverlay.setVisible(p);
    this.pendingJ = this.pendingK = false;
    this.pendingDash = 0;
    this.lastTap = { dir: 0, at: 0 };
    this.input.keyboard?.resetKeys();
    if (p) this.audio.stopMusic();
    else if (this.sim.state === "fighting") this.audio.startMusic();
  }

  private toggleMute(): void {
    const m = !this.records.get().muted;
    this.records.setMuted(m);
    this.audio.setMuted(m);
    this.refreshHud();
  }

  startFight(): void {
    this.audio.unlock();
    this.sim.start();
    this.ai.reset();
    this.aiEnabled = true;
    this.paused = false;
    this.acc = 0;
    this.finishedRecorded = false;
    this.resultShown = false;
    this.resultAtMs = 0;
    this.readyOverlay.setVisible(false);
    this.pauseOverlay.setVisible(false);
    this.resultOverlay.setVisible(false);
    this.audio.phase = 1;
    this.audio.startMusic();
    this.syncViews(0);
    this.refreshHud();
  }

  private readInput(): InputFrame {
    const k = this.keys;
    const mx = (k.D.isDown || k.RIGHT.isDown ? 1 : 0) - (k.A.isDown || k.LEFT.isDown ? 1 : 0);
    const mz = (k.S.isDown || k.DOWN.isDown ? 1 : 0) - (k.W.isDown || k.UP.isDown ? 1 : 0);
    const frame: InputFrame = {
      mx: mx as -1 | 0 | 1, mz: mz as -1 | 0 | 1,
      j: k.J.isDown, k: k.K.isDown,
      jPressed: this.pendingJ, kPressed: this.pendingK,
      dash: this.pendingDash,
    };
    this.pendingJ = this.pendingK = false;
    this.pendingDash = 0;
    return frame;
  }

  update(_time: number, delta: number): void {
    if (this.sim.state === "fighting" && !this.paused) {
      this.acc = Math.min(this.acc + delta, 240);
      while (this.acc >= STEP_MS) {
        this.acc -= STEP_MS;
        const gIn = this.readInput();
        const lIn = this.aiEnabled ? this.ai.next(this.sim) : EMPTY_INPUT;
        this.sim.step(gIn, lIn);
        this.handleEvents(this.sim.events);
        const stateAfterStep: string = this.sim.state;
        if (stateAfterStep === "finished") { this.onFinished(); break; }
      }
      this.audio.phase = this.sim.phase;
    }
    if (this.sim.state === "finished" && !this.resultShown &&
        this.resultAtMs > 0 && performance.now() - this.resultAtMs > 900) {
      this.showResult();
    }
    this.syncViews(delta);
    this.refreshHud();
  }

  private onFinished(): void {
    if (this.finishedRecorded) return;
    this.finishedRecorded = true;
    if (this.sim.result === "win") this.records.recordVictory(this.sim.elapsedTicks);
    this.records.recordCombo(this.sim.bestCombo);
    this.resultAtMs = performance.now();
  }

  private showResult(): void {
    this.resultShown = true;
    const rec = this.records.get();
    this.resultTitle.setText(
      this.sim.result === "win" ? "VICTORY" : this.sim.result === "draw" ? "DRAW" : "DEFEAT");
    this.resultTitle.setColor(this.sim.result === "win" ? "#ffd97a" : "#f2e7c9");
    this.resultDetail.setText(
      `Time ${formatTime(this.sim.elapsedTicks)}    ·    Best combo ${this.sim.bestCombo}\n` +
      `Fastest victory ${rec.fastestVictoryTicks ? formatTime(rec.fastestVictoryTicks) : "—"}    ·    Longest combo ${rec.longestCombo}`);
    this.resultOverlay.setVisible(true);
  }

  private handleEvents(events: SimEvent[]): void {
    for (const e of events) {
      const f = this.sim.fighter(e.who);
      const sx = this.toScreenX(f.x);
      const sy = this.toGroundY(f.z);
      switch (e.type) {
        case "step": this.audio.step(); this.dust.explode(2, sx, sy - 2); break;
        case "dash": this.audio.dash(); this.dust.explode(6, sx, sy - 2); break;
        case "jump": this.audio.jump(); break;
        case "land": this.audio.land(false); this.dust.explode(7, sx, sy - 2); break;
        case "whoosh": this.audio.whoosh(e.move === "swing" || e.move === "rush" || e.move === "spin"); break;
        case "warning":
          this.audio.warning(e.move);
          if (e.move === "rush") this.dust.explode(8, sx, sy - 2);
          else if (e.move === "spin") this.dust.explode(5, sx, sy - 2);
          break;
        case "hit": {
          const heavy = e.move === "chain4" || e.move === "swing" || e.move === "rush";
          this.audio.hit(heavy);
          this.views[e.who].flashUntil = this.time.now + 85;
          this.dust.explode(5, sx, sy - 90);
          if (heavy) this.cameras.main.shake(70, 0.0016);
          break;
        }
        case "block": this.audio.block(); this.views[e.who].flashUntil = this.time.now + 60; break;
        case "grab": this.audio.grabSfx(); break;
        case "throwLand":
          this.audio.land(true);
          this.dust.explode(14, sx, sy - 2);
          this.cameras.main.shake(90, 0.0022);
          break;
        case "down": this.audio.land(false); this.dust.explode(9, sx, sy - 2); break;
        case "burst": this.audio.burstSfx(); break;
        case "phase": {
          this.audio.phaseSting(e.phase ?? 2);
          this.bannerText.setText(`Lü Bu — Phase ${e.phase === 3 ? "III" : "II"}`);
          this.tweens.killTweensOf(this.bannerText);
          this.bannerText.setAlpha(0);
          this.tweens.add({ targets: this.bannerText, alpha: 1, duration: 260, yoyo: true, hold: 1500 });
          break;
        }
        case "ko": this.audio.ko(); this.audio.stopMusic(); break;
      }
    }
  }

  private toScreenX(x: number): number { return W / 2 + x; }
  private toGroundY(z: number): number { return 472 + z * 1.16; }
  private depthScale(z: number): number { return 0.84 + (z / 140) * 0.30; }

  private syncViews(_delta: number): void {
    this.syncFighter(this.sim.guan, this.views.guan);
    this.syncFighter(this.sim.lu, this.views.lu);
  }

  private syncFighter(f: Fighter, v: FighterView): void {
    const pose = resolveFrame(this.sim, f, v.videoActions);
    const x = this.toScreenX(f.x);
    const groundY = this.toGroundY(f.z);
    const ds = this.depthScale(f.z);
    const y = groundY - f.y * 0.95 * ds;
    if (pose !== v.lastPose) {
      v.lastPose = pose;
      v.sprite.setFrame(pose);
      const p = v.pivots[pose] ?? { x: 0.5, y: 1 };
      v.sprite.setOrigin(p.x, p.y);
    }
    const transform = poseTransform(this.sim, f, v.nativeFacing, this.time.now);
    v.sprite.setPosition(x, y);
    v.sprite.setScale(
      v.baseScale * ds * transform.spinScaleX,
      v.baseScale * ds * transform.breathScaleY,
    );
    v.sprite.setFlipX(f.facing !== v.nativeFacing);
    v.sprite.setAngle(transform.angle);
    v.sprite.setDepth(10 + f.z * 0.1); // 10..24, below HUD (39+) and overlays (60)
    v.sprite.setTint(this.time.now < v.flashUntil ? 0xffd9c2 : 0xffffff);
    const shScale = ds * Math.max(0.45, 1 - f.y / 260);
    v.shadow.setPosition(x, groundY + 4);
    v.shadow.setScale(1.9 * shScale * (v.canonicalH > 700 ? 1.05 : 1), shScale);
    v.shadow.setAlpha(0.34 * Math.max(0.35, 1 - f.y / 240));
    v.shadow.setDepth(5 + f.z * 0.1);
  }

  private refreshHud(): void {
    const g = this.sim.guan, l = this.sim.lu;
    this.guanBar.width = Math.max(0, (468 * Math.max(0, g.hp)) / g.maxHp);
    this.luBar.width = Math.max(0, (468 * Math.max(0, l.hp)) / l.maxHp);
    this.timerText.setText(formatTime(this.sim.elapsedTicks));
    const c = this.sim.combo;
    this.comboText.setText(c >= 1 ? `${c} HIT${c > 1 ? "S" : ""}\nBest ${this.sim.bestCombo}` : "");
    const phase = this.sim.phase;
    this.phaseText.setText(
      this.sim.state !== "ready" ? `Phase ${phase === 3 ? "III" : phase === 2 ? "II" : "I"}` : "");
    this.muteText.setText(this.records.get().muted ? "Sound: Off (M)" : "Sound: On (M)");
  }
}
