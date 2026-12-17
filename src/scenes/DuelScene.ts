import Phaser from 'phaser';
import {
  ARENA, createSim, stepSim, startMove, NO_INPUT,
  type Fighter, type InputFrame, type SimState,
} from '../combat/sim';
import { FixedStepAccumulator } from '../combat/driver';
import { chooseFrame, frameAt, type AnimData } from './animation';
import { GameAudio } from '../audio';
import { loadRecords, saveRecords, type Records } from '../storage';
import animDataJson from '../anim-data.json';

const VIEW_W = 1280;
const VIEW_H = 720;
const animData = animDataJson as unknown as AnimData;

type Mode = 'ready' | 'fighting' | 'paused' | 'over';

function groundY(z: number): number {
  return 468 + z * 1.05;
}
function depthScale(z: number): number {
  return 0.9 + (z / ARENA.maxZ) * 0.18;
}

export class DuelScene extends Phaser.Scene {
  private sim: SimState;
  private mode: Mode = 'ready';
  private readonly driver = new FixedStepAccumulator();
  private guanSprite!: Phaser.GameObjects.Image;
  private luSprite!: Phaser.GameObjects.Image;
  private guanShadow!: Phaser.GameObjects.Ellipse;
  private luShadow!: Phaser.GameObjects.Ellipse;
  private hud!: Phaser.GameObjects.Graphics;
  private guanHudText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private luHudText!: Phaser.GameObjects.Text;
  private comboText!: Phaser.GameObjects.Text;
  private centerText!: Phaser.GameObjects.Text;
  private subText!: Phaser.GameObjects.Text;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private audio: GameAudio;
  private records: Records;
  private prevPositions = new Map<string, { x: number; z: number }>();
  private startedAtTick = 0;
  /** inputs physically held across a retry: ignored until each is released */
  private suppressed: InputFrame = { ...NO_INPUT };
  private lastPhase: 1 | 2 | 3 = 1;
  /** tick of the last phase transition (non-interrupting stance/flash cue) */
  private phaseFlashTick = -999;
  private phaseStancePhase: 2 | 3 = 2;
  /** tick the deferred stance display began (-1 while still pending) */
  private stanceStartTick = -1;
  private finishedAtTick = 0;
  private whooshedFor = new Set<string>();
  private readonly seed: number;
  private readonly debug: boolean;

  constructor() {
    super('duel');
    const params = new URLSearchParams(window.location.search);
    this.seed = Number(params.get('seed') ?? '20261216') >>> 0;
    this.debug = params.has('debug') || params.has('seed');
    this.sim = createSim(this.seed);
    this.records = loadRecords();
    this.audio = new GameAudio(this.records.muted);
  }

  preload(): void {
    this.load.image('clearing', 'assets/clearing.webp');
    this.load.atlas('guan', 'assets/guan.webp', 'assets/guan.json');
    this.load.atlas('lu', 'assets/lu.webp', 'assets/lu.json');
  }

