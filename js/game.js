const canvas = document.getElementById("game-canvas");

if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Canvas element "#game-canvas" was not found.');
}

const context = canvas.getContext("2d");

if (!context) {
  throw new Error("Unable to initialize the 2D canvas context.");
}

const PLAY_BOUNDS = {
  left: 0.05,
  right: 0.95,
  top: 0.065,
  bottom: 0.815
};

const INTERACTION_KEYS = new Set(["e", " "]);
const PULSE_KEYS = new Set(["p", "f", "Enter"]);

const SOLENOID_INITIAL_COMPONENTS = [
  { id: "coil-alpha", label: "COIL A", x: 0.22, y: 0.26, radius: 0.028, interactRadius: 0.115, phase: 0.4 },
  { id: "coil-beta", label: "COIL B", x: 0.78, y: 0.26, radius: 0.028, interactRadius: 0.115, phase: 1.9 },
  { id: "coil-gamma", label: "COIL C", x: 0.26, y: 0.64, radius: 0.028, interactRadius: 0.115, phase: 3.4 },
  { id: "coil-delta", label: "COIL D", x: 0.74, y: 0.64, radius: 0.028, interactRadius: 0.115, phase: 4.9 }
];

const CURRENT_PHASES = {
  FLOOD: {
    id: "FLOOD",
    label: "FLOOD →",
    nextLabel: "← EBB",
    direction: 1,
    pulseSpeedMultiplier: 0.65,
    pulseCooldown: 0.24,
    pulseBannerTag: "FLOOD FAST PULSE"
  },
  EBB: {
    id: "EBB",
    label: "← EBB",
    nextLabel: "FLOOD →",
    direction: -1,
    pulseSpeedMultiplier: 1.85,
    pulseCooldown: 0.48,
    pulseBannerTag: "EBB SLOW PULSE"
  }
};

const LEVEL_2_BARRIER_TEMPLATES = [
  {
    id: "barrier-center",
    startX: 0.5,
    startY: 0.21,
    endX: 0.5,
    endY: 0.67,
    halfWidth: 0.022,
    halfHeight: 0.066,
    cycleSeconds: 8.0,
    phaseOffset: 0.78
  },
  {
    id: "barrier-west",
    startX: 0.14,
    startY: 0.45,
    endX: 0.36,
    endY: 0.45,
    halfWidth: 0.052,
    halfHeight: 0.022,
    cycleSeconds: 7.4,
    phaseOffset: 0.8
  },
  {
    id: "barrier-east",
    startX: 0.86,
    startY: 0.45,
    endX: 0.64,
    endY: 0.45,
    halfWidth: 0.052,
    halfHeight: 0.022,
    cycleSeconds: 7.4,
    phaseOffset: 0.76
  }
];

const LEVEL_CONFIGS = {
  1: {
    number: 1,
    badge: "LEVEL 1 · PIN-LOCK TUTORIAL",
    title: "Objective: Pin-Lock Coils A–D & Pulse",
    timeLimitSeconds: 60,
    requiredCoilIds: ["coil-alpha", "coil-beta", "coil-gamma", "coil-delta"],
    currentStrength: 0.048,
    currentCycleSeconds: 11,
    warningSeconds: 3,
    hasBarriers: false,
    isAbyssal: false,
    hasRhythmSequence: false,
    baseBonus: 250
  },
  2: {
    number: 2,
    badge: "LEVEL 2 · ABYSSAL FINALE",
    title: "Abyssal Pin-Lock: Lock Coils A, C & D · Sync 2 Pulses",
    timeLimitSeconds: 55,
    requiredCoilIds: ["coil-alpha", "coil-gamma", "coil-delta"],
    currentStrength: 0.09,
    currentCycleSeconds: 9,
    warningSeconds: 3,
    hasBarriers: true,
    isAbyssal: true,
    hasRhythmSequence: true,
    rhythmCycleSeconds: 2.2,
    rhythmWindowStart: 0.62,
    rhythmWindowEnd: 0.94,
    rhythmRequiredHits: 2,
    minDepthMeters: 2600,
    maxDepthMeters: 4200,
    criticalDepthY: 0.54,
    baseBonus: 500
  }
};

const gameState = {
  phase: "home",
  currentLevel: 1,
  levelStartScore: 0,
  score: 0,
  lives: 3,
  timeRemaining: LEVEL_CONFIGS[1].timeLimitSeconds,
  successTransitionTimer: 0,
  successTransitionDuration: 1.35,
  levelIntroTimer: 0,
  levelIntroDuration: 2.1,
  barrierElapsed: 0,
  elapsedSeconds: 0,
  lastFrameTime: 0,
  current: {
    phase: "FLOOD",
    cycleDuration: LEVEL_CONFIGS[1].currentCycleSeconds,
    timeRemaining: LEVEL_CONFIGS[1].currentCycleSeconds,
    warningActive: false,
    justShiftedTimer: 0,
    visualFlow: 1
  },
  player: {
    x: 0.5,
    y: 0.48,
    vx: 0,
    vy: 0,
    halfWidth: 0.036,
    halfHeight: 0.026,
    maxSpeed: 0.44,
    acceleration: 22,
    damping: 12,
    facing: 1,
    facingVisual: 1,
    tilt: 0,
    thrust: 0,
    invulnTimer: 0
  },
  barriers: [],
  barrierImpact: {
    timer: 0,
    x: 0.5,
    y: 0.5
  },
  solenoids: SOLENOID_INITIAL_COMPONENTS.map((component) => ({
    ...component,
    engaged: false,
    highlight: 0,
    approach: 0,
    chargeGlow: 0,
    feedbackTimer: 0,
    pingHintTimer: 0,
    pulseGlowTimer: 0
  })),
  interaction: {
    targetId: null,
    targetProximity: 0,
    promptFlashTimer: 0,
    subReadyGlow: 0,
    subFlashTimer: 0,
    searchPingTimer: 0,
    pulseCooldown: 0,
    pulseBannerTimer: 0,
    pulseBannerCount: 0,
    pulseBannerTag: "",
    pulseEmptyTimer: 0,
    errorFlashTimer: 0,
    errorBannerText: "",
    hasInteracted: false
  },
  tutorial: {
    step: 1,
    moveDistance: 0,
    hasMoved: false,
    completed: false
  },
  rhythm: {
    phase: 0,
    inWindow: false,
    windowConsumed: false,
    hitsCompleted: 0,
    requiredHits: 2,
    missFlashTimer: 0,
    hitFlashTimer: 0,
    wasInWindowLastFrame: false
  }
};

const ACTIVE_PULSES = [];

const heldMovementKeys = new Map();
const heldInteractionKeys = new Set();
const activeTouchPointers = new Map();
const activeActionPointers = new Set();
const activePulsePointers = new Set();
let movementOrderCounter = 0;
let touchDirectionOrder = 0;
const MOVEMENT_KEY_MAP = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  a: "left",
  d: "right",
  w: "up",
  s: "down"
};
const MOVEMENT_CODE_MAP = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "up",
  ArrowDown: "down",
  KeyA: "left",
  KeyD: "right",
  KeyW: "up",
  KeyS: "down"
};

const touchControlsElement = document.getElementById("touch-controls");
const dpadButtons = Array.from(document.querySelectorAll(".dpad-btn[data-direction]"));
const touchActionButton = document.getElementById("touch-action-button");
const touchActionStateLabel = document.getElementById("touch-action-state");
const touchPulseButton = document.getElementById("touch-pulse-button");
const storyIntroOverlay = document.getElementById("story-intro");
const startGameButton = document.getElementById("start-game-button");
const hudElement = document.getElementById("hud");
const levelElement = document.getElementById("level");
const scoreElement = document.getElementById("score");
const timerElement = document.getElementById("timer");
const hudCurrentElement = document.getElementById("hud-current");
const currentStateElement = document.getElementById("current-state");
const currentCountdownElement = document.getElementById("current-countdown");
const hudDepthElement = document.getElementById("hud-depth");
const depthValueElement = document.getElementById("depth-value");
const pressureValueElement = document.getElementById("pressure-value");
const livesElement = document.getElementById("lives");
const tutorialPanel = document.getElementById("tutorial-panel");
const tutorialStepBadge = document.getElementById("tutorial-step-badge");
const tutorialObjectiveTitle = document.getElementById("tutorial-objective-title");
const tutorialInstruction = document.getElementById("tutorial-instruction");
const pinlockCountElement = document.getElementById("pinlock-count");
const pinlockChips = Array.from(document.querySelectorAll(".pinlock-chip[data-coil-id]"));
const tutorialStepPills = Array.from(document.querySelectorAll(".tutorial-step-pill[data-step]"));
const rhythmPanel = document.getElementById("rhythm-panel");
const rhythmSyncLabel = document.getElementById("rhythm-sync-label");
const rhythmCursor = document.getElementById("rhythm-cursor");
const rhythmStatusBadge = document.getElementById("rhythm-status-badge");
const resultOverlay = document.getElementById("result-overlay");
const resultKicker = document.getElementById("result-kicker");
const resultTitle = document.getElementById("result-title");
const resultMessage = document.getElementById("result-message");
const resultScore = document.getElementById("result-score");
const resultTime = document.getElementById("result-time");
const resultLives = document.getElementById("result-lives");
const retryButton = document.getElementById("retry-button");
const nextLevelButton = document.getElementById("next-level-button");

let damageFlashTimeoutId = 0;
let lastRenderedTimerText = "";
let lastCurrentHudKey = "";
let lastDepthHudKey = "";
let lastRhythmUiKey = "";
let audioContext = null;

function ensureAudioContext() {
  if (audioContext) {
    if (audioContext.state === "suspended") {
      audioContext.resume().catch(() => {});
    }
    return audioContext;
  }
  const AudioCtor = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtor) {
    return null;
  }
  try {
    audioContext = new AudioCtor();
  } catch {
    audioContext = null;
  }
  return audioContext;
}

function playTone(freqStart, freqEnd, durationSec, type = "sine", peakGain = 0.08, delaySec = 0) {
  const ctx = ensureAudioContext();
  if (!ctx) {
    return;
  }
  try {
    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), now + durationSec);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  } catch {
    // Ignore audio errors if blocked or unsupported
  }
}

function playSoundEffect(effectType) {
  if (effectType === "engage") {
    playTone(520, 780, 0.14, "sine", 0.075);
  } else if (effectType === "disengage") {
    playTone(480, 310, 0.14, "triangle", 0.065);
  } else if (effectType === "beat_open") {
    playTone(680, 680, 0.055, "sine", 0.045);
  } else if (effectType === "rhythm_hit") {
    playTone(587, 880, 0.2, "sine", 0.09);
    playTone(880, 1174, 0.22, "triangle", 0.06, 0.07);
  } else if (effectType === "pulse_ok") {
    playTone(523, 784, 0.24, "sine", 0.09);
  } else if (effectType === "unlock") {
    playTone(523, 523, 0.18, "sine", 0.085, 0);
    playTone(659, 659, 0.18, "sine", 0.085, 0.09);
    playTone(784, 784, 0.2, "sine", 0.085, 0.18);
    playTone(1046, 1046, 0.42, "triangle", 0.095, 0.28);
  } else if (effectType === "error") {
    playTone(210, 130, 0.24, "sawtooth", 0.065);
    playTone(155, 110, 0.22, "triangle", 0.06, 0.04);
  }
}

let activeInputMode = window.matchMedia && window.matchMedia("(hover: none), (pointer: coarse)").matches
  ? "touch"
  : "keyboard";
let lastTouchButtonStateKey = "";
let lastTutorialUiKey = "";

const INTERACTION_SPARKS = Array.from({ length: 24 }, () => ({
  active: false,
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  radius: 1.5,
  life: 0,
  maxLife: 0.4,
  colorMode: "engaged"
}));

const PLAYER_WAKE_BUBBLES = Array.from({ length: 14 }, () => ({
  active: false,
  x: 0,
  y: 0,
  vx: 0,
  vy: 0,
  radius: 1.5,
  life: 0,
  maxLife: 0.65
}));
let wakeSpawnCooldown = 0;

let viewWidth = 0;
let viewHeight = 0;

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return function nextRandom() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = createSeededRandom(1158);

const LIGHT_SHAFTS = [
  { x: 0.14, width: 0.09, tilt: 0.08, speed: 0.19, phase: 0.2, alpha: 0.085 },
  { x: 0.34, width: 0.12, tilt: 0.06, speed: 0.14, phase: 1.7, alpha: 0.11 },
  { x: 0.56, width: 0.1, tilt: 0.05, speed: 0.22, phase: 3.1, alpha: 0.095 },
  { x: 0.77, width: 0.11, tilt: 0.07, speed: 0.16, phase: 4.5, alpha: 0.08 },
  { x: 0.91, width: 0.07, tilt: 0.09, speed: 0.21, phase: 5.4, alpha: 0.06 }
];

const PLANKTON_COLORS = [
  { r: 120, g: 255, b: 232 },
  { r: 78, g: 242, b: 198 },
  { r: 92, g: 218, b: 255 },
  { r: 175, g: 255, b: 238 },
  { r: 255, g: 132, b: 184 },
  { r: 255, g: 204, b: 128 }
];

const PLANKTON_PARTICLES = Array.from({ length: 62 }, (_, index) => {
  const depth = 0.25 + random() * 0.75;
  let colorIndex = Math.floor(random() * 4);
  if (index % 11 === 0) {
    colorIndex = 4;
  } else if (index % 17 === 0) {
    colorIndex = 5;
  }
  return {
    x: random(),
    y: 0.06 + random() * 0.86,
    radius: 0.85 + depth * 1.85,
    depth,
    driftX: (random() - 0.5) * 0.011,
    driftY: -0.004 - random() * 0.01,
    swayAmp: 0.004 + random() * 0.012,
    swayFreq: 0.35 + random() * 0.75,
    pulseFreq: 0.8 + random() * 1.6,
    phase: random() * Math.PI * 2,
    color: PLANKTON_COLORS[colorIndex]
  };
});

const MARINE_SNOW = Array.from({ length: 42 }, () => ({
  x: random(),
  y: 0.04 + random() * 0.9,
  radius: 0.55 + random() * 0.85,
  driftX: 0.004 + random() * 0.008,
  driftY: -0.002 + (random() - 0.5) * 0.004,
  swayAmp: 0.003 + random() * 0.006,
  swayFreq: 0.3 + random() * 0.6,
  phase: random() * Math.PI * 2,
  alpha: 0.09 + random() * 0.14
}));

const BUBBLE_STREAM_ANCHORS = [0.155, 0.295, 0.69, 0.855];

const RISING_BUBBLES = Array.from({ length: 26 }, (_, index) => {
  const isStreamBubble = index < 14;
  const anchorX = isStreamBubble
    ? BUBBLE_STREAM_ANCHORS[index % BUBBLE_STREAM_ANCHORS.length] + (random() - 0.5) * 0.024
    : 0.06 + random() * 0.88;
  return {
    x: anchorX,
    yOffset: random(),
    speed: isStreamBubble ? 0.032 + random() * 0.035 : 0.02 + random() * 0.028,
    radius: isStreamBubble ? 1.4 + random() * 2.6 : 1.7 + random() * 3.4,
    wobbleAmp: 0.0035 + random() * 0.0075,
    wobbleFreq: 1.0 + random() * 1.6,
    phase: random() * Math.PI * 2,
    alpha: isStreamBubble ? 0.2 + random() * 0.22 : 0.14 + random() * 0.18,
    maxRise: isStreamBubble ? 0.93 : 0.91
  };
});

const REEF_GLOW_ZONES = [
  { x: 0.13, y: 0.9, r: 0.24, color: "255, 112, 174", baseAlpha: 0.14, speed: 1.1, phase: 0.2 },
  { x: 0.27, y: 0.93, r: 0.19, color: "82, 255, 224", baseAlpha: 0.15, speed: 0.9, phase: 1.6 },
  { x: 0.72, y: 0.93, r: 0.2, color: "82, 232, 255", baseAlpha: 0.14, speed: 1.05, phase: 2.9 },
  { x: 0.86, y: 0.89, r: 0.25, color: "78, 255, 218", baseAlpha: 0.16, speed: 0.85, phase: 4.1 }
];

const SEA_FANS = [
  { x: 0.065, y: 0.84, height: 0.15, primary: "#935fe6", glow: "#d8b4ff", phase: 0.3, ribs: 8 },
  { x: 0.205, y: 0.885, height: 0.145, primary: "#22b8aa", glow: "#72ffe8", phase: 1.4, ribs: 9 },
  { x: 0.785, y: 0.88, height: 0.155, primary: "#1ca5c2", glow: "#68f0ff", phase: 2.6, ribs: 9 },
  { x: 0.925, y: 0.835, height: 0.145, primary: "#d9508c", glow: "#ff9cc8", phase: 3.8, ribs: 8 }
];

const KELP_CLUSTERS = [
  { x: 0.032, y: 0.91, height: 0.32, blades: 3, base: "#073642", hue: "#19b8a2", glow: "#76ffe6", frondColor: "#2ce0c2" },
  { x: 0.165, y: 0.915, height: 0.21, blades: 2, base: "#06333f", hue: "#189e95", glow: "#58f2d4", frondColor: "#2bc9b3" },
  { x: 0.755, y: 0.915, height: 0.2, blades: 2, base: "#06333f", hue: "#19a79b", glow: "#5ef5d8", frondColor: "#2fd1ba" },
  { x: 0.968, y: 0.9, height: 0.34, blades: 3, base: "#073642", hue: "#1bb8a6", glow: "#72ffe8", frondColor: "#33e3c8" }
];

const SEA_FERNS = [
  { x: 0.095, y: 0.925, height: 0.13, lean: -0.28, stem: "#178b88", leaf: "#4ef5cb", phase: 0.5 },
  { x: 0.245, y: 0.94, height: 0.105, lean: 0.24, stem: "#197f96", leaf: "#5ce2ff", phase: 1.9 },
  { x: 0.725, y: 0.94, height: 0.105, lean: -0.22, stem: "#16858b", leaf: "#59f7ce", phase: 3.1 },
  { x: 0.895, y: 0.925, height: 0.135, lean: 0.28, stem: "#198c84", leaf: "#6cf8e3", phase: 4.4 }
];

const PLATE_CORALS = [
  { x: 0.04, y: 0.88, width: 0.085, tiers: 3, body: "#145d6e", rim: "#5effdc", glow: "rgba(94, 255, 220, 0.22)" },
  { x: 0.95, y: 0.87, width: 0.09, tiers: 3, body: "#6e2959", rim: "#ff8ec2", glow: "rgba(255, 142, 194, 0.2)" }
];

const STAGHORN_CORALS = [
  { x: 0.195, y: 0.955, height: 0.13, body: "#f08556", tip: "#ffd38c", glow: "rgba(255, 178, 108, 0.24)", phase: 0.9 },
  { x: 0.795, y: 0.95, height: 0.145, body: "#8c61eb", tip: "#d5baff", glow: "rgba(182, 140, 255, 0.24)", phase: 2.4 }
];

const BRAIN_CORALS = [
  { x: 0.255, y: 0.955, rx: 0.036, ry: 0.044, base: "#125c6b", ridge: "#5bf5d4", phase: 0.7 },
  { x: 0.74, y: 0.955, rx: 0.034, ry: 0.04, base: "#782b59", ridge: "#ff8abf", phase: 2.2 }
];

const TUBE_SPONGES = [
  { x: 0.295, y: 0.955, scale: 0.085, tubes: 4, body: "#146e78", rim: "#5effdc" },
  { x: 0.69, y: 0.95, scale: 0.08, tubes: 3, body: "#126373", rim: "#4ee3ff" },
  { x: 0.915, y: 0.955, scale: 0.11, tubes: 5, body: "#157a7e", rim: "#6cf8e3" }
];

const SEA_ANEMONES = [
  { x: 0.085, y: 0.96, width: 0.045, height: 0.048, tentacles: 9, stalk: "#66284d", tip: "#ff85be", phase: 0.4 },
  { x: 0.355, y: 0.968, width: 0.038, height: 0.038, tentacles: 7, stalk: "#145e66", tip: "#6cf8e3", phase: 1.8 },
  { x: 0.625, y: 0.968, width: 0.036, height: 0.036, tentacles: 7, stalk: "#694127", tip: "#ffd07b", phase: 3.1 },
  { x: 0.87, y: 0.962, width: 0.044, height: 0.046, tentacles: 8, stalk: "#17666b", tip: "#74ffe9", phase: 4.5 }
];

const SEABED_POLYPS = [
  { x: 0.04, y: 0.962, count: 5, size: 0.015, color: "#6cf8e3", phase: 0.4 },
  { x: 0.16, y: 0.965, count: 4, size: 0.013, color: "#ff78ad", phase: 1.5 },
  { x: 0.41, y: 0.968, count: 4, size: 0.011, color: "#5ef7c2", phase: 2.3 },
  { x: 0.5, y: 0.97, count: 5, size: 0.01, color: "#5ce2ff", phase: 3.1 },
  { x: 0.58, y: 0.968, count: 4, size: 0.011, color: "#ffd282", phase: 3.9 },
  { x: 0.77, y: 0.965, count: 5, size: 0.014, color: "#ff7db0", phase: 5.2 }
];

const REEF_ROCKS = [
  { x: 0.055, y: 0.955, rx: 0.075, ry: 0.045, dark: "#031b26", mid: "#073445", rim: "rgba(96, 248, 224, 0.25)" },
  { x: 0.22, y: 0.97, rx: 0.06, ry: 0.035, dark: "#031a24", mid: "#073040", rim: "rgba(88, 232, 212, 0.2)" },
  { x: 0.46, y: 0.985, rx: 0.05, ry: 0.022, dark: "#02161f", mid: "#052735", rim: "rgba(84, 218, 206, 0.14)" },
  { x: 0.755, y: 0.968, rx: 0.065, ry: 0.036, dark: "#031a24", mid: "#073040", rim: "rgba(94, 236, 222, 0.2)" },
  { x: 0.935, y: 0.95, rx: 0.085, ry: 0.048, dark: "#031b26", mid: "#08384a", rim: "rgba(108, 248, 227, 0.28)" }
];

function resizeCanvas() {
  const bounds = canvas.getBoundingClientRect();
  const pixelRatio = window.devicePixelRatio || 1;

  viewWidth = Math.max(1, bounds.width);
  viewHeight = Math.max(1, bounds.height);
  canvas.width = Math.round(viewWidth * pixelRatio);
  canvas.height = Math.round(viewHeight * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
}

function drawWaterColumn(time) {
  const water = context.createLinearGradient(0, 0, 0, viewHeight);
  water.addColorStop(0, "#031523");
  water.addColorStop(0.28, "#052d40");
  water.addColorStop(0.64, "#064959");
  water.addColorStop(1, "#031b27");
  context.fillStyle = water;
  context.fillRect(0, 0, viewWidth, viewHeight);

  const driftX = Math.sin(time * 0.22) * 0.04;
  const surfacePulse = 0.21 + Math.sin(time * 0.45) * 0.03;
  const surfaceGlow = context.createRadialGradient(
    viewWidth * (0.48 + driftX),
    viewHeight * -0.05,
    viewWidth * 0.05,
    viewWidth * (0.48 + driftX),
    viewHeight * 0.2,
    viewWidth * 0.74
  );
  surfaceGlow.addColorStop(0, `rgba(112, 252, 228, ${surfacePulse})`);
  surfaceGlow.addColorStop(0.45, "rgba(38, 178, 178, 0.1)");
  surfaceGlow.addColorStop(1, "rgba(3, 27, 39, 0)");
  context.fillStyle = surfaceGlow;
  context.fillRect(0, 0, viewWidth, viewHeight);

  const reefGlow = context.createRadialGradient(
    viewWidth * 0.5,
    viewHeight * 0.94,
    viewWidth * 0.04,
    viewWidth * 0.5,
    viewHeight * 0.88,
    viewWidth * 0.65
  );
  const pulse = 0.15 + Math.sin(time * 0.7) * 0.025;
  reefGlow.addColorStop(0, `rgba(64, 240, 214, ${pulse})`);
  reefGlow.addColorStop(0.55, "rgba(22, 134, 140, 0.08)");
  reefGlow.addColorStop(1, "rgba(3, 27, 39, 0)");
  context.fillStyle = reefGlow;
  context.fillRect(0, viewHeight * 0.35, viewWidth, viewHeight * 0.65);
}

function drawSurfaceCaustics(time) {
  context.save();
  context.globalCompositeOperation = "screen";

  // Soft overhead refraction sheen
  const topSheen = context.createLinearGradient(0, 0, 0, viewHeight * 0.14);
  topSheen.addColorStop(0, "rgba(134, 255, 236, 0.11)");
  topSheen.addColorStop(1, "rgba(134, 255, 236, 0)");
  context.fillStyle = topSheen;
  context.fillRect(0, 0, viewWidth, viewHeight * 0.14);

  for (let band = 0; band < 4; band += 1) {
    const yBase = viewHeight * (0.02 + band * 0.027);
    const alpha = 0.065 - band * 0.013;
    context.strokeStyle = `rgba(154, 255, 238, ${alpha})`;
    context.lineWidth = Math.max(1.4, viewHeight * (0.011 - band * 0.002));
    context.beginPath();

    const segments = 20;
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const x = t * viewWidth;
      const wave =
        Math.sin(t * 7 + time * (0.65 + band * 0.18) + band * 1.4) * viewHeight * 0.009 +
        Math.cos(t * 13 - time * 0.45 + band) * viewHeight * 0.0045;
      const y = yBase + wave;
      if (i === 0) {
        context.moveTo(x, y);
      } else {
        context.lineTo(x, y);
      }
    }
    context.stroke();
  }
  context.restore();
}

