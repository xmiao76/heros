import fs from 'node:fs';
import path from 'node:path';
import animDataJson from '../src/anim-data.json';
import { chooseFrame, type AnimData } from '../src/scenes/animation';
import { createSim } from '../src/combat/sim';

const animData = animDataJson as unknown as AnimData;
const readAtlas = (name: string) =>
  JSON.parse(fs.readFileSync(path.resolve(`public/assets/${name}.json`), 'utf8')) as {
    frames: Record<string, unknown>;
    meta: { size: { w: number; h: number }; image: string };
  };

describe('G4 atlas integrity', () => {
  it('every anim-data frame exists in its atlas and textures fit 4096px limits', () => {
    for (const fighter of ['guan', 'lu'] as const) {
      const atlas = readAtlas(fighter);
      expect(atlas.meta.size.w).toBeLessThanOrEqual(4096);
      expect(atlas.meta.size.h).toBeLessThanOrEqual(4096);
      expect(fs.existsSync(path.resolve(`public/assets/${atlas.meta.image}`))).toBe(true);
      for (const [action, def] of Object.entries(animData[fighter])) {
        expect(def.frames.length, `${fighter}/${action} empty`).toBeGreaterThan(0);
        for (const frame of def.frames) {
          expect(atlas.frames[frame], `${fighter}/${action} frame ${frame} missing from atlas`).toBeDefined();
        }
        expect(def.source, `${fighter}/${action} must trace to an archive clip`).toBeTruthy();
      }
    }
  });

  it('every sim move and state resolves to a real atlas frame', () => {
    const s = createSim(1);
    const cases: Array<[string, (f: typeof s.guan) => void]> = [];
    const guanMoves = ['slash1', 'slash2', 'slash3', 'slash4', 'dash', 'shoulder', 'jumpkick', 'burst'];
    const luMoves = ['swing', 'guard', 'rushWarn', 'rush', 'rushRecover', 'grab', 'grabHold', 'grabMiss', 'spin'];
    for (const m of guanMoves) cases.push([`guan move ${m}`, (f) => { f.state = 'move'; f.moveId = m; f.moveT = 5; }]);
    for (const state of ['hurt', 'down', 'getup', 'grabbed', 'thrown', 'dead'] as const) {
      cases.push([`guan state ${state}`, (f) => { f.state = state; f.stateT = 5; }]);
    }
    for (const [label, mutate] of cases) {
      const f = createSim(1).guan;
      mutate(f);
      const chosen = chooseFrame(animData, f, false, 10);
      expect(animData.guan[chosen.action]?.frames, label).toContain(chosen.frame);
    }
    for (const m of luMoves) {
      const f = createSim(1).lu;
      f.state = 'move'; f.moveId = m; f.moveT = 5;
      const chosen = chooseFrame(animData, f, false, 10);
      expect(animData.lu[chosen.action]?.frames, `lu move ${m}`).toContain(chosen.frame);
    }
    // No hidden fallbacks: action names must match the state/move exactly.
    const g = createSim(1).guan;
    g.state = 'move'; g.moveId = 'slash3'; g.moveT = 3;
    expect(chooseFrame(animData, g, false, 0).action).toBe('slash3');
    const l = createSim(1).lu;
    l.state = 'move'; l.moveId = 'spin'; l.moveT = 3;
    expect(chooseFrame(animData, l, false, 0).action).toBe('spin');
  });

  it('throw landings open the down animation on its lying frames', () => {
    const plain = createSim(1).guan;
    plain.state = 'down'; plain.stateT = 0;
    const thrownDown = createSim(1).guan;
    thrownDown.state = 'down'; thrownDown.stateT = 0; thrownDown.landedFromThrow = true;
    const a = chooseFrame(animData, plain, false, 0);
    const b = chooseFrame(animData, thrownDown, false, 0);
    expect(a.frame).toBe(animData.guan['down']!.frames[0]);
    expect(b.frame).toBe(animData.guan['down']!.frames[3]); // 24 ticks in: lying
  });
});