  create(): void {
    const bg = this.add.image(VIEW_W / 2, VIEW_H / 2, 'clearing');
    bg.setDisplaySize(VIEW_W, VIEW_H);

    this.guanShadow = this.add.ellipse(0, 0, 110, 22, 0x000000, 0.32);
    this.luShadow = this.add.ellipse(0, 0, 120, 24, 0x000000, 0.32);
    this.guanSprite = this.add.image(0, 0, 'guan', 'guan/idle/0');
    this.luSprite = this.add.image(0, 0, 'lu', 'lu/idle/0');

    this.hud = this.add.graphics().setDepth(1000);
    const font = { fontFamily: 'Georgia, serif', color: '#f3e9d2' };
    this.guanHudText = this.add.text(16, 12, '', { ...font, fontSize: '18px' }).setDepth(1001);
    this.timerText = this.add.text(VIEW_W / 2, 12, '', { ...font, fontSize: '18px' }).setOrigin(0.5, 0).setDepth(1001);
    this.luHudText = this.add.text(VIEW_W - 16, 12, '', { ...font, fontSize: '18px' }).setOrigin(1, 0).setDepth(1001);
    this.comboText = this.add.text(VIEW_W / 2, 64, '', { ...font, fontSize: '26px', color: '#ffd98a' })
      .setOrigin(0.5, 0).setDepth(1001);
    this.centerText = this.add.text(VIEW_W / 2, 250, '', { ...font, fontSize: '44px' })
      .setOrigin(0.5).setDepth(1002).setShadow(2, 2, '#000', 4);
    this.subText = this.add.text(VIEW_W / 2, 310, '', { ...font, fontSize: '19px', align: 'center', lineSpacing: 8 })
      .setOrigin(0.5, 0).setDepth(1002).setShadow(1, 1, '#000', 3);

    const kb = this.input.keyboard!;
    const K = Phaser.Input.Keyboard.KeyCodes;
    this.keys = {
      left: kb.addKey(K.A), left2: kb.addKey(K.LEFT),
      right: kb.addKey(K.D), right2: kb.addKey(K.RIGHT),
      up: kb.addKey(K.W), up2: kb.addKey(K.UP),
      down: kb.addKey(K.S), down2: kb.addKey(K.DOWN),
      j: kb.addKey(K.J), k: kb.addKey(K.K),
      enter: kb.addKey(K.ENTER), p: kb.addKey(K.P), esc: kb.addKey(K.ESC),
      m: kb.addKey(K.M), r: kb.addKey(K.R),
    };
    kb.on('keydown-M', () => {
      this.records.muted = !this.records.muted;
      this.audio.setMuted(this.records.muted);
      saveRecords(this.records);
    });
    kb.on('keydown-ENTER', () => this.onEnter());
    kb.on('keydown-P', () => this.togglePause());
    kb.on('keydown-ESC', () => this.togglePause());
    kb.on('keydown-R', () => { if (this.mode === 'paused') this.restart(); });

    // Focus loss: pause, clear held inputs, require an explicit resume (§3).
    this.game.events.on(Phaser.Core.Events.BLUR, () => {
      if (this.mode === 'fighting') this.setPaused(true);
      this.input.keyboard?.resetKeys();
    });

    if (this.debug) {
      (window as unknown as { __duel: unknown }).__duel = {
        get sim() { return (this as { scene: DuelScene }).scene.sim; },
        scene: this,
        start: () => this.onEnter(),
        forceLu: (move: string) => startMove(this.sim, this.sim.lu, move),
        setManual: (on: boolean) => { this.manualStep = on; },
        step: (input: Partial<InputFrame> = {}) => {
          this.stepOnce({ ...NO_INPUT, ...input });
          this.render();
          return {
            tick: this.sim.tick,
            events: this.sim.events.map((e) => ({ type: e.type, move: e.move, damage: e.damage })),
            guan: { x: Math.round(this.sim.guan.x), z: Math.round(this.sim.guan.z), hp: this.sim.guan.hp, state: this.sim.guan.state, move: this.sim.guan.moveId, moveT: this.sim.guan.moveT, frame: this.guanSprite.frame.name },
            lu: { x: Math.round(this.sim.lu.x), z: Math.round(this.sim.lu.z), hp: this.sim.lu.hp, state: this.sim.lu.state, move: this.sim.lu.moveId, moveT: this.sim.lu.moveT, frame: this.luSprite.frame.name },
          };
        },
        setLuHp: (hp: number) => { this.sim.lu.hp = hp; },
        setGuanHp: (hp: number) => { this.sim.guan.hp = hp; },
      };
    }
    this.showReady();
    this.render();
  }

  private showReady(): void {
    this.mode = 'ready';
    this.centerText.setText('Duel on Huarong Road');
    this.subText.setText(
      'Guan Yu vs Lü Bu\n' +
      'Move WASD / arrows · Attack J (×4 chain) · Jump K, then J kick\n' +
      'Double-tap to dash, J to shoulder-rush · J+K Dragon Burst · P pause · M mute\n\n' +
      'Press Enter to fight',
    );
  }

  private onEnter(): void {
    this.audio.ensure();
    if (this.mode === 'ready' || this.mode === 'over') {
      this.restart();
    } else if (this.mode === 'paused') {
      this.setPaused(false);
    }
  }