function drawLightShafts(time) {
  context.save();
  context.globalCompositeOperation = "screen";

  for (const shaft of LIGHT_SHAFTS) {
    const sway = Math.sin(time * shaft.speed + shaft.phase) * viewWidth * 0.03;
    const topCenter = viewWidth * shaft.x + sway;
    const topHalfWidth = viewWidth * shaft.width * 0.28;
    const bottomCenter = topCenter + viewWidth * shaft.tilt + sway * 0.45;
    const bottomHalfWidth = viewWidth * shaft.width * 1.16;
    const shaftBottom = viewHeight * 0.84;

    const shimmer = 0.82 + 0.18 * Math.sin(time * (shaft.speed * 2.1) + shaft.phase);

    // Outer diffuse blue-green volumetric shaft
    const rayGradient = context.createLinearGradient(topCenter, 0, bottomCenter, shaftBottom);
    rayGradient.addColorStop(0, `rgba(144, 255, 236, ${shaft.alpha * shimmer})`);
    rayGradient.addColorStop(0.42, `rgba(74, 224, 210, ${shaft.alpha * 0.5 * shimmer})`);
    rayGradient.addColorStop(1, "rgba(20, 110, 128, 0)");

    context.fillStyle = rayGradient;
    context.beginPath();
    context.moveTo(topCenter - topHalfWidth, 0);
    context.lineTo(topCenter + topHalfWidth, 0);
    context.lineTo(bottomCenter + bottomHalfWidth, shaftBottom);
    context.lineTo(bottomCenter - bottomHalfWidth, shaftBottom);
    context.closePath();
    context.fill();

    // Inner focused caustic core beam
    const coreGradient = context.createLinearGradient(topCenter, 0, bottomCenter, shaftBottom * 0.82);
    coreGradient.addColorStop(0, `rgba(195, 255, 245, ${shaft.alpha * 0.55 * shimmer})`);
    coreGradient.addColorStop(0.5, `rgba(110, 245, 225, ${shaft.alpha * 0.22 * shimmer})`);
    coreGradient.addColorStop(1, "rgba(40, 180, 180, 0)");

    context.fillStyle = coreGradient;
    context.beginPath();
    context.moveTo(topCenter - topHalfWidth * 0.45, 0);
    context.lineTo(topCenter + topHalfWidth * 0.45, 0);
    context.lineTo(bottomCenter + bottomHalfWidth * 0.42, shaftBottom * 0.82);
    context.lineTo(bottomCenter - bottomHalfWidth * 0.42, shaftBottom * 0.82);
    context.closePath();
    context.fill();
  }

  context.restore();
}

function drawDistantReefLayer(time) {
  context.save();

  const ridgeGrad = context.createLinearGradient(0, viewHeight * 0.62, 0, viewHeight);
  ridgeGrad.addColorStop(0, "#073547");
  ridgeGrad.addColorStop(0.55, "#052736");
  ridgeGrad.addColorStop(1, "#031824");
  context.fillStyle = ridgeGrad;

  context.beginPath();
  context.moveTo(0, viewHeight * 0.74);
  context.bezierCurveTo(
    viewWidth * 0.1, viewHeight * 0.63,
    viewWidth * 0.21, viewHeight * 0.74,
    viewWidth * 0.32, viewHeight * 0.82
  );
  context.bezierCurveTo(
    viewWidth * 0.44, viewHeight * 0.88,
    viewWidth * 0.56, viewHeight * 0.87,
    viewWidth * 0.68, viewHeight * 0.81
  );
  context.bezierCurveTo(
    viewWidth * 0.79, viewHeight * 0.75,
    viewWidth * 0.9, viewHeight * 0.62,
    viewWidth, viewHeight * 0.72
  );
  context.lineTo(viewWidth, viewHeight);
  context.lineTo(0, viewHeight);
  context.closePath();
  context.fill();

  const distantSpires = [
    { x: 0.06, y: 0.69, h: 0.1, branches: 3 },
    { x: 0.16, y: 0.72, h: 0.085, branches: 3 },
    { x: 0.78, y: 0.75, h: 0.08, branches: 3 },
    { x: 0.91, y: 0.68, h: 0.11, branches: 4 }
  ];

  context.strokeStyle = "rgba(42, 162, 168, 0.28)";
  context.lineCap = "round";
  context.lineWidth = Math.max(2, viewWidth * 0.005);

  for (const spire of distantSpires) {
    const baseX = spire.x * viewWidth;
    const baseY = spire.y * viewHeight;
    const height = spire.h * viewHeight;
    const sway = Math.sin(time * 0.5 + spire.x * 10) * viewWidth * 0.003;

    for (let i = 0; i < spire.branches; i += 1) {
      const offsetRatio = spire.branches === 1 ? 0 : (i / (spire.branches - 1) - 0.5) * 2;
      const tipX = baseX + offsetRatio * height * 0.45 + sway;
      const tipY = baseY - height * (1 - Math.abs(offsetRatio) * 0.25);
      context.beginPath();
      context.moveTo(baseX + offsetRatio * height * 0.12, baseY + viewHeight * 0.03);
      context.quadraticCurveTo(
        baseX + offsetRatio * height * 0.24,
        baseY - height * 0.48,
        tipX,
        tipY
      );
      context.stroke();
    }
  }

  const depthHaze = context.createLinearGradient(0, viewHeight * 0.6, 0, viewHeight * 0.92);
  depthHaze.addColorStop(0, "rgba(6, 58, 74, 0)");
  depthHaze.addColorStop(0.55, "rgba(7, 68, 82, 0.26)");
  depthHaze.addColorStop(1, "rgba(4, 34, 48, 0.12)");
  context.fillStyle = depthHaze;
  context.fillRect(0, viewHeight * 0.6, viewWidth, viewHeight * 0.32);

  context.restore();
}

function drawSeaFan(fan, time) {
  const x = fan.x * viewWidth;
  const baseline = fan.y * viewHeight;
  const height = fan.height * viewHeight;

  context.save();
  const sway = Math.sin(time * 0.85 + fan.phase) * height * 0.055;
  const pulse = 0.72 + 0.28 * Math.sin(time * 1.5 + fan.phase);

  // Soft bioluminescent aura behind fan
  const aura = context.createRadialGradient(
    x + sway * 0.5,
    baseline - height * 0.55,
    height * 0.05,
    x + sway * 0.5,
    baseline - height * 0.55,
    height * 0.9
  );
  aura.addColorStop(0, fan.glow);
  aura.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.globalAlpha = 0.2;
  context.fillStyle = aura;
  context.beginPath();
  context.arc(x + sway * 0.5, baseline - height * 0.55, height * 0.9, 0, Math.PI * 2);
  context.fill();

  context.strokeStyle = fan.primary;
  context.lineCap = "round";

  const ribs = fan.ribs;
  const midPoints = [];
  const tipPoints = [];

  for (let i = 0; i < ribs; i += 1) {
    const ratio = (i / (ribs - 1)) * 2 - 1;
    const ribHeight = height * (1 - Math.abs(ratio) * 0.26);
    const midX = x + ratio * height * 0.28 + sway * 0.45;
    const midY = baseline - ribHeight * 0.56;
    const tipX = x + ratio * height * 0.52 + sway;
    const tipY = baseline - ribHeight;

    midPoints.push({ x: midX, y: midY });
    tipPoints.push({ x: tipX, y: tipY });

    context.globalAlpha = 0.88;
    context.lineWidth = Math.max(1.5, viewWidth * 0.003);
    context.beginPath();
    context.moveTo(x, baseline);
    context.quadraticCurveTo(midX, midY, tipX, tipY);
    context.stroke();

    // Secondary lacy twig fork
    const forkDir = ratio >= 0 ? 1 : -1;
    const subX = tipX + forkDir * height * 0.1;
    const subY = tipY + height * 0.13;
    context.lineWidth = Math.max(0.9, viewWidth * 0.0017);
    context.beginPath();
    context.moveTo(midX, midY);
    context.quadraticCurveTo(midX + ratio * height * 0.09, midY - height * 0.15, subX, subY);
    context.stroke();
  }

  // Reticulated cross-vein arcs linking adjacent ribs
  context.globalAlpha = 0.42;
  context.lineWidth = Math.max(0.8, viewWidth * 0.0013);
  for (let i = 0; i < ribs - 1; i += 1) {
    const m1 = midPoints[i];
    const m2 = midPoints[i + 1];
    const t1 = tipPoints[i];
    const t2 = tipPoints[i + 1];

    context.beginPath();
    context.moveTo(m1.x, m1.y);
    context.lineTo(m2.x, m2.y);
    context.stroke();

    context.beginPath();
    context.moveTo((m1.x + t1.x) * 0.5, (m1.y + t1.y) * 0.5);
    context.lineTo((m2.x + t2.x) * 0.5, (m2.y + t2.y) * 0.5);
    context.stroke();
  }

  // Glowing bioluminescent polyp nodes along outer edge
  context.globalAlpha = pulse;
  context.fillStyle = fan.glow;
  const tipRadius = Math.max(1.5, viewWidth * 0.0028);
  for (const pt of tipPoints) {
    context.beginPath();
    context.arc(pt.x, pt.y, tipRadius, 0, Math.PI * 2);
    context.fill();
  }

  context.restore();
}

