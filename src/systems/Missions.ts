import type { SaveManager, MissionItem } from '../core/Save';

export type MissionType =
  | 'coins'
  | 'jumps'
  | 'rolls'
  | 'run_score'
  | 'powerups'
  | 'roof_meters'
  | 'hoverboards';

interface MissionTemplate {
  type: MissionType;
  base: number;
  step: number;
  label: (target: number) => string;
}

const TEMPLATES: readonly MissionTemplate[] = [
  { type: 'coins', base: 40, step: 25, label: (t) => `累计收集 ${t} 枚金币` },
  { type: 'jumps', base: 15, step: 10, label: (t) => `累计跳跃 ${t} 次` },
  { type: 'rolls', base: 10, step: 8, label: (t) => `累计滑铲 ${t} 次` },
  { type: 'run_score', base: 800, step: 600, label: (t) => `单局得分达到 ${t}` },
  { type: 'powerups', base: 2, step: 1, label: (t) => `拾取或使用道具 ${t} 次` },
  { type: 'roof_meters', base: 35, step: 25, label: (t) => `在火车车顶奔跑 ${t} 米` },
  { type: 'hoverboards', base: 1, step: 1, label: (t) => `激活防撞滑板 ${t} 次` },
];

export class MissionSystem {
  private save: SaveManager;

  constructor(save: SaveManager) {
    this.save = save;
    this.ensureMissions();
  }

  ensureMissions(): void {
    if (!Array.isArray(this.save.data.missions) || this.save.data.missions.length !== 3) {
      this.save.data.missions = this._generateSet(this.save.data.missionSet || 1);
      this.save.save();
    }
  }

  private _generateSet(setNum: number): MissionItem[] {
    const out: MissionItem[] = [];
    const offset = ((setNum - 1) * 3) % TEMPLATES.length;
    for (let i = 0; i < 3; i++) {
      const tpl = TEMPLATES[(offset + i * 2) % TEMPLATES.length];
      const target = tpl.base + Math.floor((setNum - 1) * tpl.step * 0.75);
      out.push({
        id: `m_${setNum}_${i}_${tpl.type}`,
        type: tpl.type,
        target,
        progress: 0,
        done: false,
        title: tpl.label(target),
      });
    }
    return out;
  }

  record(
    type: MissionType,
    value: number,
    isAbsolute = false
  ): { newlyCompleted: MissionItem[]; setCompleted: boolean } {
    const newlyCompleted: MissionItem[] = [];
    let changed = false;

    for (const m of this.save.data.missions) {
      if (m.done || m.type !== type) continue;
      const prev = m.progress;
      m.progress = isAbsolute ? Math.max(m.progress, Math.floor(value)) : m.progress + value;
      if (m.progress >= m.target) {
        m.progress = m.target;
        m.done = true;
        newlyCompleted.push(m);
      }
      if (m.progress !== prev || m.done) changed = true;
    }

    let setCompleted = false;
    if (this.save.data.missions.every((m) => m.done)) {
      setCompleted = true;
      this.save.data.scoreMultiplierLevel = Math.min(30, this.save.data.scoreMultiplierLevel + 1);
      this.save.data.missionSet += 1;
      this.save.data.missions = this._generateSet(this.save.data.missionSet);
      changed = true;
    }

    if (changed && (newlyCompleted.length > 0 || setCompleted)) {
      this.save.save();
    }

    return { newlyCompleted, setCompleted };
  }
}