  private restart(): void {
    this.sim = createSim(this.seed);
    this.phaseFlashTick = -999; // stale phase cues must not leak into a retry
    this.stanceStartTick = -1;
    this.lastPhase = 1;
    // No held-input leak into the retry: (a) keys physically held at this
    // moment become the new sim's press baseline, and (b) each held input
    // is suppressed at scene level until it has been released once, so a
    // held direction does not walk the fighter either. The fixed-step
    // accumulator is also reset so no partial tick carries over.
    const held = this.readInputRaw();
    this.sim.guan.prevInput = held;
    this.suppressed = { ...held };
    this.driver.reset();
    this.startedAtTick = 0;
    this.lastPhase = 1;
    this.whooshedFor.clear();
    this.mode = 'fighting';
    this.centerText.setText('');
    this.subText.setText('');
    this.audio.ensure();
    this.audio.startMusic(1);
    this.render();
  }

  private togglePause(): void {
    if (this.mode === 'fighting') this.setPaused(true);
    else if (this.mode === 'paused') this.setPaused(false);
  }

  private setPaused(paused: boolean): void {
    if (paused && this.mode === 'fighting') {
      this.mode = 'paused';
      this.driver.reset(); // no partial tick leaks across a pause either
      this.audio.stopMusic();
      this.centerText.setText('Paused');
      this.subText.setText(
        'Move WASD / arrows · J attack · K jump · J+K Dragon Burst\n' +
        'Enter / P / Esc — resume      R — restart',
      );
    } else if (!paused && this.mode === 'paused') {
      this.mode = 'fighting';
      this.centerText.setText('');
      this.subText.setText('');
      this.audio.startMusic(this.sim.phase);
    }
  }

  private readInputRaw(): InputFrame {
    const k = this.keys;
    return {
      left: k.left!.isDown || k.left2!.isDown,
      right: k.right!.isDown || k.right2!.isDown,
      up: k.up!.isDown || k.up2!.isDown,
      down: k.down!.isDown || k.down2!.isDown,
      j: k.j!.isDown,
      k: k.k!.isDown,
    };
  }

  private readInput(): InputFrame {
    if (this.mode !== 'fighting') return { ...NO_INPUT };
    const raw = this.readInputRaw();
    const out = { ...raw };
    (Object.keys(out) as Array<keyof InputFrame>).forEach((key) => {
      if (!raw[key]) this.suppressed[key] = false; // released: input live again
      else if (this.suppressed[key]) out[key] = false; // still held from before retry
    });
    return out;
  }

  /** Debug-only manual stepping (contact-timing audits): when enabled,
   *  update() renders but never advances the sim; the debug hook steps it
   *  one tick at a time so screenshots can be taken at exact ticks. */
  private manualStep = false;

  private stepOnce(input: InputFrame): void {
    const before = new Map([
      ['guan', { x: this.sim.guan.x, z: this.sim.guan.z }],
      ['lu', { x: this.sim.lu.x, z: this.sim.lu.z }],
    ]);
    stepSim(this.sim, input);
    this.prevPositions = before;
    for (const ev of this.sim.events) {
      this.audio.handle(ev);
      if (ev.type === 'phase') {
        this.phaseFlashTick = this.sim.tick;
        this.stanceStartTick = -1;
        this.phaseStancePhase = ev.move === 'phase3' ? 3 : 2;
      }
    }
    this.checkWhoosh();
    if (this.sim.phase !== this.lastPhase) {
      this.lastPhase = this.sim.phase;
      this.audio.setPhase(this.sim.phase);
    }
    if (this.sim.outcome !== 'fighting') this.finishDuel();
  }

  update(_time: number, deltaMs: number): void {
    if (this.mode === 'fighting' && !this.manualStep) {
      let steps = this.driver.ticksDue(deltaMs);
      while (steps > 0) {
        steps -= 1;
        this.stepOnce(this.readInput());
        if (this.mode !== 'fighting') break;
      }
    }
    this.render();
  }

