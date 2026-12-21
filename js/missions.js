const MISSION_TEMPLATES = [
  { type: 'coins', base: 40, step: 25, label: (t) => `累计收集 ${t} 枚金币` },
  { type: 'jumps', base: 15, step: 10, label: (t) => `累计跳跃 ${t} 次` },
  { type: 'rolls', base: 10, step: 8, label: (t) => `累计滑铲 ${t} 次` },
  { type: 'run_score', base: 800, step: 600, label: (t) => `单局得分达到 ${t}` },
  { type: 'powerups', base: 2, step: 1, label: (t) => `拾取或使用道具 ${t} 次` },
  { type: 'roof_meters', base: 35, step: 25, label: (t) => `在火车车顶奔跑 ${t} 米` },
  { type: 'hoverboards', base: 1, step: 1, label: (t) => `激活防撞滑板 ${t} 次` },
];

export class MissionManager {
  constructor(saveManager) {
    this.save = saveManager;
    this.ensureMissions();
  }

  ensureMissions() {
    if (!Array.isArray(this.save.data.missions) || this.save.data.missions.length !== 3) {
      this.save.data.missions = this._generateSet(this.save.data.missionSet || 1);
      this.save.save();
    }
  }

  _generateSet(setNum) {
    const picked = [];
    const offset = ((setNum - 1) * 3) % MISSION_TEMPLATES.length;
    for (let i = 0; i < 3; i++) {
      const tpl = MISSION_TEMPLATES[(offset + i * 2) % MISSION_TEMPLATES.length];
      const target = tpl.base + Math.floor((setNum - 1) * tpl.step * 0.75);
      picked.push({
        id: `m_${setNum}_${i}_${tpl.type}`,
        type: tpl.type,
        target,
        progress: 0,
        done: false,
        title: tpl.label(target),
      });
    }
    return picked;
  }

  record(type, value, isAbsolute = false) {
    let changed = false;
    const newlyCompleted = [];

    for (const m of this.save.data.missions) {
      if (m.done || m.type !== type) continue;
      const prev = m.progress;
      if (isAbsolute) {
        m.progress = Math.max(m.progress, Math.floor(value));
      } else {
        m.progress += value;
      }
      if (m.progress >= m.target) {
        m.progress = m.target;
        m.done = true;
        newlyCompleted.push(m);
      }
      if (m.progress !== prev || m.done) {
        changed = true;
      }
    }

    let setCompleted = false;
    if (this.save.data.missions.every((m) => m.done)) {
      setCompleted = true;
      this.save.data.scoreMultiplierLevel = Math.min(
        30,
        (this.save.data.scoreMultiplierLevel || 1) + 1
      );
      this.save.data.missionSet = (this.save.data.missionSet || 1) + 1;
      this.save.data.missions = this._generateSet(this.save.data.missionSet);
      changed = true;
    }

    if (changed && (newlyCompleted.length > 0 || setCompleted)) {
      this.save.save();
    }

    return { newlyCompleted, setCompleted };
  }
}
