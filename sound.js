// Click sound for the draw animation, generated in code (no audio files).
// Purely cosmetic: it plays alongside the rolling numbers and has no effect on
// which number is drawn.

let context = null;
let noiseBuffer = null;
let unlocked = false;

/**
 * Creates or wakes the audio system. iPhones and iPads only allow sound to start
 * from a tap or key press, so call this at the start of the Draw handler, before any await.
 */
export function prepareSound() {
  try {
    // iPhone/iPad: treat the clicks like video sound, so they still play when the
    // ring/silent switch is on. The volume buttons still control the level.
    if (navigator.audioSession && navigator.audioSession.type !== "playback") {
      navigator.audioSession.type = "playback";
    }
  } catch {
    // Older systems don't support this; carry on.
  }

  try {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) return;
    if (!context) {
      context = new AudioContextClass();
      noiseBuffer = createNoiseBuffer(context);
    }
    if (context.state !== "running") context.resume().catch(() => {});

    // Older iPhones/iPads only unlock sound once something has been played inside
    // the tap itself, so play one silent sample the first time.
    if (!unlocked) {
      const silent = context.createBufferSource();
      silent.buffer = context.createBuffer(1, 1, 22050);
      silent.connect(context.destination);
      silent.start(0);
      unlocked = true;
    }
  } catch {
    context = null; // Sound is optional; the draw must never fail because of it.
  }
}

/**
 * One short mechanical click, like a prize wheel ticking past a peg.
 * `frame` varies the tone slightly so a run of clicks doesn't sound robotic.
 */
export function playClick(frame = 0) {
  if (!context || !noiseBuffer) return;
  if (context.state !== "running") {
    context.resume().catch(() => {}); // e.g. after a phone call or the screen locking
    return;
  }
  try {
    const now = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = noiseBuffer;

    const filter = context.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 2600 + (frame % 3) * 280;
    filter.Q.value = 2.2;

    const gain = context.createGain();
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(1.8, now + 0.002);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.035);

    source.connect(filter).connect(gain).connect(context.destination);
    source.start(now);
    source.stop(now + 0.04);
  } catch {
    // Ignore: a missed click is harmless.
  }
}

function createNoiseBuffer(audioContext) {
  const length = Math.floor(audioContext.sampleRate * 0.04);
  const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  // Fixed pseudo-random noise (a simple LCG). It shapes the click's texture
  // only and is unrelated to the secure generator that picks numbers.
  let seed = 12345;
  for (let i = 0; i < length; i += 1) {
    seed = (seed * 1103515245 + 12345) >>> 0;
    data[i] = (seed / 0xffffffff) * 2 - 1;
  }
  return buffer;
}