  /** Whoosh when an attack's active window opens (once per move instance). */
  private checkWhoosh(): void {
    for (const f of [this.sim.guan, this.sim.lu]) {
      if (f.state === 'move' && f.moveId) {
        const key = `${f.id}:${f.moveId}:${this.sim.tick - f.moveT}`;
        const heavy = f.moveId === 'swing' || f.moveId === 'burst' || f.moveId === 'spin' || f.moveId === 'slash4';
        if (f.moveT >= 8 && !f.hasHit && !this.whooshedFor.has(key) && f.moveId !== 'guard' && f.moveId !== 'dash' && !f.moveId.startsWith('grab') && !f.moveId.startsWith('rush')) {
          this.whooshedFor.add(key);
          this.audio.whoosh(heavy);
        }
      }
    }
    if (this.whooshedFor.size > 64) this.whooshedFor.clear();
  }

  private finishDuel(): void {
    this.mode = 'over';
    this.finishedAtTick = this.sim.tick;
    this.audio.stopMusic();
    const elapsed = ((this.sim.tick - this.startedAtTick) / 60).toFixed(1);
    const { outcome, bestCombo } = this.sim;
    if (outcome === 'guanWin') {
      const ms = Math.round(((this.sim.tick - this.startedAtTick) / 60) * 1000);
      if (this.records.fastestWinMs === null || ms < this.records.fastestWinMs) this.records.fastestWinMs = ms;
    }
    this.records.longestCombo = Math.max(this.records.longestCombo, bestCombo);
    saveRecords(this.records);
    const title = outcome === 'guanWin' ? 'Victory' : outcome === 'draw' ? 'Draw' : 'Defeat';
    this.centerText.setText(title);
    this.subText.setText(
      `Time ${elapsed}s · Best combo ${bestCombo}\n` +
      (this.records.fastestWinMs !== null ? `Fastest victory ${(this.records.fastestWinMs / 1000).toFixed(1)}s · ` : '') +
      `Longest combo ${this.records.longestCombo}\n\nEnter to retry`,
    );
  }

  private animClock = 0;

  private placeFighter(sprite: Phaser.GameObjects.Image, shadow: Phaser.GameObjects.Ellipse, f: Fighter): void {
    const prev = this.prevPositions.get(f.id);
    const moving = prev ? Math.abs(f.x - prev.x) + Math.abs(f.z - prev.z) > 0.01 : false;
    let chosen = chooseFrame(animData, f, moving, this.animClock);
    // Phase transition stance (§4: signal through stance without
    // interrupting play): Lü Bu visibly shifts stance for ~26 ticks —
    // halberd raised crosswise (phase II) or a low coil (phase III) —
    // using real pose frames. The display is DEFERRED to his first free
    // moment within 240 ticks of the threshold: in live play he is
    // invariably mid-hurt or mid-move when the crossing hit lands, so a
    // fixed 26-tick window from the event never became visible (measured
    // in the first full-duel trace).
    let stanceActive = -1;
    if (f.id === 'lu' && this.phaseFlashTick >= 0) {
      if (this.stanceStartTick < 0 && f.state === 'free' && this.sim.tick - this.phaseFlashTick <= 240) {
        this.stanceStartTick = this.sim.tick;
      }
      if (this.stanceStartTick >= 0) {
        stanceActive = this.sim.tick - this.stanceStartTick;
        if (stanceActive >= 26) {
          this.phaseFlashTick = -999;
          this.stanceStartTick = -1;
          stanceActive = -1;
        }
      } else if (this.sim.tick - this.phaseFlashTick > 240) {
        this.phaseFlashTick = -999;
      }
      if (stanceActive >= 0 && f.state === 'free') {
        const stanceAction = this.phaseStancePhase === 3 ? 'spin' : 'guard';
        const def = animData.lu[stanceAction];
        if (def) {
          const t = this.phaseStancePhase === 3 ? Math.min(stanceActive, 11) : Math.min(stanceActive, 15);
          chosen = { ...chosen, action: stanceAction, frame: frameAt(def, t) };
        }
      }
    }
    // The winner holds a victory pose on the result screen.
    if (this.mode === 'over' && f.state !== 'dead') {
      const victory = animData[f.id]['victory'];
      if (victory) {
        chosen = { ...chosen, action: 'victory', frame: frameAt(victory, Math.max(0, this.sim.tick - this.finishedAtTick)) };
      }
    }
    if (sprite.frame.name !== chosen.frame) sprite.setFrame(chosen.frame);
    sprite.setFlipX(chosen.flip);
    const sy = groundY(f.z);
    // Atlas frames are packed at 2/3 source scale (448-tall canvas), so
    // these factors reproduce the intended ~400 px on-screen figure height.
    const scale = (f.id === 'guan' ? 0.9 : 0.955) * depthScale(f.z);
    sprite.setScale(scale);
    sprite.setPosition(f.x, sy - f.y);
    sprite.setDepth(100 + sy);
    // Real down/getup clips carry the pose; only fall back to rotating an
    // upright frame if a fighter has no down action in the atlas.
    const lying = f.state === 'down' || f.state === 'dead';
    const hasDownAction = Boolean((animData[f.id] as Record<string, unknown>)['down']);
    sprite.setAngle(lying && !hasDownAction ? (f.facing === 1 ? -82 : 82) : 0);
    shadow.setPosition(f.x, sy + 4);
    shadow.setScale(depthScale(f.z) * (1 - Math.min(f.y, 120) / 300));
    shadow.setAlpha(0.32 - Math.min(f.y, 120) / 600);
    shadow.setDepth(99 + sy);
    // Wake-up protection reads as a faint brightening, damage flash on hurt,
    // and a brief red flash marks a phase transition without interrupting play.
    if (f.state === 'hurt') sprite.setTint(0xffc9b8);
    else if (f.id === 'lu' && stanceActive >= 0 && stanceActive % 10 < 5) sprite.setTint(0xff9d8a);
    else if (f.wakeProtect > 0 && f.state !== 'down') sprite.setTint(0xfff2cf);
    else sprite.clearTint();
  }

