// Pure gaze-dwell progress state machine (GDD §5.1).
// Accumulates while the pointer/gaze stays on one target, decays after the
// target is left, and confirms exactly once per continuous visit. No DOM.

export function createDwell({ dwellMs = 600, leaveDecayMs = 300 } = {}) {
  let target = null;
  let progress = 0; // 0..1
  let confirmed = false;

  function setTimings({ dwellMs: d, leaveDecayMs: l } = {}) {
    if (Number.isFinite(d) && d > 0) dwellMs = d;
    if (Number.isFinite(l) && l > 0) leaveDecayMs = l;
  }

  // Switch the focused target. Pass null when the ray leaves all targets:
  // the accumulated progress is kept so update() can decay it smoothly.
  function setTarget(id) {
    if (id === target) return;
    const leaving = id == null;
    target = id;
    confirmed = false;
    if (!leaving) progress = 0;
  }

  function reset() {
    target = null;
    progress = 0;
    confirmed = false;
  }

  // Advance by dtMs. Returns { confirmed: true } exactly on the frame the
  // dwell completes; subsequent frames for the same visit return false.
  function update(dtMs) {
    const dt = Math.max(0, Number(dtMs) || 0);
    if (target == null) {
      if (progress > 0) progress = Math.max(0, progress - dt / leaveDecayMs);
      if (progress === 0) confirmed = false;
      return { confirmed: false, progress };
    }
    if (confirmed) return { confirmed: false, progress: 1 };
    progress = Math.min(1, progress + dt / dwellMs);
    if (progress >= 1) {
      confirmed = true;
      return { confirmed: true, progress: 1 };
    }
    return { confirmed: false, progress };
  }

  return {
    setTimings,
    setTarget,
    reset,
    update,
    get target() { return target; },
    get progress() { return progress; },
    get confirmed() { return confirmed; },
  };
}
