let audioCtx: AudioContext | null = null;

export function playLookUpChime(): void {
  try {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!audioCtx) {
      audioCtx = new Ctx();
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume();
    }

    const now = audioCtx.currentTime;
    const notes = [587.33, 880]; // D5 -> A5 crisp two-note tap
    notes.forEach((freq, i) => {
      if (!audioCtx) return;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.085);

      gain.gain.setValueAtTime(0.0001, now + i * 0.085);
      gain.gain.exponentialRampToValueAtTime(0.11, now + i * 0.085 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.085 + 0.24);

      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + i * 0.085);
      osc.stop(now + i * 0.085 + 0.26);
    });
  } catch {
    // Ignore audio context errors when browser blocks autoplay
  }
}

export function triggerHaptic(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([35, 25, 70]);
    }
  } catch {
    // Ignore unsupported vibration
  }
}