function drawKelpCluster(cluster, time) {
  const baseX = cluster.x * viewWidth;
  const baseY = cluster.y * viewHeight;
  const maxH = cluster.height * viewHeight;

  context.save();
  context.lineCap = "round";

  for (let b = 0; b < cluster.blades; b += 1) {
    const spreadIndex = b - (cluster.blades - 1) / 2;
    const offset = spreadIndex * viewWidth * 0.014;
    const bladeH = maxH * (1 - Math.abs(spreadIndex) * 0.17);
    const sway1 = Math.sin(time * 1.15 + cluster.x * 12 + b * 1.3) * viewWidth * 0.017;
    const sway2 = Math.cos(time * 0.9 + cluster.x * 8 + b) * viewWidth * 0.024;

    const grad = context.createLinearGradient(baseX + offset, baseY, baseX + offset + sway2, baseY - bladeH);
    grad.addColorStop(0, cluster.base);
    grad.addColorStop(0.55, cluster.hue);
    grad.addColorStop(1, cluster.glow);

    context.strokeStyle = grad;
    context.lineWidth = Math.max(2, viewWidth * 0.0052);
    context.beginPath();
    context.moveTo(baseX + offset, baseY);
    context.bezierCurveTo(
      baseX + offset + sway1,
      baseY - bladeH * 0.35,
      baseX + offset - sway1 * 0.55,
      baseY - bladeH * 0.72,
      baseX + offset + sway2,
      baseY - bladeH
    );
    context.stroke();

    // Leaf fronds & tiny glowing bladders along each kelp stalk
    const frondCount = 4;
    for (let f = 1; f <= frondCount; f += 1) {
      const t = f / (frondCount + 0.6);
      const side = f % 2 === 0 ? 1 : -1;
      const fx = baseX + offset + sway1 * (1 - t) + sway2 * t * 0.85;
      const fy = baseY - bladeH * t;
      const leafLen = viewWidth * (0.022 - t * 0.006);
      const leafSway = Math.sin(time * 1.8 + f + b) * viewWidth * 0.004;

      context.fillStyle = cluster.frondColor;
      context.globalAlpha = 0.65;
      context.beginPath();
      context.moveTo(fx, fy);
      context.quadraticCurveTo(
        fx + side * leafLen * 0.6,
        fy - leafLen * 0.45 + leafSway,
        fx + side * leafLen,
        fy - leafLen * 0.15 + leafSway
      );
      context.quadraticCurveTo(
        fx + side * leafLen * 0.45,
        fy + leafLen * 0.18 + leafSway,
        fx,
        fy
      );
      context.fill();

      context.globalAlpha = 0.85;
      context.fillStyle = cluster.glow;
      context.beginPath();
      context.arc(fx + side * viewWidth * 0.003, fy, Math.max(1.2, viewWidth * 0.002), 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  context.restore();
}

function drawSeaFern(fern, time) {
  const baseX = fern.x * viewWidth;
  const baseY = fern.y * viewHeight;
  const height = fern.height * viewHeight;
  const sway = Math.sin(time * 1.3 + fern.phase) * height * 0.08;
  const tipX = baseX + fern.lean * height + sway;
  const tipY = baseY - height;
  const ctrlX = baseX + fern.lean * height * 0.38 + sway * 0.45;
  const ctrlY = baseY - height * 0.56;

  context.save();
  context.lineCap = "round";
  context.strokeStyle = fern.stem;
  context.lineWidth = Math.max(1.6, viewWidth * 0.003);
  context.beginPath();
  context.moveTo(baseX, baseY);
  context.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
  context.stroke();

  const pairs = 7;
  for (let i = 1; i <= pairs; i += 1) {
    const t = i / (pairs + 1);
    const inv = 1 - t;
    const sx = inv * inv * baseX + 2 * inv * t * ctrlX + t * t * tipX;
    const sy = inv * inv * baseY + 2 * inv * t * ctrlY + t * t * tipY;
    const frondLen = height * (0.24 - t * 0.11);

    context.strokeStyle = fern.leaf;
    context.lineWidth = Math.max(1.1, viewWidth * 0.002);
    context.globalAlpha = 0.72 + (1 - t) * 0.2;

    for (const side of [-1, 1]) {
      context.beginPath();
      context.moveTo(sx, sy);
      context.quadraticCurveTo(
        sx + side * frondLen * 0.55,
        sy - frondLen * 0.42,
        sx + side * frondLen,
        sy - frondLen * 0.2
      );
      context.stroke();
    }
  }

  context.restore();
}

function drawPlateCoral(plate, time) {
  const baseX = plate.x * viewWidth;
  const baseY = plate.y * viewHeight;
  const baseW = plate.width * viewWidth;
  const pulse = 0.75 + 0.25 * Math.sin(time * 1.2 + plate.x * 10);

  context.save();
  const aura = context.createRadialGradient(
    baseX,
    baseY - baseW * 0.35,
    baseW * 0.1,
    baseX,
    baseY - baseW * 0.35,
    baseW * 1.15
  );
  aura.addColorStop(0, plate.glow);
  aura.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = aura;
  context.beginPath();
  context.arc(baseX, baseY - baseW * 0.35, baseW * 1.15, 0, Math.PI * 2);
  context.fill();

  for (let i = 0; i < plate.tiers; i += 1) {
    const progress = i / Math.max(1, plate.tiers - 1);
    const shelfW = baseW * (1 - progress * 0.38);
    const shelfH = shelfW * 0.24;
    const sx = baseX + (plate.x < 0.5 ? 1 : -1) * progress * baseW * 0.14;
    const sy = baseY - i * baseW * 0.24;

    context.fillStyle = plate.body;
    context.beginPath();
    context.ellipse(sx, sy, shelfW * 0.5, shelfH, 0, 0, Math.PI * 2);
    context.fill();

    context.globalAlpha = pulse;
    context.strokeStyle = plate.rim;
    context.lineWidth = Math.max(1.5, viewWidth * 0.0028);
    context.beginPath();
    context.ellipse(sx, sy - shelfH * 0.1, shelfW * 0.48, shelfH * 0.88, 0, Math.PI * 1.05, Math.PI * 1.95);
    context.stroke();
    context.globalAlpha = 1;
  }

  context.restore();
}

function drawMidgroundReef(time) {
  context.save();

  const midGrad = context.createLinearGradient(0, viewHeight * 0.74, 0, viewHeight);
  midGrad.addColorStop(0, "#052f3f");
  midGrad.addColorStop(0.5, "#042230");
  midGrad.addColorStop(1, "#02131d");
  context.fillStyle = midGrad;

  context.beginPath();
  context.moveTo(0, viewHeight * 0.8);
  context.bezierCurveTo(
    viewWidth * 0.12, viewHeight * 0.74,
    viewWidth * 0.24, viewHeight * 0.86,
    viewWidth * 0.38, viewHeight * 0.885
  );
  context.bezierCurveTo(
    viewWidth * 0.52, viewHeight * 0.905,
    viewWidth * 0.65, viewHeight * 0.895,
    viewWidth * 0.78, viewHeight * 0.845
  );
  context.bezierCurveTo(
    viewWidth * 0.88, viewHeight * 0.8,
    viewWidth * 0.94, viewHeight * 0.77,
    viewWidth, viewHeight * 0.78
  );
  context.lineTo(viewWidth, viewHeight);
  context.lineTo(0, viewHeight);
  context.closePath();
  context.fill();

  for (const plate of PLATE_CORALS) {
    drawPlateCoral(plate, time);
  }

  for (const cluster of KELP_CLUSTERS) {
    drawKelpCluster(cluster, time);
  }

  for (const fan of SEA_FANS) {
    drawSeaFan(fan, time);
  }

  context.restore();
}

function drawBrainCoral(dome, time) {
  const cx = dome.x * viewWidth;
  const cy = dome.y * viewHeight;
  const rx = dome.rx * viewWidth;
  const ry = dome.ry * viewHeight;
  const pulse = 0.68 + 0.32 * Math.sin(time * 1.3 + dome.phase);

  context.save();

  const bodyGrad = context.createRadialGradient(cx, cy - ry * 0.45, rx * 0.1, cx, cy - ry * 0.3, rx * 1.15);
  bodyGrad.addColorStop(0, dome.ridge);
  bodyGrad.addColorStop(0.35, dome.base);
  bodyGrad.addColorStop(1, "#031922");

  context.fillStyle = bodyGrad;
  context.beginPath();
  context.ellipse(cx, cy, rx, ry, 0, Math.PI, Math.PI * 2);
  context.closePath();
  context.fill();

  // Glowing labyrinthine ridges across the dome
  context.globalAlpha = pulse;
  context.strokeStyle = dome.ridge;
  context.lineWidth = Math.max(1.2, viewWidth * 0.0022);
  context.lineCap = "round";

  for (let row = 0; row < 3; row += 1) {
    const scale = 0.76 - row * 0.22;
    const yOff = cy - ry * (0.22 + row * 0.22);
    context.beginPath();
    context.moveTo(cx - rx * scale, yOff);
    context.bezierCurveTo(
      cx - rx * scale * 0.35, yOff - ry * 0.18,
      cx + rx * scale * 0.35, yOff + ry * 0.12,
      cx + rx * scale, yOff - ry * 0.05
    );
    context.stroke();
  }

  context.restore();
}

function drawStaghornCoral(stag, time) {
  const baseX = stag.x * viewWidth;
  const baseY = stag.y * viewHeight;
  const h = stag.height * viewHeight;
  const sway = Math.sin(time * 0.95 + stag.phase) * h * 0.03;
  const pulse = 0.72 + 0.28 * Math.sin(time * 1.7 + stag.phase);

  context.save();

  const aura = context.createRadialGradient(baseX, baseY - h * 0.5, h * 0.08, baseX, baseY - h * 0.5, h * 0.95);
  aura.addColorStop(0, stag.glow);
  aura.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = aura;
  context.beginPath();
  context.arc(baseX, baseY - h * 0.5, h * 0.95, 0, Math.PI * 2);
  context.fill();

  const arms = [
    { dx: -0.34, dy: 0.76, forkDx: -0.14, forkDy: 0.96 },
    { dx: -0.06, dy: 1.0, forkDx: 0.16, forkDy: 0.88 },
    { dx: 0.28, dy: 0.82, forkDx: 0.42, forkDy: 0.62 }
  ];

  context.strokeStyle = stag.body;
  context.lineCap = "round";

  for (const arm of arms) {
    const midX = baseX + arm.dx * h * 0.48 + sway * 0.5;
    const midY = baseY - arm.dy * h * 0.52;
    const tipX = baseX + arm.dx * h + sway;
    const tipY = baseY - arm.dy * h;
    const forkTipX = baseX + arm.forkDx * h + sway * 0.85;
    const forkTipY = baseY - arm.forkDy * h;

    context.lineWidth = Math.max(2.6, viewWidth * 0.0062);
    context.beginPath();
    context.moveTo(baseX, baseY);
    context.quadraticCurveTo(midX, midY, tipX, tipY);
    context.stroke();

    context.lineWidth = Math.max(2, viewWidth * 0.0044);
    context.beginPath();
    context.moveTo(midX, midY);
    context.quadraticCurveTo((midX + forkTipX) * 0.5, midY - h * 0.16, forkTipX, forkTipY);
    context.stroke();

    context.globalAlpha = pulse;
    context.fillStyle = stag.tip;
    context.beginPath();
    context.arc(tipX, tipY, Math.max(2, viewWidth * 0.0038), 0, Math.PI * 2);
    context.fill();

    context.beginPath();
    context.arc(forkTipX, forkTipY, Math.max(1.7, viewWidth * 0.0032), 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  context.restore();
}

function drawTubeSponges(sponge, time) {
  const baseX = sponge.x * viewWidth;
  const baseY = sponge.y * viewHeight;
  const maxHeight = sponge.scale * viewHeight;
  const pulse = 0.78 + 0.22 * Math.sin(time * 1.4 + sponge.x * 15);

  context.save();

  const groundGlow = context.createRadialGradient(
    baseX,
    baseY - maxHeight * 0.35,
    maxHeight * 0.08,
    baseX,
    baseY - maxHeight * 0.25,
    maxHeight * 1.15
  );
  groundGlow.addColorStop(0, "rgba(88, 255, 224, 0.22)");
  groundGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = groundGlow;
  context.beginPath();
  context.arc(baseX, baseY - maxHeight * 0.3, maxHeight * 1.15, 0, Math.PI * 2);
  context.fill();

  for (let i = 0; i < sponge.tubes; i += 1) {
    const spread = sponge.tubes === 1 ? 0 : (i / (sponge.tubes - 1) - 0.5) * 2;
    const tubeH = maxHeight * (1 - Math.abs(spread) * 0.32);
    const tubeW = Math.max(4, viewWidth * 0.011 * (1 - Math.abs(spread) * 0.18));
    const tx = baseX + spread * maxHeight * 0.52;
    const tilt = spread * maxHeight * 0.16;

    const bodyGrad = context.createLinearGradient(tx, baseY, tx + tilt, baseY - tubeH);
    bodyGrad.addColorStop(0, "#072c38");
    bodyGrad.addColorStop(0.65, sponge.body);
    bodyGrad.addColorStop(1, sponge.rim);

    context.strokeStyle = bodyGrad;
    context.lineWidth = tubeW;
    context.lineCap = "round";
    context.beginPath();
    context.moveTo(tx, baseY);
    context.quadraticCurveTo(tx + tilt * 0.4, baseY - tubeH * 0.55, tx + tilt, baseY - tubeH);
    context.stroke();

    context.globalAlpha = pulse;
    context.fillStyle = sponge.rim;
    context.beginPath();
    context.ellipse(tx + tilt, baseY - tubeH, tubeW * 0.45, tubeW * 0.22, 0, 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  context.restore();
}

function drawSeaAnemone(anemone, time) {
  const baseX = anemone.x * viewWidth;
  const baseY = anemone.y * viewHeight;
  const w = anemone.width * viewWidth;
  const h = anemone.height * viewHeight;

  context.save();

  // Fleshy base cushion
  context.fillStyle = anemone.stalk;
  context.beginPath();
  context.ellipse(baseX, baseY, w * 0.42, h * 0.26, 0, Math.PI, Math.PI * 2);
  context.closePath();
  context.fill();

  context.lineCap = "round";
  for (let i = 0; i < anemone.tentacles; i += 1) {
    const ratio = (i / (anemone.tentacles - 1)) * 2 - 1;
    const startX = baseX + ratio * w * 0.28;
    const tentacleH = h * (1 - Math.abs(ratio) * 0.22);
    const wave = Math.sin(time * 2.1 + anemone.phase + i * 0.8) * w * 0.11;
    const tipX = baseX + ratio * w * 0.56 + wave;
    const tipY = baseY - tentacleH;

    context.strokeStyle = anemone.stalk;
    context.lineWidth = Math.max(1.8, viewWidth * 0.0032);
    context.beginPath();
    context.moveTo(startX, baseY - h * 0.14);
    context.quadraticCurveTo(startX + ratio * w * 0.16, baseY - tentacleH * 0.62, tipX, tipY);
    context.stroke();

    const pulse = 0.68 + 0.32 * Math.sin(time * 2.4 + anemone.phase + i);
    context.globalAlpha = pulse;
    context.fillStyle = anemone.tip;
    context.beginPath();
    context.arc(tipX, tipY, Math.max(1.7, viewWidth * 0.0032), 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }

  context.restore();
}

function drawCoral(x, baseline, height, color, time = 0) {
  context.save();
  const sway = Math.sin(time * 0.9 + x * 0.02) * height * 0.025;
  const isWarmCoral = color.toLowerCase() === "#e65e91";
  const glowColor = isWarmCoral ? "#ff9ec4" : "#8cffe8";
  const haloColor = isWarmCoral ? "rgba(255, 110, 168, 0.24)" : "rgba(86, 255, 226, 0.24)";

  const halo = context.createRadialGradient(
    x,
    baseline - height * 0.55,
    height * 0.06,
    x,
    baseline - height * 0.55,
    height * 0.98
  );
  halo.addColorStop(0, haloColor);
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = halo;
  context.beginPath();
  context.arc(x, baseline - height * 0.55, height * 0.98, 0, Math.PI * 2);
  context.fill();

  context.strokeStyle = color;
  context.lineWidth = Math.max(3, viewWidth * 0.0085);
  context.lineCap = "round";
  context.shadowColor = color;
  context.shadowBlur = 16;

  for (let branch = -1; branch <= 1; branch += 1) {
    const startX = x + branch * height * 0.16;
    const branchHeight = height * (branch === 0 ? 1 : 0.74);
    const ctrlX = startX + branch * height * 0.08 + sway * 0.5;
    const ctrlY = baseline - branchHeight * 0.56;
    const tipX = startX + branch * height * 0.15 + sway;
    const tipY = baseline - branchHeight;

    context.beginPath();
    context.moveTo(startX, baseline);
    context.quadraticCurveTo(ctrlX, ctrlY, tipX, tipY);
    context.stroke();

    const forkStartX = (startX + tipX) * 0.52;
    const forkStartY = baseline - branchHeight * 0.52;
    const forkDir = branch === 0 ? 1 : branch;
    const forkTipX = forkStartX + forkDir * height * 0.17 + sway * 0.8;
    const forkTipY = baseline - branchHeight * 0.82;

    context.lineWidth = Math.max(2, viewWidth * 0.0055);
    context.beginPath();
    context.moveTo(forkStartX, forkStartY);
    context.quadraticCurveTo(
      forkStartX + forkDir * height * 0.08,
      forkStartY - branchHeight * 0.16,
      forkTipX,
      forkTipY
    );
    context.stroke();

    context.lineWidth = Math.max(3, viewWidth * 0.0085);

    const pulse = 0.72 + 0.28 * Math.sin(time * 1.8 + branch * 1.4 + x * 0.05);
    context.save();
    context.shadowBlur = 10;
    context.shadowColor = glowColor;
    context.globalAlpha = pulse;
    context.fillStyle = glowColor;
    context.beginPath();
    context.arc(tipX, tipY, Math.max(2.2, viewWidth * 0.0045), 0, Math.PI * 2);
    context.fill();

    context.beginPath();
    context.arc(forkTipX, forkTipY, Math.max(1.8, viewWidth * 0.0036), 0, Math.PI * 2);
    context.fill();
    context.restore();
  }

  context.restore();
}

function drawSeabedPolyps(polypCluster, time) {
  const baseX = polypCluster.x * viewWidth;
  const baseY = polypCluster.y * viewHeight;
  const stemH = polypCluster.size * viewHeight;

  context.save();
  for (let i = 0; i < polypCluster.count; i += 1) {
    const offsetRatio = (i / Math.max(1, polypCluster.count - 1) - 0.5) * 2;
    const px = baseX + offsetRatio * stemH * 1.4;
    const py = baseY - stemH * (0.7 + (1 - Math.abs(offsetRatio)) * 0.55);
    const sway = Math.sin(time * 1.6 + polypCluster.phase + i) * stemH * 0.18;
    const pulse = 0.55 + 0.45 * Math.sin(time * 2.1 + polypCluster.phase + i * 0.9);

    context.strokeStyle = "rgba(44, 185, 178, 0.55)";
    context.lineWidth = Math.max(1.2, viewWidth * 0.0022);
    context.beginPath();
    context.moveTo(px, baseY + viewHeight * 0.02);
    context.quadraticCurveTo(px + sway * 0.5, (baseY + py) * 0.5, px + sway, py);
    context.stroke();

    context.globalAlpha = pulse * 0.28;
    context.fillStyle = polypCluster.color;
    context.beginPath();
    context.arc(px + sway, py, stemH * 0.46, 0, Math.PI * 2);
    context.fill();

    context.globalAlpha = pulse;
    context.beginPath();
    context.arc(px + sway, py, Math.max(1.5, stemH * 0.18), 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }
  context.restore();
}

function drawReefRocks() {
  context.save();
  for (const rock of REEF_ROCKS) {
    const cx = rock.x * viewWidth;
    const cy = rock.y * viewHeight;
    const rx = rock.rx * viewWidth;
    const ry = rock.ry * viewHeight;

    const grad = context.createLinearGradient(cx, cy - ry, cx, cy + ry * 0.5);
    grad.addColorStop(0, rock.mid);
    grad.addColorStop(1, rock.dark);

    context.fillStyle = grad;
    context.beginPath();
    context.ellipse(cx, cy, rx, ry, 0, Math.PI * 0.92, Math.PI * 2.08);
    context.closePath();
    context.fill();

    context.strokeStyle = rock.rim;
    context.lineWidth = Math.max(1.2, viewHeight * 0.0024);
    context.beginPath();
    context.ellipse(cx, cy, rx * 0.96, ry * 0.95, 0, Math.PI * 1.1, Math.PI * 1.9);
    context.stroke();
  }
  context.restore();
}

function drawReefAccents(time) {
  context.save();

  // Bioluminescent pearl clam nestled on lower-left reef shelf
  const clamX = viewWidth * 0.155;
  const clamY = viewHeight * 0.968;
  const clamW = viewWidth * 0.032;
  const clamH = viewHeight * 0.018;
  const pearlPulse = 0.72 + 0.28 * Math.sin(time * 1.8);

  const pearlGlow = context.createRadialGradient(clamX, clamY - clamH * 0.4, 1, clamX, clamY - clamH * 0.4, clamW * 0.95);
  pearlGlow.addColorStop(0, `rgba(140, 255, 240, ${0.42 * pearlPulse})`);
  pearlGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = pearlGlow;
  context.beginPath();
  context.arc(clamX, clamY - clamH * 0.4, clamW * 0.95, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = "#195c70";
  context.beginPath();
  context.ellipse(clamX, clamY, clamW * 0.55, clamH * 0.42, 0, 0, Math.PI);
  context.fill();

  context.fillStyle = "#267e91";
  context.beginPath();
  context.ellipse(clamX, clamY - clamH * 0.55, clamW * 0.5, clamH * 0.36, -0.18, Math.PI, Math.PI * 2);
  context.fill();

  context.globalAlpha = pearlPulse;
  context.fillStyle = "#d8fff8";
  context.beginPath();
  context.arc(clamX, clamY - clamH * 0.22, Math.max(2.2, clamW * 0.14), 0, Math.PI * 2);
  context.fill();
  context.globalAlpha = 1;

  // Glowing coral starfish tucked on lower-right reef rock
  const starX = viewWidth * 0.845;
  const starY = viewHeight * 0.972;
  const starR = Math.max(6, viewWidth * 0.013);
  context.fillStyle = "#f27961";
  context.strokeStyle = "#ffc29e";
  context.lineWidth = 1;
  context.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const radius = i % 2 === 0 ? starR : starR * 0.42;
    const sx = starX + Math.cos(angle) * radius;
    const sy = starY + Math.sin(angle) * radius * 0.72;
    if (i === 0) {
      context.moveTo(sx, sy);
    } else {
      context.lineTo(sx, sy);
    }
  }
  context.closePath();
  context.fill();
  context.stroke();

  context.restore();
}

function traceSeabedRidge(seabedTop) {
  context.beginPath();
  context.moveTo(0, seabedTop);
  context.bezierCurveTo(
    viewWidth * 0.18, viewHeight * 0.835,
    viewWidth * 0.34, viewHeight * 0.945,
    viewWidth * 0.55, seabedTop + viewHeight * 0.015
  );
  context.bezierCurveTo(
    viewWidth * 0.74, viewHeight * 0.86,
    viewWidth * 0.86, viewHeight * 0.935,
    viewWidth, viewHeight * 0.865
  );
}

function drawForegroundSeabed(time) {
  const seabedTop = viewHeight * 0.895;

  context.save();
  const seabedGrad = context.createLinearGradient(0, viewHeight * 0.83, 0, viewHeight);
  seabedGrad.addColorStop(0, "#052d3c");
  seabedGrad.addColorStop(0.35, "#031e2a");
  seabedGrad.addColorStop(1, "#010f17");
  context.fillStyle = seabedGrad;

  traceSeabedRidge(seabedTop);
  context.lineTo(viewWidth, viewHeight);
  context.lineTo(0, viewHeight);
  context.closePath();
  context.fill();

  const rimGrad = context.createLinearGradient(0, 0, viewWidth, 0);
  rimGrad.addColorStop(0, "rgba(108, 248, 227, 0.25)");
  rimGrad.addColorStop(0.5, "rgba(92, 232, 212, 0.14)");
  rimGrad.addColorStop(1, "rgba(108, 248, 227, 0.28)");
  context.strokeStyle = rimGrad;
  context.lineWidth = Math.max(1.5, viewHeight * 0.003);
  traceSeabedRidge(seabedTop);
  context.stroke();
  context.restore();

  drawReefRocks();

  for (const dome of BRAIN_CORALS) {
    drawBrainCoral(dome, time);
  }

  for (const sponge of TUBE_SPONGES) {
    drawTubeSponges(sponge, time);
  }

  for (const fern of SEA_FERNS) {
    drawSeaFern(fern, time);
  }

  for (const stag of STAGHORN_CORALS) {
    drawStaghornCoral(stag, time);
  }

  drawCoral(viewWidth * 0.115, viewHeight, viewHeight * 0.21, "#e65e91", time);
  drawCoral(viewWidth * 0.845, viewHeight, viewHeight * 0.235, "#38c9b9", time);

  for (const anemone of SEA_ANEMONES) {
    drawSeaAnemone(anemone, time);
  }

  for (const polypCluster of SEABED_POLYPS) {
    drawSeabedPolyps(polypCluster, time);
  }

  drawReefAccents(time);
}

function drawSeabedCaustics(time) {
  context.save();
  context.globalCompositeOperation = "screen";

  for (let i = 0; i < 4; i += 1) {
    const cx = viewWidth * (0.22 + i * 0.19) + Math.sin(time * 0.45 + i * 1.7) * viewWidth * 0.035;
    const cy = viewHeight * (0.935 + (i % 2) * 0.02);
    const rx = viewWidth * (0.075 + 0.015 * Math.sin(time * 0.8 + i));
    const ry = viewHeight * 0.024;
    const alpha = 0.055 + 0.03 * Math.sin(time * 1.1 + i * 2.1);

    const causticGrad = context.createRadialGradient(cx, cy, 1, cx, cy, rx);
    causticGrad.addColorStop(0, `rgba(116, 255, 234, ${alpha})`);
    causticGrad.addColorStop(0.55, `rgba(62, 218, 206, ${alpha * 0.45})`);
    causticGrad.addColorStop(1, "rgba(0, 0, 0, 0)");

    context.fillStyle = causticGrad;
    context.beginPath();
    context.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    context.fill();
  }

  context.restore();
}

function drawReefGlowEffects(time) {
  context.save();
  context.globalCompositeOperation = "screen";

  for (const zone of REEF_GLOW_ZONES) {
    const cx = zone.x * viewWidth;
    const cy = zone.y * viewHeight;
    const radius = zone.r * viewWidth;
    const pulse = 0.72 + 0.28 * Math.sin(time * zone.speed + zone.phase);
    const alpha = zone.baseAlpha * pulse;

    const glow = context.createRadialGradient(cx, cy, radius * 0.05, cx, cy, radius);
    glow.addColorStop(0, `rgba(${zone.color}, ${alpha})`);
    glow.addColorStop(0.5, `rgba(${zone.color}, ${alpha * 0.35})`);
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");

    context.fillStyle = glow;
    context.beginPath();
    context.arc(cx, cy, radius, 0, Math.PI * 2);
    context.fill();
  }

  context.restore();
}

function drawBioluminescentParticles(time) {
  context.save();

  // Subtle distant marine snow drifting with horizontal current
  for (const speck of MARINE_SNOW) {
    const sx =
      ((speck.x + time * speck.driftX + Math.sin(time * speck.swayFreq + speck.phase) * speck.swayAmp) % 1 + 1) % 1;
    const sy = ((speck.y + time * speck.driftY) % 0.94 + 0.94) % 0.94;
    const twinkle = 0.65 + 0.35 * Math.sin(time * 1.2 + speck.phase);

    context.fillStyle = `rgba(176, 245, 238, ${speck.alpha * twinkle})`;
    context.beginPath();
    context.arc(sx * viewWidth, sy * viewHeight, speck.radius, 0, Math.PI * 2);
    context.fill();
  }

  for (const particle of PLANKTON_PARTICLES) {
    const px =
      ((particle.x + time * particle.driftX + Math.sin(time * particle.swayFreq + particle.phase) * particle.swayAmp) % 1 + 1) % 1;
    const py =
      ((particle.y + time * particle.driftY) % 0.92 + 0.92) % 0.92;

    const x = px * viewWidth;
    const y = py * viewHeight;
    const pulse = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(time * particle.pulseFreq + particle.phase));
    const baseAlpha = (0.18 + particle.depth * 0.48) * pulse;
    const { r, g, b } = particle.color;

    // Two-stage soft outer aura for smooth bioluminescent falloff
    context.fillStyle = `rgba(${r}, ${g}, ${b}, ${baseAlpha * 0.08})`;
    context.beginPath();
    context.arc(x, y, particle.radius * 3.8, 0, Math.PI * 2);
    context.fill();

    context.fillStyle = `rgba(${r}, ${g}, ${b}, ${baseAlpha * 0.2})`;
    context.beginPath();
    context.arc(x, y, particle.radius * 2.0, 0, Math.PI * 2);
    context.fill();

    // Crisp luminous core
    context.fillStyle = `rgba(${r}, ${g}, ${b}, ${baseAlpha})`;
    context.beginPath();
    context.arc(x, y, particle.radius * 0.85, 0, Math.PI * 2);
    context.fill();
  }

  context.restore();
}

function drawRisingBubbles(time) {
  context.save();

  for (const bubble of RISING_BUBBLES) {
    const progress = (bubble.yOffset + time * bubble.speed) % 1;
    const y = (1 - progress) * viewHeight * bubble.maxRise;
    const wobble =
      Math.sin(time * bubble.wobbleFreq + bubble.phase) +
      0.38 * Math.cos(time * bubble.wobbleFreq * 1.7 + bubble.phase);
    const x = bubble.x * viewWidth + wobble * bubble.wobbleAmp * viewWidth;
    const scale = Math.min(1.25, Math.max(0.75, viewWidth / 760));
    const radius = bubble.radius * scale * (1 + progress * 0.22);
    const fade = Math.min(1, progress * 5.5) * Math.min(1, (1 - progress) * 4.5);
    const alpha = bubble.alpha * fade;

    if (alpha <= 0.01) {
      continue;
    }

    // Subtle translucent water-tint interior
    context.fillStyle = `rgba(148, 255, 244, ${alpha * 0.16})`;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.fill();

    // Iridescent rim
    context.strokeStyle = `rgba(182, 255, 246, ${alpha})`;
    context.lineWidth = Math.max(0.85, radius * 0.22);
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.stroke();

    // Soft lower-right internal bounce arc
    context.strokeStyle = `rgba(116, 242, 224, ${alpha * 0.55})`;
    context.lineWidth = Math.max(0.65, radius * 0.14);
    context.beginPath();
    context.arc(x, y, radius * 0.72, Math.PI * 0.1, Math.PI * 0.55);
    context.stroke();

    // Upper-left specular highlight
    context.fillStyle = `rgba(232, 255, 253, ${alpha * 1.2})`;
    context.beginPath();
    context.arc(x - radius * 0.34, y - radius * 0.34, Math.max(0.75, radius * 0.24), 0, Math.PI * 2);
    context.fill();
  }

  context.restore();
}

function drawAtmosphericVignette() {
  const vignette = context.createRadialGradient(
    viewWidth * 0.5,
    viewHeight * 0.48,
    viewWidth * 0.22,
    viewWidth * 0.5,
    viewHeight * 0.5,
    viewWidth * 0.72
  );
  vignette.addColorStop(0, "rgba(2, 16, 26, 0)");
  vignette.addColorStop(0.75, "rgba(2, 16, 26, 0.14)");
  vignette.addColorStop(1, "rgba(1, 10, 18, 0.38)");

  context.fillStyle = vignette;
  context.fillRect(0, 0, viewWidth, viewHeight);
}

function drawAbyssalWaterColumn(time) {
  const water = context.createLinearGradient(0, 0, 0, viewHeight);
  water.addColorStop(0, "#01070f");
  water.addColorStop(0.28, "#021424");
  water.addColorStop(0.65, "#032234");
  water.addColorStop(1, "#010a14");
  context.fillStyle = water;
  context.fillRect(0, 0, viewWidth, viewHeight);

  // Faint twilight glow from far overhead
  const driftX = Math.sin(time * 0.18) * 0.03;
  const twilight = context.createRadialGradient(
    viewWidth * (0.5 + driftX),
    viewHeight * -0.1,
    viewWidth * 0.04,
    viewWidth * (0.5 + driftX),
    viewHeight * 0.16,
    viewWidth * 0.62
  );
  twilight.addColorStop(0, "rgba(64, 158, 212, 0.14)");
  twilight.addColorStop(0.5, "rgba(20, 74, 114, 0.07)");
  twilight.addColorStop(1, "rgba(1, 10, 20, 0)");
  context.fillStyle = twilight;
  context.fillRect(0, 0, viewWidth, viewHeight);

  // Hydrothermal trench vents & deep bioluminescent glow along floor
  const ventPositions = [0.2, 0.5, 0.8];
  for (let i = 0; i < ventPositions.length; i += 1) {
    const vx = viewWidth * ventPositions[i];
    const vy = viewHeight * 0.94;
    const pulse = 0.72 + 0.28 * Math.sin(time * 1.4 + i * 1.9);
    const ventGrad = context.createRadialGradient(vx, vy, 2, vx, vy - viewHeight * 0.05, viewWidth * 0.22);
    ventGrad.addColorStop(0, `rgba(68, 178, 232, ${0.16 * pulse})`);
    ventGrad.addColorStop(0.45, `rgba(38, 112, 168, ${0.08 * pulse})`);
    ventGrad.addColorStop(1, "rgba(1, 10, 20, 0)");
    context.fillStyle = ventGrad;
    context.fillRect(0, viewHeight * 0.5, viewWidth, viewHeight * 0.5);
  }
}

function drawBackground(time) {
  const isAbyssal = getCurrentLevelConfig().isAbyssal;
  if (isAbyssal) {
    drawAbyssalWaterColumn(time);
    context.save();
    context.globalAlpha = 0.28;
    drawLightShafts(time);
    context.restore();
  } else {
    drawWaterColumn(time);
    drawSurfaceCaustics(time);
    drawLightShafts(time);
  }

  drawDistantReefLayer(time);
  drawMidgroundReef(time);
  drawForegroundSeabed(time);
  if (!isAbyssal) {
    drawSeabedCaustics(time);
  }
  drawReefGlowEffects(time);

  if (isAbyssal) {
    const abyssTint = context.createLinearGradient(0, 0, 0, viewHeight);
    abyssTint.addColorStop(0, "rgba(2, 8, 20, 0.28)");
    abyssTint.addColorStop(0.6, "rgba(2, 12, 26, 0.2)");
    abyssTint.addColorStop(1, "rgba(1, 6, 16, 0.42)");
    context.fillStyle = abyssTint;
    context.fillRect(0, 0, viewWidth, viewHeight);
  }

  drawBioluminescentParticles(time);
  drawRisingBubbles(time);

  // Ambient coil light spill into surrounding water
  context.save();
  context.globalCompositeOperation = "screen";
  for (const coil of gameState.solenoids) {
    const glow = Math.max(coil.chargeGlow || 0, coil.engaged ? 0.55 : 0, Math.min(1, (coil.pulseGlowTimer || 0) * 1.1));
    if (glow <= 0.05) {
      continue;
    }
    const cx = coil.x * viewWidth;
    const cy = coil.y * viewHeight;
    const spillRadius = viewWidth * (0.11 + glow * 0.06);
    const spill = context.createRadialGradient(cx, cy, 4, cx, cy, spillRadius);
    if (isAbyssal) {
      spill.addColorStop(0, `rgba(116, 214, 255, ${0.14 * glow})`);
      spill.addColorStop(0.55, `rgba(56, 174, 232, ${0.06 * glow})`);
    } else {
      spill.addColorStop(0, `rgba(114, 252, 230, ${0.14 * glow})`);
      spill.addColorStop(0.55, `rgba(48, 206, 198, ${0.06 * glow})`);
    }
    spill.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.fillStyle = spill;
    context.beginPath();
    context.arc(cx, cy, spillRadius, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();

  drawAtmosphericVignette();
}

function getLatestDirectionOrder(direction) {
  let latestOrder = 0;
  for (const entry of heldMovementKeys.values()) {
    if (entry.direction === direction && entry.order > latestOrder) {
      latestOrder = entry.order;
    }
  }
  if (isTouchDirectionHeld(direction) && touchDirectionOrder > latestOrder) {
    latestOrder = touchDirectionOrder;
  }
  return latestOrder;
}

function getAxisInput(negativeDir, positiveDir) {
  const negOrder = getLatestDirectionOrder(negativeDir);
  const posOrder = getLatestDirectionOrder(positiveDir);
  if (negOrder === 0 && posOrder === 0) {
    return 0;
  }
  return posOrder >= negOrder ? 1 : -1;
}

function getMovementInput() {
  const x = getAxisInput("left", "right");
  const y = getAxisInput("up", "down");

  if (x === 0 && y === 0) {
    return { x: 0, y: 0 };
  }

  const magnitude = Math.hypot(x, y);
  return { x: x / magnitude, y: y / magnitude };
}

function getPlayableLimits(player) {
  return {
    minX: PLAY_BOUNDS.left + player.halfWidth,
    maxX: PLAY_BOUNDS.right - player.halfWidth,
    minY: PLAY_BOUNDS.top + player.halfHeight,
    maxY: PLAY_BOUNDS.bottom - player.halfHeight
  };
}

function spawnWakeBubble(x, y, dirX) {
  for (const bubble of PLAYER_WAKE_BUBBLES) {
    if (!bubble.active) {
      bubble.active = true;
      bubble.x = x;
      bubble.y = y + (Math.random() - 0.5) * 0.012;
      bubble.vx = -dirX * (0.04 + Math.random() * 0.03);
      bubble.vy = -0.025 - Math.random() * 0.03;
      bubble.radius = 1.4 + Math.random() * 1.8;
      bubble.life = 0;
      bubble.maxLife = 0.45 + Math.random() * 0.35;
      return;
    }
  }
}

function updatePlayer(deltaSeconds) {
  const player = gameState.player;
  player.invulnTimer = Math.max(0, player.invulnTimer - deltaSeconds);
  const input = getMovementInput();
  const hasInput = input.x !== 0 || input.y !== 0;
  const aspect = viewWidth / Math.max(1, viewHeight);

  const targetVx = input.x * player.maxSpeed;
  const targetVy = input.y * player.maxSpeed * aspect;
  const rate = (hasInput ? player.acceleration : player.damping) * deltaSeconds;
  const blend = 1 - Math.exp(-rate);

  player.vx += (targetVx - player.vx) * blend;
  player.vy += (targetVy - player.vy) * blend;

  if (!hasInput && Math.hypot(player.vx, player.vy) < 0.002) {
    player.vx = 0;
    player.vy = 0;
  }

  const levelConfig = getCurrentLevelConfig();
  const currentForceX = gameState.current.visualFlow * levelConfig.currentStrength;

  const prevX = player.x;
  const prevY = player.y;
  player.x += (player.vx + currentForceX) * deltaSeconds;
  player.y += player.vy * deltaSeconds;

  const limits = getPlayableLimits(player);
  if (player.x <= limits.minX) {
    player.x = limits.minX;
    if (player.vx < 0) {
      player.vx = 0;
    }
  } else if (player.x >= limits.maxX) {
    player.x = limits.maxX;
    if (player.vx > 0) {
      player.vx = 0;
    }
  }

  if (player.y <= limits.minY) {
    player.y = limits.minY;
    if (player.vy < 0) {
      player.vy = 0;
    }
  } else if (player.y >= limits.maxY) {
    player.y = limits.maxY;
    if (player.vy > 0) {
      player.vy = 0;
    }
  }

  if (!gameState.tutorial.hasMoved) {
    gameState.tutorial.moveDistance += Math.hypot(player.x - prevX, player.y - prevY);
    if (gameState.tutorial.moveDistance >= 0.08) {
      gameState.tutorial.hasMoved = true;
    }
  }

  if (input.x > 0.05) {
    player.facing = 1;
  } else if (input.x < -0.05) {
    player.facing = -1;
  }

  const visualBlend = 1 - Math.exp(-12 * deltaSeconds);
  player.facingVisual += (player.facing - player.facingVisual) * visualBlend;

  const normalizedVy = player.vy / Math.max(0.1, player.maxSpeed * aspect);
  const targetTilt = Math.max(-0.26, Math.min(0.26, normalizedVy * 0.24 * player.facing));
  player.tilt += (targetTilt - player.tilt) * visualBlend;

  const speedMagnitude = Math.hypot(player.vx, player.vy / aspect);
  player.thrust = Math.min(1, speedMagnitude / player.maxSpeed);

  wakeSpawnCooldown -= deltaSeconds;
  if (player.thrust > 0.18 && wakeSpawnCooldown <= 0) {
    const tailX = player.x - player.facing * player.halfWidth * 0.92;
    spawnWakeBubble(tailX, player.y, player.facing);
    wakeSpawnCooldown = 0.085 - player.thrust * 0.035;
  }

  for (const bubble of PLAYER_WAKE_BUBBLES) {
    if (!bubble.active) {
      continue;
    }
    bubble.life += deltaSeconds;
    if (bubble.life >= bubble.maxLife) {
      bubble.active = false;
      continue;
    }
    bubble.x += (bubble.vx + currentForceX * 0.65) * deltaSeconds;
    bubble.y += bubble.vy * deltaSeconds;
  }
}

function drawPlayBounds() {
  const left = PLAY_BOUNDS.left * viewWidth;
  const right = PLAY_BOUNDS.right * viewWidth;
  const top = PLAY_BOUNDS.top * viewHeight;
  const bottom = PLAY_BOUNDS.bottom * viewHeight;
  const width = right - left;
  const height = bottom - top;
  const cornerLen = Math.max(10, viewWidth * 0.024);

  const player = gameState.player;
  const limits = getPlayableLimits(player);
  const proximityThreshold = 0.025;
  const nearLeft = Math.max(0, 1 - (player.x - limits.minX) / proximityThreshold);
  const nearRight = Math.max(0, 1 - (limits.maxX - player.x) / proximityThreshold);
  const nearTop = Math.max(0, 1 - (player.y - limits.minY) / proximityThreshold);
  const nearBottom = Math.max(0, 1 - (limits.maxY - player.y) / proximityThreshold);

  context.save();

  // Subtle dashed perimeter indicating playable movement area
  context.setLineDash([Math.max(4, viewWidth * 0.007), Math.max(6, viewWidth * 0.01)]);
  context.strokeStyle = "rgba(108, 248, 227, 0.14)";
  context.lineWidth = 1;
  context.strokeRect(left, top, width, height);
  context.setLineDash([]);

  // Highlight individual boundary edges when the player approaches them
  const edgeHighlights = [
    { strength: nearLeft, x1: left, y1: top, x2: left, y2: bottom },
    { strength: nearRight, x1: right, y1: top, x2: right, y2: bottom },
    { strength: nearTop, x1: left, y1: top, x2: right, y2: top },
    { strength: nearBottom, x1: left, y1: bottom, x2: right, y2: bottom }
  ];

  for (const edge of edgeHighlights) {
    if (edge.strength <= 0.02) {
      continue;
    }
    context.strokeStyle = `rgba(124, 255, 236, ${0.15 + edge.strength * 0.45})`;
    context.lineWidth = 1.5 + edge.strength * 1.2;
    context.beginPath();
    context.moveTo(edge.x1, edge.y1);
    context.lineTo(edge.x2, edge.y2);
    context.stroke();
  }

  // Crisp glowing L-brackets at all four corners
  context.strokeStyle = "rgba(124, 255, 236, 0.5)";
  context.lineWidth = Math.max(1.5, viewWidth * 0.0024);
  context.lineCap = "round";
  context.beginPath();
  // Top-left
  context.moveTo(left, top + cornerLen);
  context.lineTo(left, top);
  context.lineTo(left + cornerLen, top);
  // Top-right
  context.moveTo(right - cornerLen, top);
  context.lineTo(right, top);
  context.lineTo(right, top + cornerLen);
  // Bottom-left
  context.moveTo(left, bottom - cornerLen);
  context.lineTo(left, bottom);
  context.lineTo(left + cornerLen, bottom);
  // Bottom-right
  context.moveTo(right - cornerLen, bottom);
  context.lineTo(right, bottom);
  context.lineTo(right, bottom - cornerLen);
  context.stroke();

  context.restore();
}

function drawPlayerWake() {
  context.save();
  for (const bubble of PLAYER_WAKE_BUBBLES) {
    if (!bubble.active) {
      continue;
    }
    const progress = bubble.life / bubble.maxLife;
    const alpha = (1 - progress) * 0.52;
    const bx = bubble.x * viewWidth;
    const by = bubble.y * viewHeight;
    const r = bubble.radius * Math.min(1.2, Math.max(0.75, viewWidth / 760)) * (1 + progress * 0.35);

    context.strokeStyle = `rgba(170, 255, 244, ${alpha})`;
    context.lineWidth = 1;
    context.beginPath();
    context.arc(bx, by, r, 0, Math.PI * 2);
    context.stroke();

    context.fillStyle = `rgba(220, 255, 252, ${alpha * 0.8})`;
    context.beginPath();
    context.arc(bx - r * 0.28, by - r * 0.28, Math.max(0.6, r * 0.24), 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function getPlayerHoverOffset(time) {
  const player = gameState.player;
  return Math.sin(time * 2.6) * viewHeight * 0.005 * (1 - player.thrust * 0.65);
}

function drawPlayer(time) {
  const player = gameState.player;
  const hoverOffset = getPlayerHoverOffset(time);
  const px = player.x * viewWidth;
  const py = player.y * viewHeight + hoverOffset;
  const w = player.halfWidth * viewWidth;
  const h = player.halfHeight * viewHeight;

  drawPlayerWake();

  context.save();
  if (player.invulnTimer > 0) {
    context.globalAlpha = 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(time * 28));
  }
  context.translate(px, py);
  const flipScale = Math.abs(player.facingVisual) < 0.12 ? (player.facingVisual >= 0 ? 0.12 : -0.12) : player.facingVisual;
  context.scale(flipScale, 1);
  context.rotate(player.tilt);

  // Soft bioluminescent submersible aura
  const aura = context.createRadialGradient(0, 0, w * 0.15, 0, 0, w * 1.45);
  aura.addColorStop(0, `rgba(104, 255, 232, ${0.22 + player.thrust * 0.12})`);
  aura.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = aura;
  context.beginPath();
  context.arc(0, 0, w * 1.45, 0, Math.PI * 2);
  context.fill();

  // Forward volumetric searchlight cone (stronger in deep abyssal waters)
  const isAbyssalSub = getCurrentLevelConfig().isAbyssal;
  const beamLen = w * (isAbyssalSub ? 5.4 : 4.2);
  const beamAlpha = isAbyssalSub ? 0.2 : 0.11;
  context.save();
  context.globalCompositeOperation = "screen";
  const beamGrad = context.createLinearGradient(w * 0.72, 0, beamLen, 0);
  beamGrad.addColorStop(0, `rgba(196, 255, 248, ${beamAlpha})`);
  beamGrad.addColorStop(0.45, `rgba(116, 236, 245, ${beamAlpha * 0.45})`);
  beamGrad.addColorStop(1, "rgba(40, 160, 210, 0)");
  context.fillStyle = beamGrad;
  context.beginPath();
  context.moveTo(w * 0.72, -h * 0.22);
  context.lineTo(beamLen, -h * 1.75);
  context.lineTo(beamLen, h * 1.75);
  context.lineTo(w * 0.72, h * 0.22);
  context.closePath();
  context.fill();
  context.restore();

  // Rear propulsion glow
  const plumeLen = w * (0.42 + player.thrust * 0.55 + Math.sin(time * 18) * 0.06);
  const thrusterGlow = context.createRadialGradient(-w * 0.92, 0, 1, -w * 0.92, 0, plumeLen);
  thrusterGlow.addColorStop(0, `rgba(182, 255, 246, ${0.55 + player.thrust * 0.35})`);
  thrusterGlow.addColorStop(0.45, `rgba(74, 238, 214, ${0.25 + player.thrust * 0.25})`);
  thrusterGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = thrusterGlow;
  context.beginPath();
  context.ellipse(-w * 1.05, 0, plumeLen, h * 0.36, 0, 0, Math.PI * 2);
  context.fill();

  // Dorsal & ventral stabilizer fins
  context.fillStyle = "#177e8a";
  context.beginPath();
  context.moveTo(-w * 0.35, -h * 0.52);
  context.lineTo(-w * 0.72, -h * 1.05);
  context.lineTo(-w * 0.05, -h * 0.62);
  context.closePath();
  context.fill();

  context.beginPath();
  context.moveTo(-w * 0.35, h * 0.52);
  context.lineTo(-w * 0.68, h * 0.96);
  context.lineTo(-w * 0.05, h * 0.6);
  context.closePath();
  context.fill();

  // Main streamlined submarine hull
  const hullGrad = context.createLinearGradient(-w, -h, w, h);
  hullGrad.addColorStop(0, "#124c5c");
  hullGrad.addColorStop(0.55, "#229c9c");
  hullGrad.addColorStop(1, "#6cf8e3");
  context.fillStyle = hullGrad;
  context.strokeStyle = "#9effef";
  context.lineWidth = Math.max(1.3, viewWidth * 0.002);

  context.beginPath();
  context.moveTo(w, 0);
  context.bezierCurveTo(w * 0.92, -h * 0.85, -w * 0.35, -h * 0.92, -w * 0.92, -h * 0.34);
  context.lineTo(-w * 0.92, h * 0.34);
  context.bezierCurveTo(-w * 0.35, h * 0.92, w * 0.92, h * 0.85, w, 0);
  context.closePath();
  context.fill();
  context.stroke();

  // Luminous glass canopy dome
  const canopyGrad = context.createRadialGradient(w * 0.35, -h * 0.16, 1, w * 0.28, -h * 0.08, w * 0.42);
  canopyGrad.addColorStop(0, "#e6fffb");
  canopyGrad.addColorStop(0.5, "#6ff5df");
  canopyGrad.addColorStop(1, "#166f7d");
  context.fillStyle = canopyGrad;
  context.beginPath();
  context.ellipse(w * 0.28, -h * 0.04, w * 0.34, h * 0.42, 0, 0, Math.PI * 2);
  context.fill();

  // Hull bioluminescent accent stripe
  context.strokeStyle = "rgba(180, 255, 244, 0.85)";
  context.lineWidth = Math.max(1.2, h * 0.12);
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(-w * 0.65, h * 0.16);
  context.lineTo(-w * 0.15, h * 0.16);
  context.stroke();

  // Interaction readiness sensor beacon on forward hull
  const readyGlow = gameState.interaction.subReadyGlow;
  const subFlash = gameState.interaction.subFlashTimer > 0 ? gameState.interaction.subFlashTimer / 0.3 : 0;
  if (readyGlow > 0.02 || subFlash > 0.02) {
    const sensorAlpha = Math.min(1, readyGlow * 0.7 + subFlash * 0.85);
    const sensorX = w * 0.72;
    const sensorY = -h * 0.02;
    const sensorHalo = context.createRadialGradient(sensorX, sensorY, 0.5, sensorX, sensorY, w * (0.28 + subFlash * 0.2));
    sensorHalo.addColorStop(0, `rgba(182, 255, 240, ${sensorAlpha})`);
    sensorHalo.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.fillStyle = sensorHalo;
    context.beginPath();
    context.arc(sensorX, sensorY, w * (0.28 + subFlash * 0.2), 0, Math.PI * 2);
    context.fill();

    context.fillStyle = `rgba(226, 255, 250, ${sensorAlpha})`;
    context.beginPath();
    context.arc(sensorX, sensorY, Math.max(1.8, h * (0.1 + subFlash * 0.06)), 0, Math.PI * 2);
    context.fill();
  }

  context.restore();

  // Recovery shield ring while temporarily invulnerable after barrier impact
  if (player.invulnTimer > 0) {
    const recoveryAlpha = Math.min(0.75, player.invulnTimer / 1.35) * (0.55 + 0.45 * Math.sin(time * 16));
    context.save();
    context.strokeStyle = `rgba(255, 168, 136, ${recoveryAlpha})`;
    context.lineWidth = Math.max(1.5, viewWidth * 0.0022);
    context.setLineDash([Math.max(4, viewWidth * 0.006), Math.max(5, viewWidth * 0.007)]);
    context.beginPath();
    context.ellipse(px, py, w * 1.28, h * 1.48, 0, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
    context.restore();
  }

  // Increasing abyssal hydrostatic compression rings around hull in Level 2
  const depthMetrics = getAbyssalDepthMetrics();
  if (depthMetrics && depthMetrics.criticalRatio > 0.1) {
    const ratio = depthMetrics.criticalRatio;
    const ringColor = depthMetrics.isCritical
      ? "255, 118, 146"
      : depthMetrics.isElevated
        ? "255, 198, 116"
        : "128, 198, 255";
    context.save();
    for (let k = 0; k < 2; k += 1) {
      const cycle = ((time * (0.65 + ratio * 0.95) + k * 0.5) % 1 + 1) % 1;
      const scale = 1.72 - cycle * 0.58;
      const alpha = Math.sin(cycle * Math.PI) * (0.18 + ratio * 0.44);
      context.strokeStyle = `rgba(${ringColor}, ${alpha})`;
      context.lineWidth = Math.max(1.1, viewWidth * (0.0014 + ratio * 0.001));
      context.beginPath();
      context.ellipse(px, py, w * scale, h * (scale + 0.14), 0, 0, Math.PI * 2);
      context.stroke();
    }
    context.restore();
  }

  // Brief search ping when player presses interact out of range
  if (gameState.interaction.searchPingTimer > 0) {
    const progress = 1 - gameState.interaction.searchPingTimer / 0.38;
    const pingRadius = w * (1.05 + progress * 1.45);
    const pingAlpha = (1 - progress) * 0.55;
    context.save();
    context.strokeStyle = `rgba(120, 232, 255, ${pingAlpha})`;
    context.lineWidth = Math.max(1.2, viewWidth * 0.002 * (1 - progress * 0.4));
    context.setLineDash([Math.max(4, viewWidth * 0.006), Math.max(5, viewWidth * 0.008)]);
    context.beginPath();
    context.arc(px, py, pingRadius, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
    context.restore();
  }

  // Clear coral-red warning ring when an incorrect action reduces lives
  if (gameState.interaction.errorFlashTimer > 0) {
    const progress = 1 - gameState.interaction.errorFlashTimer / 0.85;
    const errRadius = w * (1.1 + progress * 1.7);
    const errAlpha = (1 - progress) * 0.85;
    context.save();
    context.strokeStyle = `rgba(255, 110, 134, ${errAlpha})`;
    context.lineWidth = Math.max(2, viewWidth * 0.0036 * (1 - progress * 0.4));
    context.beginPath();
    context.arc(px, py, errRadius, 0, Math.PI * 2);
    context.stroke();
    context.restore();
  }
}

function getSolenoidScreenMetrics(component, includeBob = true) {
  const bobOffset = includeBob
    ? Math.sin(gameState.elapsedSeconds * 1.6 + component.phase) * viewHeight * 0.004
    : 0;
  return {
    x: component.x * viewWidth,
    y: component.y * viewHeight + bobOffset,
    radius: Math.max(12, component.radius * viewWidth),
    interactRadius: Math.max(40, component.interactRadius * viewWidth)
  };
}

function getPlayerScreenCenter(includeHover = false) {
  const hoverOffset = includeHover ? getPlayerHoverOffset(gameState.elapsedSeconds) : 0;
  return {
    x: gameState.player.x * viewWidth,
    y: gameState.player.y * viewHeight + hoverOffset
  };
}

function spawnInteractionSparks(x, y, colorMode) {
  let spawned = 0;
  for (const spark of INTERACTION_SPARKS) {
    if (spark.active) {
      continue;
    }
    const angle = (spawned / 7) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
    const speed = (0.045 + Math.random() * 0.055) * viewWidth;
    spark.active = true;
    spark.x = x;
    spark.y = y;
    spark.vx = Math.cos(angle) * speed;
    spark.vy = Math.sin(angle) * speed;
    spark.radius = Math.max(1.3, viewWidth * (0.002 + Math.random() * 0.0014));
    spark.life = 0;
    spark.maxLife = 0.28 + Math.random() * 0.18;
    spark.colorMode = colorMode === "hazard" ? "hazard" : colorMode ? "engaged" : "disengaged";
    spawned += 1;
    if (spawned >= 7) {
      return;
    }
  }
}

function findNearestSolenoidComponent() {
  const playerCenter = getPlayerScreenCenter(false);
  let nearest = null;

  for (const component of gameState.solenoids) {
    const metrics = getSolenoidScreenMetrics(component, false);
    const distance = Math.hypot(playerCenter.x - metrics.x, playerCenter.y - metrics.y);
    if (!nearest || distance < nearest.distance) {
      nearest = {
        component,
        metrics,
        distance
      };
    }
  }

  return nearest;
}

function findNearestInteractableSolenoid() {
  const playerCenter = getPlayerScreenCenter(false);
  let nearest = null;

  for (const component of gameState.solenoids) {
    const metrics = getSolenoidScreenMetrics(component, false);
    const distance = Math.hypot(playerCenter.x - metrics.x, playerCenter.y - metrics.y);
    if (distance <= metrics.interactRadius && (!nearest || distance < nearest.distance)) {
      nearest = {
        component,
        distance,
        maxDistance: metrics.interactRadius,
        proximity: Math.max(0, Math.min(1, 1 - distance / metrics.interactRadius))
      };
    }
  }

  return nearest;
}

function triggerSolenoidInteraction() {
  const match = findNearestInteractableSolenoid();
  if (!match) {
    gameState.interaction.searchPingTimer = 0.38;
    const closest = findNearestSolenoidComponent();
    if (closest) {
      closest.component.pingHintTimer = 0.5;
    }
    return false;
  }

  const { component } = match;
  component.engaged = !component.engaged;
  component.feedbackTimer = 0.45;
  gameState.interaction.promptFlashTimer = 0.28;
  gameState.interaction.subFlashTimer = 0.3;
  gameState.interaction.hasInteracted = true;

  const metrics = getSolenoidScreenMetrics(component);
  spawnInteractionSparks(metrics.x, metrics.y, component.engaged);
  playSoundEffect(component.engaged ? "engage" : "disengage");
  return true;
}

function findNearestEngagedCoil() {
  const playerCenter = getPlayerScreenCenter(false);
  let nearest = null;
  let nearestDistance = Infinity;

  for (const component of gameState.solenoids) {
    if (!component.engaged) {
      continue;
    }
    const metrics = getSolenoidScreenMetrics(component, false);
    const distance = Math.hypot(playerCenter.x - metrics.x, playerCenter.y - metrics.y);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = component;
    }
  }

  return nearest;
}

function getAbyssalDepthMetrics() {
  const config = getCurrentLevelConfig();
  if (!config.isAbyssal) {
    return null;
  }

  const player = gameState.player;
  const limits = getPlayableLimits(player);
  const depthRatio = Math.max(0, Math.min(1, (player.y - limits.minY) / Math.max(0.01, limits.maxY - limits.minY)));
  const depthMeters = Math.round(config.minDepthMeters + depthRatio * (config.maxDepthMeters - config.minDepthMeters));
  const pressureMPa = Number((depthMeters * 0.0101 + 0.2).toFixed(1));
  const criticalRatio = Math.max(0, Math.min(1, (player.y - 0.34) / Math.max(0.01, limits.maxY - 0.34)));

  const criticalRatioInDepth = Math.max(0, Math.min(1, (config.criticalDepthY - limits.minY) / Math.max(0.01, limits.maxY - limits.minY)));
  const criticalDepthMeters = Math.round(config.minDepthMeters + criticalRatioInDepth * (config.maxDepthMeters - config.minDepthMeters));

  return {
    depthRatio,
    depthMeters,
    pressureMPa,
    criticalRatio,
    criticalThresholdY: config.criticalDepthY,
    criticalDepthMeters,
    isElevated: depthMeters >= 3250,
    isCritical: player.y >= config.criticalDepthY
  };
}

function getCurrentLevelConfig() {
  return LEVEL_CONFIGS[gameState.currentLevel] || LEVEL_CONFIGS[1];
}

function formatCountdown(seconds) {
  const clamped = Math.max(0, seconds);
  if (clamped < 10) {
    return `${clamped.toFixed(1)}s`;
  }
  const wholeSeconds = Math.ceil(clamped);
  const mins = Math.floor(wholeSeconds / 60);
  const secs = wholeSeconds % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function updateCurrentCycle(deltaSeconds) {
  const levelConfig = getCurrentLevelConfig();
  gameState.current.timeRemaining -= deltaSeconds;
  gameState.current.justShiftedTimer = Math.max(0, gameState.current.justShiftedTimer - deltaSeconds);

  while (gameState.current.timeRemaining <= 0) {
    gameState.current.phase = gameState.current.phase === "FLOOD" ? "EBB" : "FLOOD";
    gameState.current.timeRemaining += gameState.current.cycleDuration;
    gameState.current.justShiftedTimer = 1.35;
  }

  gameState.current.warningActive = gameState.current.timeRemaining <= levelConfig.warningSeconds;
  const targetFlow = CURRENT_PHASES[gameState.current.phase].direction;
  const flowBlend = 1 - Math.exp(-5.5 * deltaSeconds);
  gameState.current.visualFlow += (targetFlow - gameState.current.visualFlow) * flowBlend;
}

function syncHud() {
  if (levelElement) {
    levelElement.textContent = String(gameState.currentLevel);
  }
  if (scoreElement) {
    scoreElement.textContent = String(gameState.score);
  }
  if (livesElement) {
    livesElement.textContent = String(gameState.lives);
  }
  if (timerElement) {
    const formatted = formatCountdown(gameState.timeRemaining);
    if (formatted !== lastRenderedTimerText) {
      lastRenderedTimerText = formatted;
      timerElement.textContent = formatted;
    }
    timerElement.classList.toggle("is-warning", gameState.timeRemaining <= 15 && gameState.timeRemaining > 8);
    timerElement.classList.toggle("is-critical", gameState.timeRemaining <= 8);
  }
  if (hudCurrentElement && currentStateElement && currentCountdownElement) {
    const phaseInfo = CURRENT_PHASES[gameState.current.phase];
    const countdownText = `${Math.max(0, gameState.current.timeRemaining).toFixed(1)}s`;
    const currentKey = `${phaseInfo.id}:${countdownText}:${gameState.current.warningActive}`;
    if (currentKey !== lastCurrentHudKey) {
      lastCurrentHudKey = currentKey;
      currentStateElement.textContent = phaseInfo.label;
      currentCountdownElement.textContent = countdownText;
      hudCurrentElement.classList.toggle("is-flood", phaseInfo.id === "FLOOD");
      hudCurrentElement.classList.toggle("is-ebb", phaseInfo.id === "EBB");
      hudCurrentElement.classList.toggle("is-warning", gameState.current.warningActive);
    }
  }
  if (hudDepthElement && depthValueElement && pressureValueElement) {
    const depthMetrics = getAbyssalDepthMetrics();
    if (!depthMetrics) {
      if (!hudDepthElement.hidden) {
        hudDepthElement.hidden = true;
        lastDepthHudKey = "";
      }
    } else {
      if (hudDepthElement.hidden) {
        hudDepthElement.hidden = false;
      }
      const depthKey = `${depthMetrics.depthMeters}:${depthMetrics.pressureMPa}:${depthMetrics.isElevated}:${depthMetrics.isCritical}`;
      if (depthKey !== lastDepthHudKey) {
        lastDepthHudKey = depthKey;
        depthValueElement.textContent = `${depthMetrics.depthMeters}m`;
        pressureValueElement.textContent = `${depthMetrics.pressureMPa.toFixed(1)} MPa`;
        hudDepthElement.classList.toggle("is-elevated", depthMetrics.isElevated && !depthMetrics.isCritical);
        hudDepthElement.classList.toggle("is-critical", depthMetrics.isCritical);
      }
    }
  }
}

function triggerDamageVisuals() {
  if (damageFlashTimeoutId) {
    window.clearTimeout(damageFlashTimeoutId);
  }
  const elements = [hudElement, livesElement, canvas].filter(Boolean);
  for (const el of elements) {
    el.classList.remove("is-damage");
    void el.offsetWidth;
    el.classList.add("is-damage");
  }
  damageFlashTimeoutId = window.setTimeout(() => {
    for (const el of elements) {
      el.classList.remove("is-damage");
    }
    damageFlashTimeoutId = 0;
  }, 420);
}

function isTargetCombinationMatched() {
  const required = getCurrentLevelConfig().requiredCoilIds;
  return gameState.solenoids.every((coil) => coil.engaged === required.includes(coil.id));
}

function countMatchedRequiredCoils() {
  const required = getCurrentLevelConfig().requiredCoilIds;
  return gameState.solenoids.reduce(
    (count, coil) => count + (required.includes(coil.id) && coil.engaged ? 1 : 0),
    0
  );
}

function showResultScreen(outcome, message) {
  gameState.phase = outcome;
  clearMovementKeys();

  if (!resultOverlay) {
    return;
  }

  const isSuccess = outcome === "success";
  resultOverlay.classList.toggle("is-success", isSuccess);
  resultOverlay.classList.toggle("is-failure", !isSuccess);

  if (resultKicker) {
    resultKicker.textContent = isSuccess
      ? (gameState.currentLevel === 2 ? "LEVEL 2 · ABYSSAL ARRAY STABILIZED" : `LEVEL ${gameState.currentLevel} · PIN-LOCK UNLOCKED`)
      : `LEVEL ${gameState.currentLevel} · CIRCUIT DISRUPTED`;
  }
  if (resultTitle) {
    resultTitle.textContent = isSuccess
      ? (gameState.currentLevel === 2 ? "LEVEL COMPLETE" : "SUCCESS")
      : "MISSION FAILED";
  }
  if (resultMessage) {
    resultMessage.textContent = message;
  }
  if (resultScore) {
    resultScore.textContent = String(gameState.score);
  }
  if (resultTime) {
    resultTime.textContent = `${gameState.timeRemaining.toFixed(1)}s`;
  }
  if (resultLives) {
    resultLives.textContent = String(gameState.lives);
  }
  if (nextLevelButton) {
    nextLevelButton.hidden = !isSuccess;
    nextLevelButton.textContent = gameState.currentLevel === 1 ? "NEXT LEVEL" : "PLAY LEVEL 1";
  }

  resultOverlay.hidden = false;
  if (isSuccess && nextLevelButton) {
    nextLevelButton.focus();
  } else if (retryButton) {
    retryButton.focus();
  }
}

function applyLifePenalty(reason, failureMessage = "Out of lives! Incorrect pulses overloaded your submersible.") {
  gameState.lives = Math.max(0, gameState.lives - 1);
  gameState.interaction.errorFlashTimer = 0.85;
  gameState.interaction.errorBannerText = reason;
  gameState.interaction.searchPingTimer = 0.38;
  playSoundEffect("error");
  syncHud();
  triggerDamageVisuals();

  if (gameState.lives <= 0) {
    showResultScreen("failed", failureMessage);
  }
}

function updateRhythmSequence(deltaSeconds) {
  const levelConfig = getCurrentLevelConfig();
  if (!levelConfig.hasRhythmSequence) {
    if (rhythmPanel && !rhythmPanel.hidden) {
      rhythmPanel.hidden = true;
      lastRhythmUiKey = "";
    }
    return;
  }

  const rhythm = gameState.rhythm;
  rhythm.requiredHits = levelConfig.rhythmRequiredHits || 2;
  rhythm.missFlashTimer = Math.max(0, rhythm.missFlashTimer - deltaSeconds);
  rhythm.hitFlashTimer = Math.max(0, rhythm.hitFlashTimer - deltaSeconds);

  if (gameState.phase === "playing") {
    rhythm.phase = (rhythm.phase + deltaSeconds / levelConfig.rhythmCycleSeconds) % 1;
    rhythm.inWindow = rhythm.phase >= levelConfig.rhythmWindowStart && rhythm.phase <= levelConfig.rhythmWindowEnd;

    if (!rhythm.inWindow) {
      rhythm.windowConsumed = false;
    }

    if (!rhythm.wasInWindowLastFrame && rhythm.inWindow && isTargetCombinationMatched()) {
      playSoundEffect("beat_open");
    }
    rhythm.wasInWindowLastFrame = rhythm.inWindow;
  } else {
    rhythm.inWindow = false;
    rhythm.windowConsumed = false;
    rhythm.wasInWindowLastFrame = false;
  }

  if (!rhythmPanel) {
    return;
  }

  if (rhythmPanel.hidden) {
    rhythmPanel.hidden = false;
  }
  if (rhythmCursor) {
    rhythmCursor.style.left = `${(rhythm.phase * 100).toFixed(1)}%`;
  }

  const comboReady = isTargetCombinationMatched();
  const isTouch = activeInputMode === "touch";
  const inWindowNow = comboReady && rhythm.inWindow && !rhythm.windowConsumed;
  const isMiss = rhythm.missFlashTimer > 0;
  const isHit = rhythm.hitFlashTimer > 0;
  const uiKey = `${rhythm.hitsCompleted}:${rhythm.requiredHits}:${inWindowNow}:${isMiss}:${isHit}:${comboReady}:${isTouch}`;

  if (uiKey !== lastRhythmUiKey) {
    lastRhythmUiKey = uiKey;
    rhythmPanel.classList.toggle("is-in-window", inWindowNow || isHit);
    rhythmPanel.classList.toggle("is-miss", isMiss);

    if (rhythmSyncLabel) {
      rhythmSyncLabel.textContent = `RHYTHM SYNC ${rhythm.hitsCompleted}/${rhythm.requiredHits}`;
    }
    if (rhythmStatusBadge) {
      if (isMiss) {
        rhythmStatusBadge.textContent = "OFF-BEAT!";
      } else if (isHit) {
        rhythmStatusBadge.textContent = "SYNCED!";
      } else if (!comboReady) {
        rhythmStatusBadge.textContent = "LOCK A,C,D";
      } else if (inWindowNow) {
        rhythmStatusBadge.textContent = isTouch ? "TAP PULSE!" : "PRESS P!";
      } else {
        rhythmStatusBadge.textContent = "WAIT";
      }
    }
  }
}

function triggerElectricalPulse() {
  if (gameState.phase !== "playing" || gameState.interaction.pulseCooldown > 0) {
    return false;
  }

  const engagedCoils = gameState.solenoids.filter((component) => component.engaged);
  const levelConfig = getCurrentLevelConfig();

  if (engagedCoils.length === 0) {
    gameState.interaction.pulseEmptyTimer = 0.85;
    const closest = findNearestSolenoidComponent();
    if (closest) {
      closest.component.pingHintTimer = 0.5;
    }
    applyLifePenalty("NO COILS ENGAGED · -1 LIFE");
    return false;
  }

  const targetedEngaged = engagedCoils.find((component) => component.id === gameState.interaction.targetId);
  const originCoil = targetedEngaged || findNearestEngagedCoil() || engagedCoils[0];

  originCoil.pulseGlowTimer = 0.55;
  const originMetrics = getSolenoidScreenMetrics(originCoil);
  spawnInteractionSparks(originMetrics.x, originMetrics.y, true);

  const phaseInfo = CURRENT_PHASES[gameState.current.phase];
  const baseSurge = engagedCoils.length > 1 ? 0.36 : 0.18;
  const surgeDuration = baseSurge * phaseInfo.pulseSpeedMultiplier;
  const totalDuration = engagedCoils.length > 1 ? surgeDuration + 0.78 : surgeDuration + 0.52;

  ACTIVE_PULSES.push({
    originId: originCoil.id,
    coilIds: engagedCoils.map((component) => component.id),
    phaseId: phaseInfo.id,
    elapsed: 0,
    surgeDuration,
    duration: totalDuration,
    dischargedTargets: engagedCoils.length === 1
  });

  gameState.interaction.pulseCooldown = phaseInfo.pulseCooldown;
  gameState.interaction.pulseBannerTimer = 1.15;
  gameState.interaction.pulseBannerCount = engagedCoils.length;
  gameState.interaction.pulseBannerTag = phaseInfo.pulseBannerTag;
  gameState.interaction.subFlashTimer = 0.32;
  gameState.interaction.hasInteracted = true;

  if (!isTargetCombinationMatched()) {
    const requiredLabels = levelConfig.requiredCoilIds
      .map((id) => gameState.solenoids.find((coil) => coil.id === id)?.label.replace("COIL ", ""))
      .filter(Boolean)
      .join(", ");
    applyLifePenalty(`WRONG COIL COMBO (NEED ${requiredLabels}) · -1 LIFE`);
    return false;
  }

  if (levelConfig.hasRhythmSequence) {
    if (!gameState.rhythm.inWindow) {
      gameState.rhythm.missFlashTimer = 0.75;
      applyLifePenalty("OFF-BEAT PULSE · MATCH GREEN SYNC WINDOW (-1 LIFE)");
      return false;
    }

    if (gameState.rhythm.windowConsumed) {
      gameState.interaction.pulseBannerTag = "WAIT FOR NEXT BEAT";
      return false;
    }

    gameState.rhythm.windowConsumed = true;
    gameState.rhythm.hitsCompleted += 1;
    gameState.rhythm.hitFlashTimer = 0.65;

    if (gameState.rhythm.hitsCompleted < gameState.rhythm.requiredHits) {
      gameState.score += 120;
      gameState.interaction.pulseBannerTag = `SYNC ${gameState.rhythm.hitsCompleted}/${gameState.rhythm.requiredHits} LOCKED`;
      playSoundEffect("rhythm_hit");
      syncHud();
      updateTutorialState();
      return true;
    }

    const timeBonus = Math.ceil(gameState.timeRemaining) * 10;
    const lifeBonus = gameState.lives * 50;
    gameState.score += levelConfig.baseBonus + timeBonus + lifeBonus;
    gameState.tutorial.hasMoved = true;
    gameState.tutorial.completed = true;
    gameState.tutorial.step = 4;
    gameState.phase = "transition_success";
    gameState.successTransitionDuration = Math.max(1.35, surgeDuration + 0.65);
    gameState.successTransitionTimer = gameState.successTransitionDuration;
    playSoundEffect("unlock");
    syncHud();
    return true;
  }

  const timeBonus = Math.ceil(gameState.timeRemaining) * 10;
  const lifeBonus = gameState.lives * 50;
  const earned = levelConfig.baseBonus + timeBonus + lifeBonus;
  gameState.score += earned;
  gameState.tutorial.hasMoved = true;
  gameState.tutorial.completed = true;
  gameState.tutorial.step = 4;
  gameState.phase = "transition_success";
  gameState.successTransitionTimer = surgeDuration + 0.26;
  playSoundEffect("unlock");
  syncHud();
  return true;
}

function updateTutorialState() {
  const levelConfig = getCurrentLevelConfig();
  const requiredIds = levelConfig.requiredCoilIds;
  const matchedCount = countMatchedRequiredCoils();
  const comboReady = isTargetCombinationMatched();

  if (gameState.tutorial.completed) {
    gameState.tutorial.step = 4;
  } else if (!gameState.tutorial.hasMoved && gameState.currentLevel === 1) {
    gameState.tutorial.step = 1;
  } else if (!comboReady) {
    gameState.tutorial.step = 2;
  } else {
    gameState.tutorial.step = 3;
  }

  if (!tutorialPanel) {
    return;
  }

  const engagedIdsKey = gameState.solenoids.map((coil) => (coil.engaged ? "1" : "0")).join("");
  const uiKey = `${gameState.currentLevel}:${gameState.tutorial.step}:${engagedIdsKey}:${activeInputMode}:${gameState.tutorial.completed}:${gameState.rhythm.hitsCompleted}`;
  if (uiKey === lastTutorialUiKey) {
    return;
  }
  lastTutorialUiKey = uiKey;

  const requiredTotal = requiredIds.length;
  const step = gameState.tutorial.step;
  const isTouch = activeInputMode === "touch";

  tutorialPanel.classList.toggle("is-complete", gameState.tutorial.completed);

  if (pinlockCountElement) {
    pinlockCountElement.textContent = `${matchedCount}/${requiredTotal}`;
  }

  for (const chip of pinlockChips) {
    const coil = gameState.solenoids.find((item) => item.id === chip.dataset.coilId);
    const isRequired = requiredIds.includes(chip.dataset.coilId);
    const isEngaged = Boolean(coil && coil.engaged);
    chip.classList.toggle("is-locked", isRequired && isEngaged);
    chip.classList.toggle("is-avoid", !isRequired && !isEngaged);
    chip.classList.toggle("is-wrong", !isRequired && isEngaged);
  }

  for (const pill of tutorialStepPills) {
    const pillStep = Number(pill.dataset.step);
    pill.classList.toggle("is-done", step > pillStep || gameState.tutorial.completed);
    pill.classList.toggle("is-active", !gameState.tutorial.completed && step === pillStep);
  }

  if (tutorialStepBadge) {
    tutorialStepBadge.textContent = gameState.tutorial.completed
      ? `LEVEL ${gameState.currentLevel} · COMPLETE`
      : levelConfig.badge;
  }

  if (tutorialObjectiveTitle) {
    tutorialObjectiveTitle.textContent = gameState.tutorial.completed
      ? "Pin-Lock Unlocked!"
      : levelConfig.title;
  }

  if (tutorialInstruction) {
    if (gameState.currentLevel === 2) {
      if (step === 2) {
        tutorialInstruction.textContent = isTouch
          ? "Avoid calcifying tide barriers! Engage Coils A, C & D (keep B off) using D-Pad and ACTION."
          : "Avoid calcifying tide barriers! Engage Coils A, C & D (keep B off) using WASD/Arrows and E/Space.";
      } else if (step === 3) {
        tutorialInstruction.textContent = isTouch
          ? `Step 3 (${gameState.rhythm.hitsCompleted}/${gameState.rhythm.requiredHits} synced): Tap PULSE inside the green rhythm window!`
          : `Step 3 (${gameState.rhythm.hitsCompleted}/${gameState.rhythm.requiredHits} synced): Press P inside the green rhythm sync window!`;
      } else {
        tutorialInstruction.textContent = "Level 2 Complete! Abyssal solenoid network synchronized!";
      }
      return;
    }

    if (step === 1) {
      tutorialInstruction.textContent = isTouch
        ? "Step 1: Use the D-Pad below to pilot your submersible across the reef shelf."
        : "Step 1: Move your submersible across the reef shelf using WASD or Arrow Keys.";
    } else if (step === 2) {
      tutorialInstruction.textContent = isTouch
        ? `Step 2: Swim near Coils A–D and tap ACTION to engage all 4 (${matchedCount}/4 pin-locked).`
        : `Step 2: Swim near Coils A–D and press E or Space to engage all 4 (${matchedCount}/4 pin-locked).`;
    } else if (step === 3) {
      tutorialInstruction.textContent = isTouch
        ? "Step 3: All 4 coils pin-locked! Tap PULSE (or ACTION away from coils) to unlock the pin-lock."
        : "Step 3: All 4 coils pin-locked! Press P on your keyboard to send an electrical pulse and unlock!";
    } else {
      tutorialInstruction.textContent = "Success! Coils A–D are pin-locked and energized.";
    }
  }
}

function loadLevel(levelNumber, options = {}) {
  const { resetScoreToLevelStart = false, resetAllScore = false } = options;
  const config = LEVEL_CONFIGS[levelNumber] || LEVEL_CONFIGS[1];

  clearMovementKeys();
  gameState.currentLevel = config.number;
  if (resetAllScore) {
    gameState.score = 0;
    gameState.levelStartScore = 0;
  } else if (resetScoreToLevelStart) {
    gameState.score = gameState.levelStartScore;
  } else {
    gameState.levelStartScore = gameState.score;
  }

  gameState.lives = 3;
  gameState.timeRemaining = config.timeLimitSeconds;
  gameState.successTransitionTimer = 0;
  gameState.successTransitionDuration = 1.35;
  gameState.levelIntroDuration = 2.1;
  gameState.levelIntroTimer = gameState.levelIntroDuration;
  gameState.barrierElapsed = 0;
  document.body.classList.toggle("is-abyssal", Boolean(config.isAbyssal));

  if (damageFlashTimeoutId) {
    window.clearTimeout(damageFlashTimeoutId);
    damageFlashTimeoutId = 0;
  }
  for (const el of [hudElement, livesElement, canvas]) {
    if (el) {
      el.classList.remove("is-damage");
    }
  }

  gameState.current.phase = "FLOOD";
  gameState.current.cycleDuration = config.currentCycleSeconds;
  gameState.current.timeRemaining = config.currentCycleSeconds;
  gameState.current.warningActive = false;
  gameState.current.justShiftedTimer = 0;
  gameState.current.visualFlow = 1;

  gameState.player.x = 0.5;
  gameState.player.y = 0.48;
  gameState.player.vx = 0;
  gameState.player.vy = 0;
  gameState.player.facing = 1;
  gameState.player.facingVisual = 1;
  gameState.player.tilt = 0;
  gameState.player.thrust = 0;
  gameState.player.invulnTimer = 0;

  gameState.barriers = config.hasBarriers
    ? LEVEL_2_BARRIER_TEMPLATES.map((template) => ({
      ...template,
      x: template.startX,
      y: template.startY,
      calcified: false,
      calcifyBlend: 0,
      aboutToMove: false,
      warningProgress: 0,
      warningSecondsLeft: 0,
      moveDirX: 0,
      moveDirY: 0,
      hitFlashTimer: 0
    }))
    : [];
  gameState.barrierImpact.timer = 0;

  for (const coil of gameState.solenoids) {
    coil.engaged = false;
    coil.highlight = 0;
    coil.approach = 0;
    coil.chargeGlow = 0;
    coil.feedbackTimer = 0;
    coil.pingHintTimer = 0;
    coil.pulseGlowTimer = 0;
  }

  ACTIVE_PULSES.length = 0;
  for (const spark of INTERACTION_SPARKS) {
    spark.active = false;
  }
  for (const bubble of PLAYER_WAKE_BUBBLES) {
    bubble.active = false;
  }
  gameState.interaction.targetId = null;
  gameState.interaction.targetProximity = 0;
  gameState.interaction.promptFlashTimer = 0;
  gameState.interaction.subReadyGlow = 0;
  gameState.interaction.subFlashTimer = 0;
  gameState.interaction.searchPingTimer = 0;
  gameState.interaction.pulseCooldown = 0;
  gameState.interaction.pulseBannerTimer = 0;
  gameState.interaction.pulseBannerCount = 0;
  gameState.interaction.pulseBannerTag = "";
  gameState.interaction.pulseEmptyTimer = 0;
  gameState.interaction.errorFlashTimer = 0;
  gameState.interaction.errorBannerText = "";
  gameState.interaction.hasInteracted = false;

  gameState.tutorial.step = config.number === 1 ? 1 : 2;
  gameState.tutorial.moveDistance = 0;
  gameState.tutorial.hasMoved = config.number > 1;
  gameState.tutorial.completed = false;

  gameState.rhythm.phase = 0;
  gameState.rhythm.inWindow = false;
  gameState.rhythm.windowConsumed = false;
  gameState.rhythm.hitsCompleted = 0;
  gameState.rhythm.requiredHits = config.rhythmRequiredHits || 2;
  gameState.rhythm.missFlashTimer = 0;
  gameState.rhythm.hitFlashTimer = 0;
  gameState.rhythm.wasInWindowLastFrame = false;

  lastRenderedTimerText = "";
  lastCurrentHudKey = "";
  lastDepthHudKey = "";
  lastTutorialUiKey = "";
  lastTouchButtonStateKey = "";
  lastRhythmUiKey = "";

  if (resultOverlay) {
    resultOverlay.hidden = true;
    resultOverlay.classList.remove("is-success", "is-failure");
  }

  syncHud();
  updateRhythmSequence(0);
  updateTouchControlsUI(null, 0);
  updateTutorialState();
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

function updateTouchControlsUI(target, engagedCount) {
  if (!touchActionButton || !touchActionStateLabel) {
    return;
  }

  const stateKey = target ? `${target.id}:${target.engaged}:${engagedCount}` : `none:${engagedCount}`;
  if (stateKey === lastTouchButtonStateKey) {
    return;
  }
  lastTouchButtonStateKey = stateKey;

  if (target) {
    const actionLabel = target.engaged ? "DISENGAGE" : "ENGAGE";
    touchActionButton.classList.add("is-available");
    touchActionButton.classList.toggle("is-engaged", target.engaged);
    touchActionStateLabel.textContent = actionLabel;
    touchActionButton.setAttribute("aria-label", `${actionLabel} ${target.label}`);
  } else if (engagedCount > 0) {
    touchActionButton.classList.add("is-available", "is-engaged");
    touchActionStateLabel.textContent = "PULSE";
    touchActionButton.setAttribute("aria-label", "Send electrical pulse through engaged coils");
  } else {
    touchActionButton.classList.remove("is-available", "is-engaged");
    touchActionStateLabel.textContent = "STANDBY";
    touchActionButton.setAttribute("aria-label", "Engage or disengage nearby coil");
  }

  if (touchPulseButton) {
    touchPulseButton.classList.toggle("is-ready", engagedCount > 0);
  }
}

function updateSolenoids(deltaSeconds) {
  const nearest = findNearestInteractableSolenoid();
  const playerCenter = getPlayerScreenCenter(false);
  const engagedCount = gameState.solenoids.reduce((count, component) => count + (component.engaged ? 1 : 0), 0);

  gameState.interaction.targetId = nearest ? nearest.component.id : null;
  gameState.interaction.targetProximity = nearest ? nearest.proximity : 0;
  updateTouchControlsUI(nearest ? nearest.component : null, engagedCount);
  updateTutorialState();
  gameState.interaction.promptFlashTimer = Math.max(0, gameState.interaction.promptFlashTimer - deltaSeconds);
  gameState.interaction.subFlashTimer = Math.max(0, gameState.interaction.subFlashTimer - deltaSeconds);
  gameState.interaction.searchPingTimer = Math.max(0, gameState.interaction.searchPingTimer - deltaSeconds);
  gameState.interaction.pulseCooldown = Math.max(0, gameState.interaction.pulseCooldown - deltaSeconds);
  gameState.interaction.pulseBannerTimer = Math.max(0, gameState.interaction.pulseBannerTimer - deltaSeconds);
  gameState.interaction.pulseEmptyTimer = Math.max(0, gameState.interaction.pulseEmptyTimer - deltaSeconds);
  gameState.interaction.errorFlashTimer = Math.max(0, gameState.interaction.errorFlashTimer - deltaSeconds);

  const highlightBlend = 1 - Math.exp(-12 * deltaSeconds);
  const chargeBlend = 1 - Math.exp(-8 * deltaSeconds);
  const targetReady = nearest ? 1 : 0;
  gameState.interaction.subReadyGlow += (targetReady - gameState.interaction.subReadyGlow) * highlightBlend;

  for (const component of gameState.solenoids) {
    const metrics = getSolenoidScreenMetrics(component, false);
    const distance = Math.hypot(playerCenter.x - metrics.x, playerCenter.y - metrics.y);
    const approachThreshold = metrics.interactRadius * 1.65;
    const rawApproach = Math.max(0, Math.min(1, 1 - (distance - metrics.interactRadius) / Math.max(1, approachThreshold - metrics.interactRadius)));

    const isTarget = component.id === gameState.interaction.targetId;
    const targetHighlight = isTarget ? 1 : 0;
    const targetCharge = component.engaged ? 1 : 0;

    component.highlight += (targetHighlight - component.highlight) * highlightBlend;
    component.approach += (rawApproach - component.approach) * highlightBlend;
    component.chargeGlow += (targetCharge - component.chargeGlow) * chargeBlend;
    component.feedbackTimer = Math.max(0, component.feedbackTimer - deltaSeconds);
    component.pingHintTimer = Math.max(0, component.pingHintTimer - deltaSeconds);
    component.pulseGlowTimer = Math.max(0, component.pulseGlowTimer - deltaSeconds);
  }

  for (let i = ACTIVE_PULSES.length - 1; i >= 0; i -= 1) {
    const pulse = ACTIVE_PULSES[i];
    pulse.elapsed += deltaSeconds;

    if (!pulse.dischargedTargets && pulse.elapsed >= pulse.surgeDuration) {
      pulse.dischargedTargets = true;
      for (const coilId of pulse.coilIds) {
        if (coilId === pulse.originId) {
          continue;
        }
        const coil = gameState.solenoids.find((item) => item.id === coilId);
        if (coil) {
          coil.pulseGlowTimer = 0.55;
          const metrics = getSolenoidScreenMetrics(coil);
          spawnInteractionSparks(metrics.x, metrics.y, true);
        }
      }
    }

    if (pulse.elapsed >= pulse.duration) {
      ACTIVE_PULSES.splice(i, 1);
    }
  }

  for (const spark of INTERACTION_SPARKS) {
    if (!spark.active) {
      continue;
    }
    spark.life += deltaSeconds;
    if (spark.life >= spark.maxLife) {
      spark.active = false;
      continue;
    }
    spark.x += spark.vx * deltaSeconds;
    spark.y += spark.vy * deltaSeconds;
    spark.vx *= Math.exp(-3.5 * deltaSeconds);
    spark.vy *= Math.exp(-3.5 * deltaSeconds);
  }
}

function drawRoundedRectPath(x, y, width, height, radius) {
  const r = Math.min(radius, width * 0.5, height * 0.5);
  context.beginPath();
  context.moveTo(x + r, y);
  context.lineTo(x + width - r, y);
  context.quadraticCurveTo(x + width, y, x + width, y + r);
  context.lineTo(x + width, y + height - r);
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  context.lineTo(x + r, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - r);
  context.lineTo(x, y + r);
  context.quadraticCurveTo(x, y, x + r, y);
  context.closePath();
}

function drawInteractionTether(playerPos, targetComponent, time) {
  const targetMetrics = getSolenoidScreenMetrics(targetComponent);
  const dx = targetMetrics.x - playerPos.x;
  const dy = targetMetrics.y - playerPos.y;
  const dist = Math.hypot(dx, dy);

  if (dist < 1) {
    return;
  }

  const startOffset = Math.min(dist * 0.4, gameState.player.halfWidth * viewWidth * 0.9);
  const endOffset = Math.min(dist * 0.4, targetMetrics.radius * 1.15);
  const ux = dx / dist;
  const uy = dy / dist;
  const x1 = playerPos.x + ux * startOffset;
  const y1 = playerPos.y + uy * startOffset;
  const x2 = targetMetrics.x - ux * endOffset;
  const y2 = targetMetrics.y - uy * endOffset;

  const pulse = 0.45 + 0.35 * Math.sin(time * 6);
  const proximity = gameState.interaction.targetProximity;
  const flashBoost = gameState.interaction.promptFlashTimer > 0 ? 0.38 : 0;
  const lineAlpha = Math.min(0.95, 0.34 + proximity * 0.28 + pulse * 0.22 + flashBoost);

  context.save();

  // Soft outer tether glow
  context.strokeStyle = targetComponent.engaged
    ? `rgba(148, 255, 224, ${lineAlpha * 0.28})`
    : `rgba(108, 248, 227, ${lineAlpha * 0.24})`;
  context.lineWidth = Math.max(4, viewWidth * (0.0055 + flashBoost * 0.004));
  context.lineCap = "round";
  context.beginPath();
  context.moveTo(x1, y1);
  context.lineTo(x2, y2);
  context.stroke();

  // Animated conduit dashes
  context.strokeStyle = targetComponent.engaged
    ? `rgba(168, 255, 232, ${lineAlpha})`
    : `rgba(116, 248, 255, ${lineAlpha})`;
  context.lineWidth = Math.max(1.5, viewWidth * 0.0024);
  context.setLineDash([Math.max(4, viewWidth * 0.006), Math.max(5, viewWidth * 0.008)]);
  context.lineDashOffset = -time * (28 + proximity * 24);
  context.beginPath();
  context.moveTo(x1, y1);
  context.lineTo(x2, y2);
  context.stroke();
  context.setLineDash([]);

  // Endpoint lock nodes
  const nodeRadius = Math.max(2.2, viewWidth * (0.0032 + flashBoost * 0.0018));
  context.fillStyle = targetComponent.engaged ? `rgba(196, 255, 240, ${lineAlpha})` : `rgba(162, 255, 246, ${lineAlpha})`;
  context.beginPath();
  context.arc(x1, y1, nodeRadius * 0.85, 0, Math.PI * 2);
  context.arc(x2, y2, nodeRadius, 0, Math.PI * 2);
  context.fill();

  context.restore();
}

function drawSolenoidComponent(component, time) {
  const { x, y, radius, interactRadius } = getSolenoidScreenMetrics(component);
  const isTarget = component.id === gameState.interaction.targetId;
  const isEngaged = component.engaged;
  const highlight = component.highlight;
  const approach = component.approach;
  const charge = component.chargeGlow;
  const pingHint = component.pingHintTimer > 0 ? component.pingHintTimer / 0.5 : 0;
  const pulse = 0.72 + 0.28 * Math.sin(time * 2.4 + component.phase);
  const playerPos = getPlayerScreenCenter(false);

  context.save();

  // Proximity field boundary: subtle when idle, wakes up on approach, locks on in range
  context.save();
  context.translate(x, y);
  context.rotate(highlight > 0.02 ? time * 0.45 * highlight : 0);
  const ringAlpha = (isEngaged ? 0.14 : 0.07) + approach * 0.1 + highlight * (0.24 + 0.14 * pulse) + pingHint * 0.3;
  context.strokeStyle = isEngaged
    ? `rgba(130, 255, 226, ${Math.min(0.9, ringAlpha)})`
    : `rgba(108, 224, 218, ${Math.min(0.9, ringAlpha)})`;
  context.lineWidth = Math.max(1.1, viewWidth * (0.0014 + approach * 0.0004 + highlight * 0.0009 + pingHint * 0.001));
  context.setLineDash([Math.max(5, viewWidth * 0.009), Math.max(6, viewWidth * 0.011)]);
  context.beginPath();
  context.arc(0, 0, interactRadius, 0, Math.PI * 2);
  context.stroke();
  context.setLineDash([]);
  context.restore();

  // Directional approach notch on range ring when approaching outside range
  if (approach > 0.05 && highlight < 0.95) {
    const angleToPlayer = Math.atan2(playerPos.y - y, playerPos.x - x);
    const arcAlpha = approach * (1 - highlight * 0.65) * 0.55;
    context.strokeStyle = `rgba(148, 255, 238, ${arcAlpha})`;
    context.lineWidth = Math.max(2, viewWidth * 0.0028);
    context.lineCap = "round";
    context.beginPath();
    context.arc(x, y, interactRadius, angleToPlayer - 0.22, angleToPlayer + 0.22);
    context.stroke();
  }

  // Dynamic proximity signal gauge arc around coil when targeted
  if (highlight > 0.04) {
    const proximity = isTarget ? gameState.interaction.targetProximity : 0;
    const gaugeRadius = radius * (1.42 - proximity * 0.14);
    const sweep = Math.PI * 2 * (0.22 + proximity * 0.78);
    const startAngle = -Math.PI * 0.5 + time * 0.8;
    context.strokeStyle = isEngaged
      ? `rgba(176, 255, 236, ${0.42 * highlight + 0.35 * proximity})`
      : `rgba(108, 248, 227, ${0.38 * highlight + 0.35 * proximity})`;
    context.lineWidth = Math.max(1.6, viewWidth * 0.0024);
    context.lineCap = "round";
    context.beginPath();
    context.arc(x, y, gaugeRadius, startAngle, startAngle + sweep);
    context.stroke();
  }

  // Local state-transition ring: expands when engaged, contracts when disengaged
  if (component.feedbackTimer > 0) {
    const progress = 1 - component.feedbackTimer / 0.45;
    const ringRadius = isEngaged
      ? radius * (1.12 + progress * 1.48)
      : radius * (2.2 - progress * 1.1);
    const ringAlpha = (1 - progress) * 0.85;
    context.strokeStyle = isEngaged
      ? `rgba(162, 255, 232, ${ringAlpha})`
      : `rgba(242, 174, 128, ${ringAlpha})`;
    context.lineWidth = Math.max(1.6, viewWidth * 0.0032 * (1 - progress * 0.5));
    context.beginPath();
    context.arc(x, y, ringRadius, 0, Math.PI * 2);
    context.stroke();
  }

  // Ambient bioluminescent coil halo (bright aqua when engaged, faint cool slate when disengaged)
  const pulseFlash = component.pulseGlowTimer > 0 ? component.pulseGlowTimer / 0.55 : 0;
  const auraRadius = radius * (1.5 + charge * 0.9 + highlight * 0.35 + pulseFlash * 0.75);
  const aura = context.createRadialGradient(x, y, radius * 0.2, x, y, auraRadius);
  const auraAlpha = Math.min(0.9, (0.08 + charge * 0.3 + highlight * 0.14) * pulse + pulseFlash * 0.45);
  aura.addColorStop(0, isEngaged || pulseFlash > 0 ? `rgba(148, 255, 232, ${auraAlpha})` : `rgba(82, 184, 206, ${auraAlpha})`);
  aura.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = aura;
  context.beginPath();
  context.arc(x, y, auraRadius, 0, Math.PI * 2);
  context.fill();

  // Engaged state orbiting flux arcs around the housing
  if (charge > 0.04) {
    const orbitRadius = radius * 1.18;
    const orbitAngle = time * 1.9 + component.phase;
    context.strokeStyle = `rgba(156, 255, 232, ${charge * (0.45 + 0.25 * pulse)})`;
    context.lineWidth = Math.max(1.4, viewWidth * 0.0022);
    context.lineCap = "round";
    for (let arcIndex = 0; arcIndex < 2; arcIndex += 1) {
      const start = orbitAngle + arcIndex * Math.PI;
      context.beginPath();
      context.arc(x, y, orbitRadius, start, start + Math.PI * 0.42);
      context.stroke();
    }
  }

  // Underwater housing frame & end-caps
  const bodyW = radius * 1.48;
  const bodyH = radius * 1.12;
  const housingGrad = context.createLinearGradient(x - bodyW * 0.5, y - bodyH * 0.5, x + bodyW * 0.5, y + bodyH * 0.5);
  housingGrad.addColorStop(0, isEngaged ? "#0d4a5c" : "#082b38");
  housingGrad.addColorStop(0.5, isEngaged ? "#177586" : "#0e4352");
  housingGrad.addColorStop(1, isEngaged ? "#093948" : "#06212c");

  context.fillStyle = housingGrad;
  context.strokeStyle = isTarget
    ? "#b6ffe8"
    : isEngaged
      ? "#7affea"
      : "rgba(116, 204, 214, 0.46)";
  context.lineWidth = Math.max(1.4, viewWidth * (isTarget ? 0.0028 : isEngaged ? 0.0023 : 0.0018));
  drawRoundedRectPath(x - bodyW * 0.5, y - bodyH * 0.5, bodyW, bodyH, radius * 0.26);
  context.fill();
  context.stroke();

  // Central magnetic core shaft
  const coreH = bodyH * 0.38;
  const coreGrad = context.createLinearGradient(x - bodyW * 0.42, y, x + bodyW * 0.42, y);
  coreGrad.addColorStop(0, isEngaged ? "#166270" : "#0c3542");
  coreGrad.addColorStop(0.5, isEngaged ? "#c4fff3" : "#2e7382");
  coreGrad.addColorStop(1, isEngaged ? "#166270" : "#0c3542");
  context.fillStyle = coreGrad;
  drawRoundedRectPath(x - bodyW * 0.42, y - coreH * 0.5, bodyW * 0.84, coreH, coreH * 0.4);
  context.fill();

  // Helical solenoid windings
  const turns = 5;
  const coilSpan = bodyW * 0.64;
  const startX = x - coilSpan * 0.5;
  const coilTop = y - bodyH * 0.36;
  const coilBottom = y + bodyH * 0.36;

  context.lineCap = "round";
  for (let i = 0; i < turns; i += 1) {
    const turnX = startX + (i / (turns - 1)) * coilSpan;
    const shimmer = 0.78 + 0.22 * Math.sin(time * 5.2 - i * 0.9 + component.phase);
    const wireGlow = (0.55 + charge * 0.42 + highlight * 0.12) * shimmer;

    context.strokeStyle = isEngaged
      ? `rgba(164, 255, 234, ${Math.min(1, wireGlow)})`
      : `rgba(208, 138, 92, ${0.68 + highlight * 0.22})`;
    context.lineWidth = Math.max(2, radius * 0.17);
    context.beginPath();
    context.moveTo(turnX - radius * 0.06, coilTop);
    context.lineTo(turnX + radius * 0.06, coilBottom);
    context.stroke();

    context.strokeStyle = isEngaged
      ? `rgba(236, 255, 251, ${0.45 + charge * 0.45 * shimmer})`
      : `rgba(246, 200, 158, ${0.26 + highlight * 0.24})`;
    context.lineWidth = Math.max(1, radius * 0.065);
    context.beginPath();
    context.moveTo(turnX - radius * 0.03, coilTop + bodyH * 0.1);
    context.lineTo(turnX + radius * 0.03, coilBottom - bodyH * 0.1);
    context.stroke();
  }

  // Status indicator beacon at top of housing
  const ledY = y - bodyH * 0.5;
  const ledRadius = Math.max(2.6, radius * 0.15);
  if (isEngaged) {
    const ledGlow = context.createRadialGradient(x, ledY, 0.5, x, ledY, ledRadius * 3.2);
    ledGlow.addColorStop(0, `rgba(168, 255, 235, ${0.75 * pulse})`);
    ledGlow.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.fillStyle = ledGlow;
    context.beginPath();
    context.arc(x, ledY, ledRadius * 3.2, 0, Math.PI * 2);
    context.fill();
  }
  context.fillStyle = isEngaged ? "#b6ffe8" : isTarget ? "#e8b48a" : "#8c6958";
  context.beginPath();
  context.arc(x, ledY, ledRadius, 0, Math.PI * 2);
  context.fill();

  // Target lock-on corner brackets when interaction is available
  if (highlight > 0.05) {
    const bracketRadius = radius * (1.16 - highlight * 0.12);
    const bracketLen = radius * 0.34;
    const alpha = Math.min(1, highlight * (0.78 + 0.22 * pulse));
    context.strokeStyle = isEngaged
      ? `rgba(182, 255, 232, ${alpha})`
      : `rgba(116, 252, 234, ${alpha})`;
    context.lineWidth = Math.max(1.6, viewWidth * 0.0026);
    context.lineCap = "round";

    const corners = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1]
    ];
    for (const [sx, sy] of corners) {
      const cx = x + sx * bracketRadius;
      const cy = y + sy * bracketRadius;
      context.beginPath();
      context.moveTo(cx - sx * bracketLen, cy);
      context.lineTo(cx, cy);
      context.lineTo(cx, cy - sy * bracketLen);
      context.stroke();
    }
  }

  // Per-coil label and independent engaged/disengaged status badge below housing
  const labelSize = Math.max(9, Math.round(viewWidth * 0.0112));
  const stateLabel = isEngaged ? "ENGAGED" : "DISENGAGED";
  const tagText = `${component.label} · ${stateLabel}`;
  context.font = `700 ${labelSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
  context.textBaseline = "middle";

  const tagDotR = Math.max(2, labelSize * 0.22);
  const tagPadX = labelSize * 0.55;
  const tagGap = labelSize * 0.42;
  const tagTextW = context.measureText(tagText).width;
  const tagW = tagPadX * 2 + tagDotR * 2 + tagGap + tagTextW;
  const tagH = Math.max(15, labelSize * 1.55);
  const tagX = x - tagW * 0.5;
  const tagY = y + bodyH * 0.5 + Math.max(6, radius * 0.25);

  context.fillStyle = isEngaged ? "rgba(6, 38, 48, 0.86)" : "rgba(4, 22, 32, 0.78)";
  context.strokeStyle = isEngaged
    ? `rgba(128, 255, 226, ${0.58 + highlight * 0.34})`
    : `rgba(148, 198, 206, ${0.26 + approach * 0.18 + highlight * 0.36})`;
  context.lineWidth = 1;
  drawRoundedRectPath(tagX, tagY, tagW, tagH, tagH * 0.45);
  context.fill();
  context.stroke();

  context.fillStyle = isEngaged ? "#a8ffeb" : "#d89472";
  context.beginPath();
  context.arc(tagX + tagPadX + tagDotR, tagY + tagH * 0.5, tagDotR, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = isEngaged ? "#d8fff6" : "#a8cfd4";
  context.textAlign = "left";
  context.fillText(tagText, tagX + tagPadX + tagDotR * 2 + tagGap, tagY + tagH * 0.53);

  context.restore();
}

function drawInteractionSparks() {
  context.save();
  for (const spark of INTERACTION_SPARKS) {
    if (!spark.active) {
      continue;
    }
    const progress = spark.life / spark.maxLife;
    const alpha = (1 - progress) * 0.9;
    if (spark.colorMode === "hazard") {
      context.fillStyle = `rgba(255, 130, 156, ${alpha})`;
    } else if (spark.colorMode === "engaged") {
      context.fillStyle = `rgba(176, 255, 234, ${alpha})`;
    } else {
      context.fillStyle = `rgba(132, 228, 255, ${alpha})`;
    }
    context.beginPath();
    context.arc(spark.x, spark.y, spark.radius * (1 - progress * 0.45), 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

function evaluateQuadraticBezier(p0, p1, p2, t) {
  const inv = 1 - t;
  return {
    x: inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x,
    y: inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y
  };
}

function drawEnergyPacket(x, y, radius, alpha) {
  if (alpha <= 0.01) {
    return;
  }

  const halo = context.createRadialGradient(x, y, 0.5, x, y, radius * 3.1);
  halo.addColorStop(0, `rgba(176, 255, 240, ${alpha * 0.85})`);
  halo.addColorStop(0.45, `rgba(92, 242, 224, ${alpha * 0.35})`);
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = halo;
  context.beginPath();
  context.arc(x, y, radius * 3.1, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = `rgba(238, 255, 252, ${alpha})`;
  context.beginPath();
  context.arc(x, y, radius, 0, Math.PI * 2);
  context.fill();
}

function drawMagneticFieldPair(coilA, coilB, pairIndex, time) {
  const strength = Math.min(coilA.chargeGlow, coilB.chargeGlow);
  if (strength <= 0.02) {
    return;
  }

  const a = getSolenoidScreenMetrics(coilA);
  const b = getSolenoidScreenMetrics(coilB);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) {
    return;
  }

  const ux = dx / dist;
  const uy = dy / dist;
  const nx = -uy;
  const ny = ux;
  const endpointOffset = Math.min(dist * 0.25, a.radius * 0.62);
  const pStart = { x: a.x + ux * endpointOffset, y: a.y + uy * endpointOffset };
  const pEnd = { x: b.x - ux * endpointOffset, y: b.y - uy * endpointOffset };
  const span = Math.hypot(pEnd.x - pStart.x, pEnd.y - pStart.y);

  const midX = (pStart.x + pEnd.x) * 0.5;
  const midY = (pStart.y + pEnd.y) * 0.5;
  const breathe = Math.sin(time * 2.3 + pairIndex * 1.35);
  const bow = span * (0.088 + 0.014 * breathe);
  const ctrlPos = { x: midX + nx * bow, y: midY + ny * bow };
  const ctrlNeg = { x: midX - nx * bow, y: midY - ny * bow };
  const ctrlCenter = { x: midX, y: midY };
  const shimmer = 0.8 + 0.2 * Math.sin(time * 4.1 + pairIndex * 0.9);

  context.save();
  context.globalCompositeOperation = "screen";
  context.lineCap = "round";

  // Soft outer volumetric field glow along center conduit
  context.strokeStyle = `rgba(74, 240, 218, ${0.14 * strength * shimmer})`;
  context.lineWidth = Math.max(6, viewWidth * 0.011);
  context.beginPath();
  context.moveTo(pStart.x, pStart.y);
  context.lineTo(pEnd.x, pEnd.y);
  context.stroke();

  // Oscillating electromagnetic core wave
  const segments = 20;
  context.strokeStyle = `rgba(176, 255, 240, ${0.62 * strength * shimmer})`;
  context.lineWidth = Math.max(1.5, viewWidth * 0.0024);
  context.beginPath();
  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const envelope = Math.sin(t * Math.PI);
    const wave = Math.sin(t * Math.PI * 4 - time * 6.5 + pairIndex) * span * 0.018 * envelope;
    const wx = pStart.x + (pEnd.x - pStart.x) * t + nx * wave;
    const wy = pStart.y + (pEnd.y - pStart.y) * t + ny * wave;
    if (i === 0) {
      context.moveTo(wx, wy);
    } else {
      context.lineTo(wx, wy);
    }
  }
  context.stroke();

  // Outer symmetrical curved magnetic flux arcs
  const arcConfigs = [
    { ctrl: ctrlPos, dashSpeed: -36 },
    { ctrl: ctrlNeg, dashSpeed: 36 }
  ];
  for (const arc of arcConfigs) {
    context.strokeStyle = `rgba(104, 246, 228, ${0.24 * strength})`;
    context.lineWidth = Math.max(1.2, viewWidth * 0.0018);
    context.beginPath();
    context.moveTo(pStart.x, pStart.y);
    context.quadraticCurveTo(arc.ctrl.x, arc.ctrl.y, pEnd.x, pEnd.y);
    context.stroke();

    context.strokeStyle = `rgba(182, 255, 242, ${0.42 * strength * shimmer})`;
    context.lineWidth = Math.max(1.2, viewWidth * 0.0017);
    context.setLineDash([Math.max(6, viewWidth * 0.012), Math.max(8, viewWidth * 0.016)]);
    context.lineDashOffset = time * arc.dashSpeed;
    context.beginPath();
    context.moveTo(pStart.x, pStart.y);
    context.quadraticCurveTo(arc.ctrl.x, arc.ctrl.y, pEnd.x, pEnd.y);
    context.stroke();
    context.setLineDash([]);
  }

  // Flowing energy packets circulating along outer flux arcs and core line (rate scales with FLOOD vs EBB)
  const isEbb = gameState.current.phase === "EBB";
  const flowSpeedScale = isEbb ? 0.62 : 1.32;
  const orbRadius = Math.max(2, viewWidth * 0.0034);
  const arcPacketCount = 3;
  const arcSpeed = 0.34 * flowSpeedScale;
  for (let k = 0; k < arcPacketCount; k += 1) {
    const phasePos = (time * arcSpeed + k / arcPacketCount + pairIndex * 0.17) % 1;
    const posA = evaluateQuadraticBezier(pStart, ctrlPos, pEnd, phasePos);
    const fadePos = Math.min(1, Math.sin(phasePos * Math.PI) * 2.1);
    drawEnergyPacket(posA.x, posA.y, orbRadius * 0.85, strength * fadePos * 0.9);

    const phaseNeg = 1 - ((time * arcSpeed + k / arcPacketCount + pairIndex * 0.31) % 1);
    const posB = evaluateQuadraticBezier(pStart, ctrlNeg, pEnd, phaseNeg);
    const fadeNeg = Math.min(1, Math.sin(phaseNeg * Math.PI) * 2.1);
    drawEnergyPacket(posB.x, posB.y, orbRadius * 0.85, strength * fadeNeg * 0.9);
  }

  const corePacketCount = 2;
  const coreSpeed = 0.52 * flowSpeedScale;
  for (let k = 0; k < corePacketCount; k += 1) {
    const t = (time * coreSpeed + k / corePacketCount + pairIndex * 0.23) % 1;
    const pos = evaluateQuadraticBezier(pStart, ctrlCenter, pEnd, t);
    const fade = Math.min(1, Math.sin(t * Math.PI) * 2.3);
    drawEnergyPacket(pos.x, pos.y, orbRadius * 1.05, strength * fade);
  }

  context.restore();
}

function drawMagneticFieldConnections(time) {
  let pairIndex = 0;
  for (let i = 0; i < gameState.solenoids.length; i += 1) {
    for (let j = i + 1; j < gameState.solenoids.length; j += 1) {
      drawMagneticFieldPair(gameState.solenoids[i], gameState.solenoids[j], pairIndex, time);
      pairIndex += 1;
    }
  }
}

function drawPulseShockwave(coil, localTime, duration, phaseId = "FLOOD") {
  if (localTime < 0 || localTime > duration) {
    return;
  }

  const progress = localTime / duration;
  const eased = 1 - Math.pow(1 - progress, 2.2);
  const { x, y, radius, interactRadius } = getSolenoidScreenMetrics(coil);
  const waveRadius = radius * 1.1 + eased * (interactRadius * 1.35 - radius);
  const alpha = (1 - progress) * 0.9;
  const isEbb = phaseId === "EBB";

  context.save();
  context.globalCompositeOperation = "screen";

  // Soft outer electromagnetic corona ring
  context.strokeStyle = isEbb
    ? `rgba(126, 198, 255, ${alpha * 0.48})`
    : `rgba(98, 248, 232, ${alpha * 0.42})`;
  context.lineWidth = Math.max(4, viewWidth * 0.009 * (1 - progress * 0.55));
  context.beginPath();
  context.arc(x, y, waveRadius, 0, Math.PI * 2);
  context.stroke();

  // Sharp inner electric-white wavefront ring
  context.strokeStyle = isEbb
    ? `rgba(210, 236, 255, ${alpha})`
    : `rgba(226, 255, 251, ${alpha})`;
  context.lineWidth = Math.max(1.5, viewWidth * 0.0028 * (1 - progress * 0.4));
  context.beginPath();
  context.arc(x, y, waveRadius, 0, Math.PI * 2);
  context.stroke();

  context.restore();
}

function drawElectricSurgeBolt(coilA, coilB, headProgress, alpha, seed, time, phaseId = "FLOOD") {
  if (alpha <= 0.01 || headProgress <= 0.01) {
    return;
  }

  const a = getSolenoidScreenMetrics(coilA);
  const b = getSolenoidScreenMetrics(coilB);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const dist = Math.hypot(dx, dy);
  if (dist < 2) {
    return;
  }

  const ux = dx / dist;
  const uy = dy / dist;
  const nx = -uy;
  const ny = ux;
  const steps = 12;
  const clampedHead = Math.min(1, headProgress);
  const maxStep = Math.max(1, Math.ceil(steps * clampedHead));
  const isEbb = phaseId === "EBB";

  context.save();
  context.globalCompositeOperation = "screen";
  context.lineCap = "round";
  context.lineJoin = "round";

  const traceBolt = () => {
    context.beginPath();
    context.moveTo(a.x, a.y);
    for (let i = 1; i <= maxStep; i += 1) {
      const t = Math.min(clampedHead, i / steps);
      const envelope = Math.sin(t * Math.PI);
      const jitter = (Math.sin(i * 11.7 + time * 38 + seed * 3.1) + Math.cos(i * 5.3 - time * 27 + seed)) * 0.5;
      const offset = jitter * dist * 0.032 * envelope;
      const px = a.x + dx * t + nx * offset;
      const py = a.y + dy * t + ny * offset;
      context.lineTo(px, py);
    }
  };

  // Outer electric arc glow
  traceBolt();
  context.strokeStyle = isEbb
    ? `rgba(128, 198, 255, ${alpha * 0.5})`
    : `rgba(116, 252, 238, ${alpha * 0.48})`;
  context.lineWidth = Math.max(4.5, viewWidth * 0.0085);
  context.stroke();

  // Bright crackling core bolt
  traceBolt();
  context.strokeStyle = isEbb
    ? `rgba(218, 240, 255, ${alpha})`
    : `rgba(238, 255, 252, ${alpha})`;
  context.lineWidth = Math.max(1.6, viewWidth * 0.0028);
  context.stroke();

  // Leading surge head orb while traveling between coils
  if (headProgress < 1) {
    const headX = a.x + dx * clampedHead;
    const headY = a.y + dy * clampedHead;
    drawEnergyPacket(headX, headY, Math.max(3, viewWidth * 0.0052), alpha);
  }

  context.restore();
}

function drawElectricalPulses(time) {
  for (const pulse of ACTIVE_PULSES) {
    const origin = gameState.solenoids.find((item) => item.id === pulse.originId);
    if (!origin) {
      continue;
    }

    const targets = pulse.coilIds
      .filter((id) => id !== pulse.originId)
      .map((id) => gameState.solenoids.find((item) => item.id === id))
      .filter(Boolean);

    const shockDuration = pulse.phaseId === "EBB" ? 0.85 : 0.62;
    drawPulseShockwave(origin, pulse.elapsed, shockDuration, pulse.phaseId);

    const surgeT = Math.min(1, pulse.elapsed / Math.max(0.01, pulse.surgeDuration));
    const boltFade = pulse.elapsed <= pulse.surgeDuration
      ? 1
      : Math.max(0, 1 - (pulse.elapsed - pulse.surgeDuration) / 0.45);

    targets.forEach((targetCoil, index) => {
      drawElectricSurgeBolt(origin, targetCoil, surgeT, boltFade * 0.95, index + 1, time, pulse.phaseId);
      if (pulse.elapsed >= pulse.surgeDuration) {
        drawPulseShockwave(targetCoil, pulse.elapsed - pulse.surgeDuration, shockDuration, pulse.phaseId);
      }
    });

    // Secondary cross-network arc ripple between connected target coils
    if (targets.length > 1 && pulse.elapsed >= pulse.surgeDuration) {
      const rippleElapsed = pulse.elapsed - pulse.surgeDuration;
      const rippleDuration = pulse.phaseId === "EBB" ? 0.42 : 0.26;
      const rippleT = Math.min(1, rippleElapsed / rippleDuration);
      const rippleAlpha = Math.max(0, 1 - rippleElapsed / 0.55) * 0.72;
      for (let i = 0; i < targets.length; i += 1) {
        for (let j = i + 1; j < targets.length; j += 1) {
          drawElectricSurgeBolt(targets[i], targets[j], rippleT, rippleAlpha, i * 3 + j + 7, time, pulse.phaseId);
        }
      }
    }
  }
}

function drawSolenoids(time) {
  drawMagneticFieldConnections(time);
  drawElectricalPulses(time);

  const target = gameState.solenoids.find((item) => item.id === gameState.interaction.targetId);
  if (target) {
    drawInteractionTether(getPlayerScreenCenter(true), target, time);
  }

  for (const component of gameState.solenoids) {
    drawSolenoidComponent(component, time);
  }
  drawInteractionSparks();
}

function drawInteractionStatusBanner(time) {
  const target = gameState.solenoids.find((item) => item.id === gameState.interaction.targetId);
  const engagedCount = gameState.solenoids.reduce((count, component) => count + (component.engaged ? 1 : 0), 0);
  let fontSize = Math.max(10, Math.round(viewWidth * 0.0135));
  const bannerY = Math.max(6, PLAY_BOUNDS.top * viewHeight * 0.2);
  const interactHint = activeInputMode === "touch" ? "TAP ACTION" : "PRESS E OR SPACE";
  const pulseHint = activeInputMode === "touch" ? "TAP ACTION / PULSE" : "PRESS P TO PULSE";

  let statusText = engagedCount > 0
    ? `${engagedCount} COIL${engagedCount > 1 ? "S" : ""} ENGAGED · ${pulseHint}`
    : `APPROACH A COIL · ${interactHint}`;
  let dotColor = engagedCount > 0 ? "#7affea" : "rgba(108, 248, 227, 0.55)";
  let borderAlpha = engagedCount > 0 ? 0.45 : 0.28;
  let bannerAlpha = gameState.interaction.hasInteracted && engagedCount === 0 ? 0.62 : 0.88;

  if (gameState.interaction.errorFlashTimer > 0) {
    statusText = gameState.interaction.errorBannerText || "INCORRECT ACTION · -1 LIFE";
    dotColor = "#ff7c96";
    borderAlpha = 0.85;
    bannerAlpha = 0.98;
  } else if (gameState.interaction.pulseBannerTimer > 0) {
    const count = gameState.interaction.pulseBannerCount;
    const tag = gameState.interaction.pulseBannerTag || "PULSE SENT";
    statusText = `${tag} · ${count} COIL${count > 1 ? "S" : ""} ENERGIZED`;
    dotColor = gameState.current.phase === "EBB" ? "#88ccff" : "#e8fffb";
    borderAlpha = 0.88;
    bannerAlpha = 0.98;
  } else if (gameState.interaction.pulseEmptyTimer > 0) {
    statusText = "NO ENGAGED COILS · ENGAGE A COIL FIRST";
    dotColor = "#e8b48a";
    borderAlpha = 0.58;
    bannerAlpha = 0.94;
  } else if (target) {
    const stateLabel = target.engaged ? "ENGAGED" : "DISENGAGED";
    statusText = `${target.label} (${stateLabel}) · ${interactHint}`;
    dotColor = target.engaged ? "#a8ffeb" : "#d89472";
    borderAlpha = 0.65;
    bannerAlpha = 0.95;
  } else if (gameState.interaction.searchPingTimer > 0) {
    statusText = "OUT OF RANGE · MOVE NEAR A COIL";
    dotColor = "#88dcff";
    borderAlpha = 0.55;
    bannerAlpha = 0.92;
  }

  context.save();
  context.globalAlpha = bannerAlpha;
  context.textBaseline = "middle";

  const maxPillWidth = Math.max(120, viewWidth - 16);
  context.font = `600 ${fontSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
  let textWidth = context.measureText(statusText).width;
  const maxTextBudget = maxPillWidth - fontSize * 3;
  if (textWidth > maxTextBudget && textWidth > 0) {
    fontSize = Math.max(8, Math.floor(fontSize * (maxTextBudget / textWidth)));
    context.font = `600 ${fontSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
    textWidth = context.measureText(statusText).width;
  }

  const dotRadius = Math.max(2.4, fontSize * 0.24);
  const padX = fontSize * 0.85;
  const gap = fontSize * 0.55;
  const pillW = Math.min(maxPillWidth, padX * 2 + dotRadius * 2 + gap + textWidth);
  const pillH = Math.max(18, fontSize * 1.72);
  const pillX = (viewWidth - pillW) * 0.5;

  context.fillStyle = "rgba(3, 22, 34, 0.8)";
  context.strokeStyle = `rgba(108, 248, 227, ${borderAlpha})`;
  context.lineWidth = 1;
  drawRoundedRectPath(pillX, bannerY, pillW, pillH, pillH * 0.5);
  context.fill();
  context.stroke();

  const dotPulse = target ? 0.72 + 0.28 * Math.sin(time * 5) : 1;
  context.fillStyle = dotColor;
  context.beginPath();
  context.arc(pillX + padX + dotRadius, bannerY + pillH * 0.5, dotRadius * (0.9 + 0.15 * dotPulse), 0, Math.PI * 2);
  context.fill();

  context.fillStyle = target ? "#e8fffb" : "#b8e9e6";
  context.textAlign = "left";
  context.fillText(statusText, pillX + padX + dotRadius * 2 + gap, bannerY + pillH * 0.52);

  context.restore();
}

function drawInteractionPrompt(time) {
  drawInteractionStatusBanner(time);

  const target = gameState.solenoids.find((item) => item.id === gameState.interaction.targetId);
  if (!target || target.highlight < 0.12) {
    return;
  }

  const { x, y, radius } = getSolenoidScreenMetrics(target);
  const bob = Math.sin(time * 4.2) * Math.max(1.5, viewHeight * 0.003);
  const flashProgress = gameState.interaction.promptFlashTimer / 0.28;
  const flashScale = flashProgress > 0 ? 1 + flashProgress * 0.08 : 1;
  const fontSize = Math.max(11, Math.round(viewWidth * 0.0155));
  const actionLabel = target.engaged ? "DISENGAGE" : "ENGAGE";
  const keyText = activeInputMode === "touch" ? "ACTION" : "E / SPACE";

  context.save();
  context.font = `700 ${fontSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
  context.textBaseline = "middle";

  const keyWidth = context.measureText(keyText).width + fontSize * 0.9;
  const actionWidth = context.measureText(`${target.label} · ${actionLabel}`).width;
  const gap = fontSize * 0.55;
  const padX = fontSize * 0.65;
  const pillW = padX * 2 + keyWidth + gap + actionWidth;
  const pillH = Math.max(24, fontSize * 1.95);

  const margin = Math.max(8, viewWidth * 0.012);
  let pillX = x - pillW * 0.5;
  pillX = Math.max(margin, Math.min(viewWidth - pillW - margin, pillX));

  let pillY = y - radius * 1.55 - pillH + bob;
  if (pillY < Math.max(margin, PLAY_BOUNDS.top * viewHeight)) {
    pillY = y + radius * 2.15 - bob;
  }

  const centerX = pillX + pillW * 0.5;
  const centerY = pillY + pillH * 0.5;
  context.globalAlpha = Math.min(1, target.highlight * 1.15);
  context.translate(centerX, centerY);
  context.scale(flashScale, flashScale);
  context.translate(-centerX, -centerY);

  // Prompt backdrop pill
  context.fillStyle = "rgba(3, 24, 36, 0.94)";
  context.strokeStyle = target.engaged ? "rgba(154, 255, 228, 0.92)" : "rgba(108, 248, 227, 0.88)";
  context.lineWidth = Math.max(1.2, viewWidth * 0.002);
  drawRoundedRectPath(pillX, pillY, pillW, pillH, pillH * 0.45);
  context.fill();
  context.stroke();

  // Keycap badge (highlights when pressed)
  const keyX = pillX + padX;
  const keyY = pillY + pillH * 0.16;
  const keyH = pillH * 0.68;
  context.fillStyle = flashProgress > 0
    ? "rgba(162, 255, 232, 0.48)"
    : target.engaged
      ? "rgba(108, 248, 227, 0.24)"
      : "rgba(66, 212, 224, 0.2)";
  context.strokeStyle = "rgba(182, 255, 232, 0.82)";
  context.lineWidth = 1;
  drawRoundedRectPath(keyX, keyY, keyWidth, keyH, keyH * 0.32);
  context.fill();
  context.stroke();

  context.fillStyle = "#e8fffb";
  context.textAlign = "center";
  context.fillText(keyText, keyX + keyWidth * 0.5, pillY + pillH * 0.52);

  // Component + action label
  context.fillStyle = target.engaged ? "#b6ffe8" : "#6cf8e3";
  context.textAlign = "left";
  context.fillText(`${target.label} · ${actionLabel}`, keyX + keyWidth + gap, pillY + pillH * 0.52);

  context.restore();
}

function normalizeControlKey(event) {
  if (event.code === "Space" || event.key === " ") {
    return " ";
  }
  return event.key.length === 1 ? event.key.toLowerCase() : event.key;
}

function startGame() {
  if (gameState.phase !== "home") {
    return;
  }
  loadLevel(1, { resetAllScore: true });
  gameState.phase = "playing";
  if (storyIntroOverlay) {
    storyIntroOverlay.hidden = true;
  }
  if (document.activeElement instanceof HTMLElement) {
    document.activeElement.blur();
  }
}

function getMovementKeyBinding(event, normalizedKey) {
  const keyAction = MOVEMENT_KEY_MAP[normalizedKey];
  if (keyAction) {
    return { token: `key:${normalizedKey}`, direction: keyAction };
  }
  const codeAction = MOVEMENT_CODE_MAP[event.code];
  if (codeAction) {
    return { token: `code:${event.code}`, direction: codeAction };
  }
  return null;
}

function handleKeyDown(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) {
    return;
  }

  if (gameState.phase === "home") {
    if (event.key === "Enter" && document.activeElement !== startGameButton) {
      event.preventDefault();
      activeInputMode = "keyboard";
      startGame();
    }
    return;
  }

  if (gameState.phase !== "playing") {
    return;
  }

  const normalizedKey = normalizeControlKey(event);

  if (INTERACTION_KEYS.has(normalizedKey)) {
    event.preventDefault();
    activeInputMode = "keyboard";
    if (!event.repeat && !heldInteractionKeys.has(normalizedKey)) {
      heldInteractionKeys.add(normalizedKey);
      triggerSolenoidInteraction();
    }
    return;
  }

  if (PULSE_KEYS.has(normalizedKey)) {
    event.preventDefault();
    activeInputMode = "keyboard";
    if (!event.repeat && !heldInteractionKeys.has(normalizedKey)) {
      heldInteractionKeys.add(normalizedKey);
      triggerElectricalPulse();
    }
    return;
  }

  const binding = getMovementKeyBinding(event, normalizedKey);
  if (!binding) {
    return;
  }

  if (event.key.startsWith("Arrow")) {
    event.preventDefault();
  }
  activeInputMode = "keyboard";
  if (!heldMovementKeys.has(binding.token)) {
    movementOrderCounter += 1;
    heldMovementKeys.set(binding.token, {
      direction: binding.direction,
      order: movementOrderCounter
    });
  }
}

function handleKeyUp(event) {
  const normalizedKey = normalizeControlKey(event);

  if (INTERACTION_KEYS.has(normalizedKey) || PULSE_KEYS.has(normalizedKey)) {
    heldInteractionKeys.delete(normalizedKey);
    return;
  }

  heldMovementKeys.delete(`key:${normalizedKey}`);
  if (event.code) {
    heldMovementKeys.delete(`code:${event.code}`);
  }
}

function syncDpadVisualState() {
  for (const button of dpadButtons) {
    const direction = button.dataset.direction;
    button.classList.toggle("is-pressed", isTouchDirectionHeld(direction));
  }
}

function isTouchDirectionHeld(direction) {
  for (const activeDir of activeTouchPointers.values()) {
    if (activeDir === direction) {
      return true;
    }
  }
  return false;
}

function handleTouchPointerMove(event) {
  if (!activeTouchPointers.has(event.pointerId)) {
    return;
  }
  const element = document.elementFromPoint(event.clientX, event.clientY);
  const dpadBtn = element ? element.closest(".dpad-btn[data-direction]") : null;
  if (dpadBtn && dpadBtn.dataset.direction) {
    const nextDirection = dpadBtn.dataset.direction;
    if (activeTouchPointers.get(event.pointerId) !== nextDirection) {
      movementOrderCounter += 1;
      touchDirectionOrder = movementOrderCounter;
      activeTouchPointers.set(event.pointerId, nextDirection);
      syncDpadVisualState();
    }
  }
}

function handleTouchPointerEnd(event) {
  if (activeTouchPointers.delete(event.pointerId)) {
    syncDpadVisualState();
  }
  if (activeActionPointers.delete(event.pointerId) && activeActionPointers.size === 0 && touchActionButton) {
    touchActionButton.classList.remove("is-pressed");
  }
  if (activePulsePointers.delete(event.pointerId) && activePulsePointers.size === 0 && touchPulseButton) {
    touchPulseButton.classList.remove("is-pressed");
  }
}

function preventTouchScroll(event) {
  event.preventDefault();
}

function initializeTouchControls() {
  canvas.addEventListener("touchstart", preventTouchScroll, { passive: false });
  canvas.addEventListener("touchmove", preventTouchScroll, { passive: false });

  if (!touchControlsElement) {
    return;
  }

  touchControlsElement.addEventListener("touchstart", preventTouchScroll, { passive: false });
  touchControlsElement.addEventListener("touchmove", preventTouchScroll, { passive: false });
  touchControlsElement.addEventListener("contextmenu", (event) => event.preventDefault());

  for (const button of dpadButtons) {
    button.addEventListener("pointerdown", (event) => {
      if (gameState.phase !== "playing") {
        return;
      }
      event.preventDefault();
      activeInputMode = "touch";
      movementOrderCounter += 1;
      touchDirectionOrder = movementOrderCounter;
      activeTouchPointers.set(event.pointerId, button.dataset.direction);
      syncDpadVisualState();
    });
  }

  if (touchActionButton) {
    touchActionButton.addEventListener("pointerdown", (event) => {
      if (gameState.phase !== "playing") {
        return;
      }
      event.preventDefault();
      activeInputMode = "touch";
      if (!activeActionPointers.has(event.pointerId)) {
        activeActionPointers.add(event.pointerId);
        touchActionButton.classList.add("is-pressed");
        if (findNearestInteractableSolenoid()) {
          triggerSolenoidInteraction();
        } else if (gameState.solenoids.some((component) => component.engaged)) {
          triggerElectricalPulse();
        } else {
          triggerSolenoidInteraction();
        }
      }
    });
  }

  if (touchPulseButton) {
    touchPulseButton.addEventListener("pointerdown", (event) => {
      if (gameState.phase !== "playing") {
        return;
      }
      event.preventDefault();
      activeInputMode = "touch";
      if (!activePulsePointers.has(event.pointerId)) {
        activePulsePointers.add(event.pointerId);
        touchPulseButton.classList.add("is-pressed");
        triggerElectricalPulse();
      }
    });
  }

  window.addEventListener("pointermove", handleTouchPointerMove);
  window.addEventListener("pointerup", handleTouchPointerEnd);
  window.addEventListener("pointercancel", handleTouchPointerEnd);
}

function clearMovementKeys() {
  heldMovementKeys.clear();
  heldInteractionKeys.clear();
  activeTouchPointers.clear();
  activeActionPointers.clear();
  activePulsePointers.clear();
  touchDirectionOrder = 0;
  syncDpadVisualState();
  if (touchActionButton) {
    touchActionButton.classList.remove("is-pressed");
  }
  if (touchPulseButton) {
    touchPulseButton.classList.remove("is-pressed");
  }
}

function drawCurrentShiftWarningBanner(time) {
  const { phase, timeRemaining, warningActive, justShiftedTimer } = gameState.current;
  if (!warningActive && justShiftedTimer <= 0) {
    return;
  }

  const phaseInfo = CURRENT_PHASES[phase];
  let bannerText = "";
  let strokeColor = "rgba(255, 194, 108, 0.88)";
  let dotColor = "#ffd084";
  let textColor = "#fff1d6";

  if (warningActive) {
    const countdown = Math.max(0.1, timeRemaining).toFixed(1);
    bannerText = `⚠ CURRENT SHIFTING TO ${phaseInfo.nextLabel} IN ${countdown}s`;
  } else {
    const effectText = phase === "FLOOD" ? "FAST PULSE" : "SLOW PULSE";
    bannerText = `CURRENT SHIFTED · ${phaseInfo.label} (${effectText})`;
    strokeColor = phase === "FLOOD" ? "rgba(108, 248, 227, 0.88)" : "rgba(136, 204, 255, 0.88)";
    dotColor = phase === "FLOOD" ? "#6cf8e3" : "#88ccff";
    textColor = "#e8fffb";
  }

  let fontSize = Math.max(10, Math.round(viewWidth * 0.0138));
  context.save();
  context.textBaseline = "middle";
  context.font = `700 ${fontSize}px "Trebuchet MS", "Segoe UI", sans-serif`;

  const maxPillW = Math.max(130, viewWidth - 20);
  let textW = context.measureText(bannerText).width;
  const maxTextBudget = maxPillW - fontSize * 3;
  if (textW > maxTextBudget && textW > 0) {
    fontSize = Math.max(8, Math.floor(fontSize * (maxTextBudget / textW)));
    context.font = `700 ${fontSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
    textW = context.measureText(bannerText).width;
  }

  const padX = fontSize * 0.85;
  const dotR = Math.max(2.5, fontSize * 0.24);
  const gap = fontSize * 0.5;
  const pillW = Math.min(maxPillW, padX * 2 + dotR * 2 + gap + textW);
  const pillH = Math.max(20, fontSize * 1.75);
  const pillX = (viewWidth - pillW) * 0.5;
  const pillY = PLAY_BOUNDS.bottom * viewHeight - pillH - Math.max(8, viewHeight * 0.016);
  const pulse = warningActive ? 0.65 + 0.35 * Math.sin(time * 12) : Math.min(1, justShiftedTimer * 1.4);

  context.globalAlpha = Math.max(0.15, pulse);
  context.fillStyle = warningActive ? "rgba(42, 24, 10, 0.9)" : "rgba(4, 24, 38, 0.9)";
  context.strokeStyle = strokeColor;
  context.lineWidth = Math.max(1.2, viewWidth * 0.002);
  drawRoundedRectPath(pillX, pillY, pillW, pillH, pillH * 0.48);
  context.fill();
  context.stroke();

  context.fillStyle = dotColor;
  context.beginPath();
  context.arc(pillX + padX + dotR, pillY + pillH * 0.5, dotR, 0, Math.PI * 2);
  context.fill();

  context.fillStyle = textColor;
  context.textAlign = "left";
  context.fillText(bannerText, pillX + padX + dotR * 2 + gap, pillY + pillH * 0.52);

  context.restore();
}

function drawReversingTideCurrents(time) {
  const levelConfig = getCurrentLevelConfig();
  const flow = gameState.current.visualFlow;
  const dir = flow >= 0 ? 1 : -1;
  const isFlood = gameState.current.phase === "FLOOD";
  const speedScale = (0.18 + levelConfig.currentStrength * 2.2) * (Math.abs(flow) * 0.8 + 0.2);

  context.save();
  context.strokeStyle = isFlood
    ? `rgba(108, 248, 227, ${0.14 + Math.abs(flow) * 0.12})`
    : `rgba(136, 204, 255, ${0.14 + Math.abs(flow) * 0.14})`;
  context.lineWidth = Math.max(1.2, viewWidth * 0.0022);
  context.lineCap = "round";

  const playLeft = PLAY_BOUNDS.left * viewWidth;
  const playTop = PLAY_BOUNDS.top * viewHeight;
  const playWidth = (PLAY_BOUNDS.right - PLAY_BOUNDS.left) * viewWidth;
  const playHeight = (PLAY_BOUNDS.bottom - PLAY_BOUNDS.top) * viewHeight;

  context.beginPath();
  context.rect(playLeft, playTop, playWidth, playHeight);
  context.clip();

  for (let i = 0; i < 8; i += 1) {
    const laneY = viewHeight * (0.11 + i * 0.095);
    const span = viewWidth * (0.065 + (i % 3) * 0.018);
    const progress = (((time * speedScale * dir) + i * 0.17) % 1 + 1) % 1;
    const x1 = playLeft + progress * playWidth;
    const x2 = x1 + dir * span * 0.65;
    context.beginPath();
    context.moveTo(x1, laneY);
    context.lineTo(x2, laneY);
    context.stroke();

    // Subtle directional chevron tip on each current streak
    const tipSize = Math.max(3, viewWidth * 0.0045);
    context.beginPath();
    context.moveTo(x2 - dir * tipSize, laneY - tipSize * 0.65);
    context.lineTo(x2, laneY);
    context.lineTo(x2 - dir * tipSize, laneY + tipSize * 0.65);
    context.stroke();
  }

  // Pulsing edge warning chevrons indicating upcoming current reversal direction
  if (gameState.current.warningActive) {
    const nextDir = -CURRENT_PHASES[gameState.current.phase].direction;
    const warnAlpha = 0.28 + 0.35 * (0.5 + 0.5 * Math.sin(time * 12));
    const edgeX = nextDir > 0 ? playLeft + viewWidth * 0.025 : (PLAY_BOUNDS.right * viewWidth) - viewWidth * 0.025;
    const chevSize = Math.max(6, viewWidth * 0.01);
    context.strokeStyle = `rgba(255, 202, 112, ${warnAlpha})`;
    context.lineWidth = Math.max(1.8, viewWidth * 0.0028);

    for (let row = 0; row < 3; row += 1) {
      const cy = viewHeight * (0.26 + row * 0.18);
      context.beginPath();
      context.moveTo(edgeX - nextDir * chevSize, cy - chevSize);
      context.lineTo(edgeX, cy);
      context.lineTo(edgeX - nextDir * chevSize, cy + chevSize);
      context.stroke();
    }
  }

  context.restore();
}

function evaluateBarrierMotion(barrier, elapsed) {
  const progress = ((elapsed / barrier.cycleSeconds + barrier.phaseOffset) % 1 + 1) % 1;
  const dx = barrier.endX - barrier.startX;
  const dy = barrier.endY - barrier.startY;
  const len = Math.max(0.0001, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;

  if (progress < 0.24) {
    const t = 0.5 - 0.5 * Math.cos(Math.PI * (progress / 0.24));
    return { t, calcified: false, aboutToMove: false, warningProgress: 0, warningSecondsLeft: 0, dirX: ux, dirY: uy };
  }
  if (progress < 0.5) {
    const warnStart = 0.31;
    const aboutToMove = progress >= warnStart;
    const warningProgress = aboutToMove ? Math.min(1, (progress - warnStart) / (0.5 - warnStart)) : 0;
    const warningSecondsLeft = aboutToMove ? Math.max(0, (0.5 - progress) * barrier.cycleSeconds) : 0;
    return { t: 1, calcified: true, aboutToMove, warningProgress, warningSecondsLeft, dirX: -ux, dirY: -uy };
  }
  if (progress < 0.74) {
    const t = 1 - (0.5 - 0.5 * Math.cos(Math.PI * ((progress - 0.5) / 0.24)));
    return { t, calcified: false, aboutToMove: false, warningProgress: 0, warningSecondsLeft: 0, dirX: -ux, dirY: -uy };
  }
  const warnStart = 0.81;
  const aboutToMove = progress >= warnStart;
  const warningProgress = aboutToMove ? Math.min(1, (progress - warnStart) / (1 - warnStart)) : 0;
  const warningSecondsLeft = aboutToMove ? Math.max(0, (1 - progress) * barrier.cycleSeconds) : 0;
  return { t: 0, calcified: true, aboutToMove, warningProgress, warningSecondsLeft, dirX: ux, dirY: uy };
}

function updateBarriers(deltaSeconds) {
  const levelConfig = getCurrentLevelConfig();
  if (!levelConfig.hasBarriers || gameState.barriers.length === 0) {
    return;
  }

  gameState.barrierElapsed += deltaSeconds;
  gameState.barrierImpact.timer = Math.max(0, gameState.barrierImpact.timer - deltaSeconds);
  const blend = 1 - Math.exp(-10 * deltaSeconds);
  const player = gameState.player;
  const px = player.x * viewWidth;
  const py = player.y * viewHeight;
  const hitRadius = player.halfHeight * viewHeight * 0.8;
  const limits = getPlayableLimits(player);

  for (const barrier of gameState.barriers) {
    const motion = evaluateBarrierMotion(barrier, gameState.barrierElapsed);
    barrier.x = barrier.startX + (barrier.endX - barrier.startX) * motion.t;
    barrier.y = barrier.startY + (barrier.endY - barrier.startY) * motion.t;
    barrier.calcified = motion.calcified;
    barrier.aboutToMove = motion.aboutToMove;
    barrier.warningProgress = motion.warningProgress;
    barrier.warningSecondsLeft = motion.warningSecondsLeft;
    barrier.moveDirX = motion.dirX;
    barrier.moveDirY = motion.dirY;
    barrier.calcifyBlend += ((motion.calcified ? 1 : 0) - barrier.calcifyBlend) * blend;
    barrier.hitFlashTimer = Math.max(0, barrier.hitFlashTimer - deltaSeconds);

    if (gameState.phase !== "playing" || player.invulnTimer > 0) {
      continue;
    }

    const bx = barrier.x * viewWidth;
    const by = barrier.y * viewHeight;
    const bw = barrier.halfWidth * viewWidth;
    const bh = barrier.halfHeight * viewHeight;

    const closestX = Math.max(bx - bw, Math.min(px, bx + bw));
    const closestY = Math.max(by - bh, Math.min(py, by + bh));
    const dx = px - closestX;
    const dy = py - closestY;
    const dist = Math.hypot(dx, dy);

    if (dist <= hitRadius) {
      player.invulnTimer = 1.35;
      barrier.hitFlashTimer = 0.65;

      let pushX = dx;
      let pushY = dy;
      if (Math.hypot(pushX, pushY) < 0.5) {
        pushX = px - bx;
        pushY = py - by;
      }
      const pushMag = Math.max(0.001, Math.hypot(pushX, pushY));
      const nx = pushX / pushMag;
      const ny = pushY / pushMag;

      const aspect = viewWidth / Math.max(1, viewHeight);
      const overlapPx = Math.max(1, hitRadius + 1 - dist);
      player.vx = nx * 0.24;
      player.vy = ny * 0.24 * aspect;
      player.x = Math.max(limits.minX, Math.min(limits.maxX, player.x + (nx * overlapPx) / Math.max(1, viewWidth)));
      player.y = Math.max(limits.minY, Math.min(limits.maxY, player.y + (ny * overlapPx) / Math.max(1, viewHeight)));

      gameState.barrierImpact.timer = 0.95;
      gameState.barrierImpact.x = closestX / Math.max(1, viewWidth);
      gameState.barrierImpact.y = closestY / Math.max(1, viewHeight);

      spawnInteractionSparks(closestX, closestY, "hazard");
      applyLifePenalty(
        "HIT CALCIFYING BARRIER · -1 LIFE",
        "Submersible hull breached by calcifying tide barriers!"
      );
      return;
    }
  }
}

function drawBarrierDangerZone(barrier, time) {
  const x1 = barrier.startX * viewWidth;
  const y1 = barrier.startY * viewHeight;
  const x2 = barrier.endX * viewWidth;
  const y2 = barrier.endY * viewHeight;
  const bw = barrier.halfWidth * viewWidth;
  const bh = barrier.halfHeight * viewHeight;

  const zoneLeft = Math.min(x1, x2) - bw;
  const zoneTop = Math.min(y1, y2) - bh;
  const zoneW = Math.abs(x2 - x1) + bw * 2;
  const zoneH = Math.abs(y2 - y1) + bh * 2;
  const zoneRadius = Math.min(bw, bh) * 0.45;

  const playerCenter = getPlayerScreenCenter(false);
  const nearX = Math.max(zoneLeft, Math.min(playerCenter.x, zoneLeft + zoneW));
  const nearY = Math.max(zoneTop, Math.min(playerCenter.y, zoneTop + zoneH));
  const playerDist = Math.hypot(playerCenter.x - nearX, playerCenter.y - nearY);
  const proximityBoost = Math.max(0, 1 - playerDist / Math.max(30, viewWidth * 0.08));

  const isWarning = barrier.aboutToMove;
  const pulse = 0.65 + 0.35 * Math.sin(time * (isWarning ? 12 : 3.6));
  const hitBoost = barrier.hitFlashTimer > 0 ? barrier.hitFlashTimer / 0.65 : 0;

  context.save();

  // Full swept rectangular danger-zone highlight
  const fillAlpha = isWarning
    ? 0.14 + 0.09 * pulse + proximityBoost * 0.06
    : 0.075 + proximityBoost * 0.07 + hitBoost * 0.14;
  context.fillStyle = isWarning
    ? `rgba(255, 178, 86, ${fillAlpha})`
    : `rgba(255, 92, 124, ${fillAlpha})`;
  drawRoundedRectPath(zoneLeft, zoneTop, zoneW, zoneH, zoneRadius);
  context.fill();

  // Crisp dashed hazard perimeter around the swept zone
  const borderAlpha = isWarning
    ? 0.58 + 0.32 * pulse
    : 0.28 + proximityBoost * 0.34 + hitBoost * 0.4;
  context.strokeStyle = isWarning
    ? `rgba(255, 206, 114, ${borderAlpha})`
    : `rgba(255, 128, 152, ${borderAlpha})`;
  context.lineWidth = Math.max(1.2, viewWidth * (isWarning ? 0.0022 : 0.0016 + proximityBoost * 0.0008));
  context.setLineDash([Math.max(5, viewWidth * 0.008), Math.max(6, viewWidth * 0.009)]);
  drawRoundedRectPath(zoneLeft, zoneTop, zoneW, zoneH, zoneRadius);
  context.stroke();
  context.setLineDash([]);

  // Centerline sweep guide & animated warning chevrons showing upcoming direction
  context.lineCap = "round";
  context.strokeStyle = isWarning
    ? `rgba(255, 210, 126, ${0.42 + 0.28 * pulse})`
    : "rgba(255, 146, 166, 0.24)";
  context.lineWidth = Math.max(1.2, viewWidth * 0.0018);
  context.beginPath();
  context.moveTo(x1, y1);
  context.lineTo(x2, y2);
  context.stroke();

  if (isWarning) {
    const chevCount = 4;
    const chevSize = Math.max(4.5, viewWidth * 0.0068);
    const perpX = -barrier.moveDirY;
    const perpY = barrier.moveDirX;
    const sweepStartX = barrier.moveDirX * (x2 - x1) + barrier.moveDirY * (y2 - y1) >= 0 ? x1 : x2;
    const sweepStartY = barrier.moveDirX * (x2 - x1) + barrier.moveDirY * (y2 - y1) >= 0 ? y1 : y2;
    const sweepEndX = sweepStartX === x1 ? x2 : x1;
    const sweepEndY = sweepStartY === y1 ? y2 : y1;

    context.strokeStyle = `rgba(255, 224, 148, ${0.55 + 0.45 * pulse})`;
    context.lineWidth = Math.max(1.8, viewWidth * 0.0024);
    for (let c = 0; c < chevCount; c += 1) {
      const t = ((time * 1.4 + c / chevCount) % 1 + 1) % 1;
      const cx = sweepStartX + (sweepEndX - sweepStartX) * t;
      const cy = sweepStartY + (sweepEndY - sweepStartY) * t;
      context.beginPath();
      context.moveTo(cx - barrier.moveDirX * chevSize + perpX * chevSize, cy - barrier.moveDirY * chevSize + perpY * chevSize);
      context.lineTo(cx, cy);
      context.lineTo(cx - barrier.moveDirX * chevSize - perpX * chevSize, cy - barrier.moveDirY * chevSize - perpY * chevSize);
      context.stroke();
    }
  }

  context.restore();
}

function drawBarrierImpactFeedback() {
  if (gameState.barrierImpact.timer <= 0) {
    return;
  }

  const progress = 1 - gameState.barrierImpact.timer / 0.95;
  const ix = gameState.barrierImpact.x * viewWidth;
  const iy = gameState.barrierImpact.y * viewHeight;
  const alpha = Math.max(0, 1 - progress);

  context.save();

  // Expanding coral-white collision shockwave ring
  const ringR = Math.max(10, viewWidth * (0.018 + progress * 0.075));
  context.strokeStyle = `rgba(255, 168, 186, ${alpha * 0.9})`;
  context.lineWidth = Math.max(2, viewWidth * 0.004 * (1 - progress * 0.55));
  context.beginPath();
  context.arc(ix, iy, ringR, 0, Math.PI * 2);
  context.stroke();

  // Floating "-1 LIFE · BARRIER HIT!" callout clamped within canvas
  const fontSize = Math.max(10, Math.round(viewWidth * 0.0145));
  const label = "-1 LIFE · BARRIER HIT!";
  context.font = `800 ${fontSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
  context.textBaseline = "middle";
  const textW = context.measureText(label).width;
  const padX = fontSize * 0.7;
  const pillW = textW + padX * 2;
  const pillH = Math.max(20, fontSize * 1.75);
  const margin = 8;
  const pillX = Math.max(margin, Math.min(viewWidth - pillW - margin, ix - pillW * 0.5));
  const floatOffset = progress * viewHeight * 0.055;
  const pillY = Math.max(margin, Math.min(viewHeight - pillH - margin, iy - pillH - 12 - floatOffset));

  context.globalAlpha = Math.min(1, alpha * 1.35);
  context.fillStyle = "rgba(48, 12, 22, 0.92)";
  context.strokeStyle = "rgba(255, 134, 158, 0.95)";
  context.lineWidth = 1.4;
  drawRoundedRectPath(pillX, pillY, pillW, pillH, pillH * 0.45);
  context.fill();
  context.stroke();

  context.fillStyle = "#ffe6ec";
  context.textAlign = "center";
  context.fillText(label, pillX + pillW * 0.5, pillY + pillH * 0.52);

  context.restore();
}

function drawCalcifyingBarriers(time) {
  const levelConfig = getCurrentLevelConfig();
  if (!levelConfig.hasBarriers || gameState.barriers.length === 0) {
    return;
  }

  for (const barrier of gameState.barriers) {
    drawBarrierDangerZone(barrier, time);
  }

  for (const barrier of gameState.barriers) {
    const bx = barrier.x * viewWidth;
    const by = barrier.y * viewHeight;
    const bw = barrier.halfWidth * viewWidth;
    const bh = barrier.halfHeight * viewHeight;
    const calcify = barrier.calcifyBlend;
    const isWarning = barrier.aboutToMove;
    const hitFlash = barrier.hitFlashTimer > 0 ? barrier.hitFlashTimer / 0.65 : 0;
    const pulse = 0.65 + 0.35 * Math.sin(time * (isWarning ? 12 : 4.5) + barrier.phaseOffset * 10);

    context.save();

    // Danger aura around moving barrier
    const auraR = Math.max(bw, bh) * (1.55 + calcify * 0.25 + hitFlash * 0.45);
    const aura = context.createRadialGradient(bx, by, Math.min(bw, bh) * 0.3, bx, by, auraR);
    aura.addColorStop(
      0,
      isWarning
        ? `rgba(255, 186, 92, ${0.26 + 0.16 * pulse + hitFlash * 0.3})`
        : `rgba(255, 96, 132, ${0.22 + calcify * 0.16 + hitFlash * 0.35})`
    );
    aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    context.fillStyle = aura;
    context.beginPath();
    context.arc(bx, by, auraR, 0, Math.PI * 2);
    context.fill();

    // Outer hazard perimeter ring
    const pad = Math.max(4, viewWidth * 0.006);
    context.strokeStyle = isWarning
      ? `rgba(255, 212, 118, ${0.65 + 0.32 * pulse})`
      : `rgba(255, 132, 156, ${0.42 + calcify * 0.32 * pulse + hitFlash * 0.4})`;
    context.lineWidth = Math.max(1.2, viewWidth * (0.0018 + (isWarning ? 0.0012 : calcify * 0.001)));
    drawRoundedRectPath(bx - bw - pad, by - bh - pad, (bw + pad) * 2, (bh + pad) * 2, Math.min(bw, bh) * 0.45);
    context.stroke();

    // Calcified limestone & coral barrier body
    const bodyGrad = context.createLinearGradient(bx - bw, by - bh, bx + bw, by + bh);
    bodyGrad.addColorStop(0, "#3a2232");
    bodyGrad.addColorStop(0.5, isWarning ? "#9c5646" : calcify > 0.4 ? "#8d4358" : "#6a3448");
    bodyGrad.addColorStop(1, "#2a1926");
    context.fillStyle = bodyGrad;
    context.strokeStyle = hitFlash > 0 ? "#fff0f4" : isWarning ? "#ffd184" : calcify > 0.5 ? "#ff9fb2" : "#e3788f";
    context.lineWidth = Math.max(1.6, viewWidth * (hitFlash > 0 ? 0.0034 : 0.0024));
    drawRoundedRectPath(bx - bw, by - bh, bw * 2, bh * 2, Math.min(bw, bh) * 0.38);
    context.fill();
    context.stroke();

    // Calcified mineral spines along the long axis
    const isVertical = bh > bw;
    const spineCount = 4;
    const spineExtend = Math.min(bw, bh) * (0.28 + calcify * 0.25);
    context.fillStyle = isWarning ? "#ffd694" : calcify > 0.5 ? "#ffb4c4" : "#d97b91";
    for (let i = 0; i < spineCount; i += 1) {
      const ratio = (i / (spineCount - 1) - 0.5) * 1.45;
      for (const side of [-1, 1]) {
        context.beginPath();
        if (isVertical) {
          const sy = by + ratio * bh;
          const sx = bx + side * bw;
          context.moveTo(sx, sy - spineExtend * 0.55);
          context.lineTo(sx + side * spineExtend, sy);
          context.lineTo(sx, sy + spineExtend * 0.55);
        } else {
          const sx = bx + ratio * bw;
          const sy = by + side * bh;
          context.moveTo(sx - spineExtend * 0.55, sy);
          context.lineTo(sx, sy + side * spineExtend);
          context.lineTo(sx + spineExtend * 0.55, sy);
        }
        context.closePath();
        context.fill();
      }
    }

    // Glowing calcifying core vein
    context.strokeStyle = isWarning
      ? `rgba(255, 228, 162, ${0.65 + 0.35 * pulse})`
      : `rgba(255, 198, 210, ${0.5 + calcify * 0.4 * pulse})`;
    context.lineWidth = Math.max(1.5, Math.min(bw, bh) * 0.22);
    context.lineCap = "round";
    context.beginPath();
    if (isVertical) {
      context.moveTo(bx, by - bh * 0.58);
      context.lineTo(bx, by + bh * 0.58);
    } else {
      context.moveTo(bx - bw * 0.58, by);
      context.lineTo(bx + bw * 0.58, by);
    }
    context.stroke();

    // Pre-movement warning countdown badge & radial indicator on the barrier
    if (isWarning) {
      const warnText = `MOVE ${barrier.warningSecondsLeft.toFixed(1)}s`;
      const fontSize = Math.max(9, Math.round(viewWidth * 0.011));
      context.font = `800 ${fontSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
      context.textBaseline = "middle";
      const textW = context.measureText(warnText).width;
      const badgeW = textW + fontSize * 1.1;
      const badgeH = Math.max(16, fontSize * 1.55);
      const badgeX = Math.max(8, Math.min(viewWidth - badgeW - 8, bx - badgeW * 0.5));
      const badgeY = Math.max(8, by - bh - pad - badgeH - 4);

      context.fillStyle = "rgba(44, 24, 8, 0.92)";
      context.strokeStyle = `rgba(255, 212, 124, ${0.72 + 0.28 * pulse})`;
      context.lineWidth = 1.2;
      drawRoundedRectPath(badgeX, badgeY, badgeW, badgeH, badgeH * 0.45);
      context.fill();
      context.stroke();

      // Countdown progress fill bar along bottom of warning pill
      const barW = Math.max(0, (badgeW - 6) * (1 - barrier.warningProgress));
      context.fillStyle = "rgba(255, 206, 108, 0.85)";
      context.fillRect(badgeX + 3, badgeY + badgeH - 3, barW, 2);

      context.fillStyle = "#fff1d0";
      context.textAlign = "center";
      context.fillText(warnText, badgeX + badgeW * 0.5, badgeY + badgeH * 0.48);
    }

    context.restore();
  }

  drawBarrierImpactFeedback();
}

function drawAbyssalDepthOverlay(time) {
  const depthMetrics = getAbyssalDepthMetrics();
  if (!depthMetrics) {
    return;
  }

  const left = PLAY_BOUNDS.left * viewWidth;
  const right = PLAY_BOUNDS.right * viewWidth;
  const top = PLAY_BOUNDS.top * viewHeight;
  const bottom = PLAY_BOUNDS.bottom * viewHeight;
  const critY = depthMetrics.criticalThresholdY * viewHeight;
  const pulse = 0.65 + 0.35 * Math.sin(time * (depthMetrics.isCritical ? 8 : 3.2));

  context.save();

  // Soft critical-depth zone shading below the threshold line
  const abyssZone = context.createLinearGradient(0, critY, 0, bottom);
  abyssZone.addColorStop(0, `rgba(255, 102, 136, ${0.03 + depthMetrics.criticalRatio * 0.05})`);
  abyssZone.addColorStop(1, `rgba(255, 76, 118, ${0.08 + depthMetrics.criticalRatio * 0.09})`);
  context.fillStyle = abyssZone;
  context.fillRect(left, critY, right - left, bottom - critY);

  // Horizontal dashed critical depth threshold marker
  context.strokeStyle = depthMetrics.isCritical
    ? `rgba(255, 128, 152, ${0.42 + 0.25 * pulse})`
    : `rgba(255, 178, 116, ${0.26 + depthMetrics.criticalRatio * 0.22})`;
  context.lineWidth = Math.max(1, viewWidth * 0.0016);
  context.setLineDash([Math.max(6, viewWidth * 0.01), Math.max(7, viewWidth * 0.012)]);
  context.beginPath();
  context.moveTo(left, critY);
  context.lineTo(right, critY);
  context.stroke();
  context.setLineDash([]);

  // Crisp critical depth label tucked inside right boundary
  const labelSize = Math.max(9, Math.round(viewWidth * 0.0108));
  context.font = `700 ${labelSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
  context.textAlign = "right";
  context.textBaseline = "bottom";
  context.fillStyle = depthMetrics.isCritical
    ? `rgba(255, 182, 198, ${0.78 + 0.2 * pulse})`
    : "rgba(255, 208, 152, 0.68)";
  context.fillText(`CRITICAL DEPTH · ${depthMetrics.criticalDepthMeters}m`, right - Math.max(10, viewWidth * 0.015), critY - 4);

  // Vertical depth ruler on far right edge of play bounds
  const rulerX = right - Math.max(6, viewWidth * 0.007);
  context.strokeStyle = "rgba(136, 204, 255, 0.25)";
  context.lineWidth = 1;
  context.beginPath();
  context.moveTo(rulerX, top + 12);
  context.lineTo(rulerX, bottom - 12);
  context.stroke();

  const markerY = top + 12 + depthMetrics.depthRatio * (bottom - top - 24);
  context.fillStyle = depthMetrics.isCritical ? "#ff8ea6" : depthMetrics.isElevated ? "#ffd084" : "#88ccff";
  context.beginPath();
  context.arc(rulerX, markerY, Math.max(3, viewWidth * 0.0042), 0, Math.PI * 2);
  context.fill();

  context.restore();
}

function drawPressureEffectsOverlay(time) {
  const depthMetrics = getAbyssalDepthMetrics();
  if (!depthMetrics || depthMetrics.criticalRatio <= 0.02) {
    return;
  }

  const ratio = depthMetrics.criticalRatio;
  const pulse = 0.65 + 0.35 * Math.sin(time * (4 + ratio * 6));

  context.save();

  // Increasing peripheral pressure vignette as player nears critical depth
  const vignette = context.createRadialGradient(
    viewWidth * 0.5,
    viewHeight * 0.48,
    viewWidth * (0.38 - ratio * 0.14),
    viewWidth * 0.5,
    viewHeight * 0.5,
    viewWidth * 0.72
  );
  vignette.addColorStop(0, "rgba(0, 0, 0, 0)");
  vignette.addColorStop(0.65, `rgba(12, 18, 42, ${ratio * 0.22})`);
  vignette.addColorStop(
    1,
    depthMetrics.isCritical
      ? `rgba(88, 14, 34, ${0.26 + ratio * 0.24 * pulse})`
      : `rgba(6, 14, 34, ${0.22 + ratio * 0.24})`
  );
  context.fillStyle = vignette;
  context.fillRect(0, 0, viewWidth, viewHeight);

  // Subtle inward pressure ticks along left/right bounds when pressure rises
  if (ratio > 0.35) {
    const left = PLAY_BOUNDS.left * viewWidth;
    const right = PLAY_BOUNDS.right * viewWidth;
    const strength = (ratio - 0.35) / 0.65;
    const tickAlpha = strength * (0.28 + 0.28 * pulse);
    const tickLen = Math.max(6, viewWidth * (0.008 + strength * 0.008));

    context.strokeStyle = depthMetrics.isCritical
      ? `rgba(255, 118, 148, ${tickAlpha})`
      : `rgba(255, 198, 116, ${tickAlpha})`;
    context.lineWidth = Math.max(1.5, viewWidth * 0.0024);
    context.lineCap = "round";

    for (let i = 0; i < 4; i += 1) {
      const ty = viewHeight * (0.24 + i * 0.16);
      context.beginPath();
      context.moveTo(left, ty);
      context.lineTo(left + tickLen, ty);
      context.moveTo(right, ty);
      context.lineTo(right - tickLen, ty);
      context.stroke();
    }
  }

  context.restore();
}

function drawRhythmPulseRing(time) {
  const levelConfig = getCurrentLevelConfig();
  if (!levelConfig.hasRhythmSequence || gameState.phase !== "playing" || !isTargetCombinationMatched()) {
    return;
  }

  const rhythm = gameState.rhythm;
  const center = getPlayerScreenCenter(true);
  const baseR = gameState.player.halfWidth * viewWidth * 1.38;
  const shrinkR = baseR * (2.05 - rhythm.phase * 1.08);
  const inWin = rhythm.inWindow;
  const isMiss = rhythm.missFlashTimer > 0;
  const isHit = rhythm.hitFlashTimer > 0;

  context.save();

  // Target beat ring around submarine
  context.strokeStyle = isMiss
    ? "rgba(255, 118, 146, 0.9)"
    : inWin || isHit
      ? `rgba(154, 255, 228, ${0.72 + 0.28 * Math.sin(time * 16)})`
      : "rgba(116, 206, 224, 0.36)";
  context.lineWidth = Math.max(1.8, viewWidth * (inWin ? 0.0032 : 0.0018));
  context.beginPath();
  context.arc(center.x, center.y, baseR, 0, Math.PI * 2);
  context.stroke();

  // Converging timing ring shrinking toward the target ring
  context.strokeStyle = inWin
    ? "rgba(222, 255, 246, 0.95)"
    : "rgba(136, 204, 255, 0.65)";
  context.lineWidth = Math.max(1.4, viewWidth * 0.0022);
  context.setLineDash([Math.max(4, viewWidth * 0.006), Math.max(4, viewWidth * 0.006)]);
  context.beginPath();
  context.arc(center.x, center.y, Math.max(baseR * 0.85, shrinkR), 0, Math.PI * 2);
  context.stroke();
  context.setLineDash([]);

  // Clear "PULSE!" callout when in sync window (clamped inside canvas top)
  if (inWin && !rhythm.windowConsumed) {
    const label = activeInputMode === "touch" ? "TAP PULSE!" : "PRESS P!";
    const fontSize = Math.max(10, Math.round(viewWidth * 0.013));
    context.font = `800 ${fontSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
    context.textAlign = "center";
    context.fillStyle = "#e8fffb";
    const aboveY = center.y - baseR - 6;
    if (aboveY - fontSize < PLAY_BOUNDS.top * viewHeight + 22) {
      context.textBaseline = "top";
      context.fillText(label, center.x, center.y + baseR + 6);
    } else {
      context.textBaseline = "bottom";
      context.fillText(label, center.x, aboveY);
    }
  }

  context.restore();
}

function drawFinalUnlockAnimation(time) {
  const levelConfig = getCurrentLevelConfig();
  if (gameState.phase !== "transition_success" || !levelConfig.hasRhythmSequence) {
    return;
  }

  const total = Math.max(0.5, gameState.successTransitionDuration || 1.35);
  const progress = Math.max(0, Math.min(1, 1 - gameState.successTransitionTimer / total));
  const cx = viewWidth * 0.5;
  const cy = viewHeight * 0.45;
  const maxR = viewWidth * 0.48;

  context.save();
  context.globalCompositeOperation = "screen";

  // Converging harmonic energy beams from locked coils to array core
  const requiredCoils = gameState.solenoids.filter((coil) => levelConfig.requiredCoilIds.includes(coil.id));
  for (const coil of requiredCoils) {
    const m = getSolenoidScreenMetrics(coil);
    const beamAlpha = Math.sin(progress * Math.PI) * 0.92;
    context.strokeStyle = `rgba(162, 255, 232, ${beamAlpha * 0.55})`;
    context.lineWidth = Math.max(5, viewWidth * 0.011);
    context.beginPath();
    context.moveTo(m.x, m.y);
    context.lineTo(cx, cy);
    context.stroke();

    context.strokeStyle = `rgba(242, 255, 252, ${beamAlpha})`;
    context.lineWidth = Math.max(1.8, viewWidth * 0.003);
    context.beginPath();
    context.moveTo(m.x, m.y);
    context.lineTo(cx, cy);
    context.stroke();
  }

  // Central bloom & dual expanding pin-lock unlock shockwaves
  const bloomR = maxR * (0.2 + progress * 0.8);
  const bloom = context.createRadialGradient(cx, cy, 2, cx, cy, bloomR);
  bloom.addColorStop(0, `rgba(232, 255, 250, ${(1 - progress) * 0.85})`);
  bloom.addColorStop(0.4, `rgba(108, 248, 227, ${(1 - progress) * 0.45})`);
  bloom.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = bloom;
  context.beginPath();
  context.arc(cx, cy, bloomR, 0, Math.PI * 2);
  context.fill();

  for (let w = 0; w < 2; w += 1) {
    const waveP = Math.max(0, Math.min(1, progress * 1.25 - w * 0.2));
    const waveR = viewWidth * (0.04 + waveP * 0.52);
    const waveAlpha = (1 - waveP) * 0.95;
    context.strokeStyle = w === 0 ? `rgba(238, 255, 252, ${waveAlpha})` : `rgba(116, 248, 227, ${waveAlpha * 0.75})`;
    context.lineWidth = Math.max(2, viewWidth * 0.0045 * (1 - waveP * 0.5));
    context.beginPath();
    context.arc(cx, cy, waveR, 0, Math.PI * 2);
    context.stroke();
  }

  // Floating "PIN-LOCK UNLOCKED!" celebration text
  if (progress > 0.15) {
    const textAlpha = Math.min(1, (progress - 0.15) * 3) * Math.min(1, (1 - progress) * 3 + 0.35);
    const fontSize = Math.max(16, Math.round(viewWidth * 0.028));
    context.globalAlpha = textAlpha;
    context.font = `800 ${fontSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#e8fffb";
    context.fillText("PIN-LOCK UNLOCKED!", cx, cy - Math.sin(time * 4) * 2);
  }

  context.restore();
}

const MAX_PHYSICS_STEP = 1 / 120;

function stepGameplaySimulation(deltaSeconds) {
  let remaining = deltaSeconds;
  while (remaining > 0.00001) {
    const step = Math.min(MAX_PHYSICS_STEP, remaining);
    remaining -= step;
    updateCurrentCycle(step);
    updateRhythmSequence(step);
    updatePlayer(step);
    updateBarriers(step);
    updateSolenoids(step);
    if (gameState.phase !== "playing") {
      break;
    }
  }
}

function drawLevelTransitionOverlay() {
  if (gameState.phase !== "playing" || gameState.levelIntroTimer <= 0) {
    return;
  }

  const duration = gameState.levelIntroDuration || 2.1;
  const elapsed = duration - gameState.levelIntroTimer;
  const isAbyssal = getCurrentLevelConfig().isAbyssal;

  context.save();

  // Brief non-blocking ocean depth curtain fade-in
  if (elapsed < 0.52) {
    const curtainAlpha = (1 - elapsed / 0.52) * 0.62;
    context.fillStyle = isAbyssal
      ? `rgba(2, 10, 24, ${curtainAlpha})`
      : `rgba(3, 20, 32, ${curtainAlpha})`;
    context.fillRect(0, 0, viewWidth, viewHeight);
  }

  // Smooth fade-in and fade-out for level nameplate
  let cardAlpha = 1;
  if (elapsed < 0.25) {
    cardAlpha = elapsed / 0.25;
  } else if (gameState.levelIntroTimer < 0.65) {
    cardAlpha = Math.max(0, gameState.levelIntroTimer / 0.65);
  }

  const title = isAbyssal ? "LEVEL 2 · ABYSSAL TRENCH" : "LEVEL 1 · BIOLUMINESCENT REEF";
  const subtitle = isAbyssal
    ? "2600m Depth · Reversing Tides & Rhythmic Pin-Lock"
    : "Lock Coils A–D & Trigger Pulse (P)";

  const boxW = Math.min(viewWidth * 0.72, 420);
  const boxH = Math.max(54, viewHeight * 0.11);
  const slideOffset = (1 - Math.min(1, elapsed / 0.3)) * 12;
  const bx = (viewWidth - boxW) * 0.5;
  const by = viewHeight * 0.13 + slideOffset;

  context.globalAlpha = Math.max(0, Math.min(1, cardAlpha));
  context.fillStyle = isAbyssal ? "rgba(4, 18, 38, 0.88)" : "rgba(4, 28, 42, 0.86)";
  context.strokeStyle = isAbyssal ? "rgba(126, 204, 255, 0.72)" : "rgba(114, 248, 228, 0.72)";
  context.lineWidth = 1.5;
  drawRoundedRectPath(bx, by, boxW, boxH, 12);
  context.fill();
  context.stroke();

  context.textAlign = "center";
  context.textBaseline = "middle";
  const titleSize = Math.max(13, Math.round(viewWidth * 0.02));
  context.font = `800 ${titleSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
  context.fillStyle = isAbyssal ? "#dff4ff" : "#e8fffb";
  context.fillText(title, viewWidth * 0.5, by + boxH * 0.38);

  const subSize = Math.max(10, Math.round(viewWidth * 0.0135));
  context.font = `600 ${subSize}px "Trebuchet MS", "Segoe UI", sans-serif`;
  context.fillStyle = isAbyssal ? "#9bd2ff" : "#96f2e2";
  context.fillText(subtitle, viewWidth * 0.5, by + boxH * 0.7);

  context.restore();
}

function animate(timestamp) {
  const deltaSeconds = gameState.lastFrameTime
    ? Math.min(0.05, Math.max(0, (timestamp - gameState.lastFrameTime) / 1000))
    : 0;
  gameState.lastFrameTime = timestamp;
  gameState.elapsedSeconds += deltaSeconds;

  if (gameState.phase === "playing") {
    gameState.levelIntroTimer = Math.max(0, gameState.levelIntroTimer - deltaSeconds);
    gameState.timeRemaining = Math.max(0, gameState.timeRemaining - deltaSeconds);
    if (gameState.timeRemaining <= 0) {
      updateCurrentCycle(deltaSeconds);
      syncHud();
      showResultScreen("failed", "Countdown expired! Reversing tides overwhelmed the solenoid array.");
    } else {
      stepGameplaySimulation(deltaSeconds);
      syncHud();
    }
  } else if (gameState.phase === "transition_success") {
    updateCurrentCycle(deltaSeconds);
    updateRhythmSequence(deltaSeconds);
    updateBarriers(deltaSeconds);
    updateSolenoids(deltaSeconds);
    gameState.successTransitionTimer = Math.max(0, gameState.successTransitionTimer - deltaSeconds);
    if (gameState.successTransitionTimer <= 0) {
      const msg = gameState.currentLevel === 1
        ? "Level 1 pin-lock unlocked! All 4 coils stabilized before the tides turned."
        : "You mastered the rhythmic pin-lock sequence, tamed EBB/FLOOD currents, and stabilized the Coral Solenoid!";
      showResultScreen("success", msg);
    }
  }

  drawBackground(gameState.elapsedSeconds);
  drawReversingTideCurrents(gameState.elapsedSeconds);
  drawPlayBounds();
  drawAbyssalDepthOverlay(gameState.elapsedSeconds);
  drawCalcifyingBarriers(gameState.elapsedSeconds);
  drawSolenoids(gameState.elapsedSeconds);
  drawPlayer(gameState.elapsedSeconds);
  drawRhythmPulseRing(gameState.elapsedSeconds);
  drawPressureEffectsOverlay(gameState.elapsedSeconds);
  drawFinalUnlockAnimation(gameState.elapsedSeconds);
  drawLevelTransitionOverlay();
  if (gameState.phase === "playing" || gameState.phase === "transition_success") {
    drawInteractionPrompt(gameState.elapsedSeconds);
    drawCurrentShiftWarningBanner(gameState.elapsedSeconds);
  }
  window.requestAnimationFrame(animate);
}

if (startGameButton) {
  startGameButton.addEventListener("click", startGame);
}
if (retryButton) {
  retryButton.addEventListener("click", () => {
    loadLevel(gameState.currentLevel, { resetScoreToLevelStart: true });
    gameState.phase = "playing";
  });
}
if (nextLevelButton) {
  nextLevelButton.addEventListener("click", () => {
    if (gameState.currentLevel === 1) {
      loadLevel(2);
    } else {
      loadLevel(1, { resetAllScore: true });
    }
    gameState.phase = "playing";
  });
}
syncHud();
updateTutorialState();
window.addEventListener("keydown", handleKeyDown);
window.addEventListener("keyup", handleKeyUp);
window.addEventListener("blur", () => {
  gameState.lastFrameTime = 0;
  clearMovementKeys();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden) {
    gameState.lastFrameTime = 0;
    clearMovementKeys();
  } else {
    gameState.lastFrameTime = 0;
  }
});
initializeTouchControls();
window.addEventListener("resize", resizeCanvas);
window.addEventListener("orientationchange", resizeCanvas);
resizeCanvas();
window.requestAnimationFrame(animate);