  private render(): void {
    this.animClock += 1;
    this.placeFighter(this.guanSprite, this.guanShadow, this.sim.guan);
    this.placeFighter(this.luSprite, this.luShadow, this.sim.lu);

    const g = this.hud;
    g.clear();
    const bar = (x: number, w: number, frac: number, color: number, flip: boolean) => {
      g.fillStyle(0x1a140d, 0.85).fillRect(x - 2, 40, w + 4, 16);
      g.fillStyle(0x5a2d20, 1).fillRect(x, 42, w, 12);
      const fw = Math.max(0, Math.min(w, w * frac));
      g.fillStyle(color, 1).fillRect(flip ? x + w - fw : x, 42, fw, 12);
    };
    bar(16, 430, this.sim.guan.hp / this.sim.guan.maxHp, 0x4da35a, false);
    bar(834, 430, this.sim.lu.hp / this.sim.lu.maxHp, 0xc0392b, true);
    // Phase thresholds on Lü Bu's bar (§1): the bar is right-anchored and
    // depletes leftward, so "60% HP remaining" is where the fill's left
    // edge sits at 60% — x + w*(1 - 0.6). (Markers at 0.6w/0.3w from the
    // left would indicate 40%/70% remaining — reviewer catch, G2.)
    g.fillStyle(0xf3e9d2, 0.95);
    for (const t of [0.6, 0.3]) g.fillRect(834 + 430 * (1 - t) - 1, 39, 2, 18);

    const elapsed = ((this.sim.tick - this.startedAtTick) / 60).toFixed(1);
    const phaseLabel = ['Phase I', 'Phase II', 'Phase III'][this.sim.phase - 1];
    this.guanHudText.setText(`GUAN YU  ${this.sim.guan.hp}`);
    this.timerText.setText(`${elapsed}s${this.records.muted ? '  [muted]' : ''}`);
    this.luHudText.setText(`LÜ BU  ${this.sim.lu.hp} · ${phaseLabel}`);
    this.comboText.setText(this.sim.combo >= 1 ? `${this.sim.combo} HIT${this.sim.combo > 1 ? 'S' : ''}` : '');
  }
}
