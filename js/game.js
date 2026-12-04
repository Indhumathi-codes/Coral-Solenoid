const canvas = document.getElementById("game-canvas");

if (!(canvas instanceof HTMLCanvasElement)) {
  throw new Error('Canvas element "#game-canvas" was not found.');
}

const context = canvas.getContext("2d");

if (!context) {
  throw new Error("Unable to initialize the 2D canvas context.");
}

const gameState = {
  score: 0,
  lives: 3,
  elapsedSeconds: 0,
  lastFrameTime: 0
};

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
  { r: 255, g: 132, b: 184 }
];

const PLANKTON_PARTICLES = Array.from({ length: 58 }, (_, index) => {
  const depth = 0.25 + random() * 0.75;
  const colorIndex = index % 11 === 0 ? 4 : Math.floor(random() * 4);
  return {
    x: random(),
    y: 0.06 + random() * 0.86,
    radius: 0.8 + depth * 1.9,
    depth,
    driftX: (random() - 0.5) * 0.012,
    driftY: -0.004 - random() * 0.01,
    swayAmp: 0.004 + random() * 0.012,
    swayFreq: 0.35 + random() * 0.75,
    pulseFreq: 0.8 + random() * 1.6,
    phase: random() * Math.PI * 2,
    color: PLANKTON_COLORS[colorIndex]
  };
});

const RISING_BUBBLES = Array.from({ length: 14 }, () => ({
  x: 0.06 + random() * 0.88,
  yOffset: random(),
  speed: 0.025 + random() * 0.032,
  radius: 1.6 + random() * 3.2,
  wobbleAmp: 0.004 + random() * 0.008,
  wobbleFreq: 1.1 + random() * 1.4,
  phase: random() * Math.PI * 2,
  alpha: 0.16 + random() * 0.22
}));

const KELP_CLUSTERS = [
  { x: 0.045, y: 0.91, height: 0.22, blades: 3, hue: "#1bb8a6", glow: "#6cf8e3", layer: "mid" },
  { x: 0.21, y: 0.92, height: 0.16, blades: 2, hue: "#189e95", glow: "#52e8ce", layer: "mid" },
  { x: 0.72, y: 0.91, height: 0.17, blades: 2, hue: "#19a79b", glow: "#58efd3", layer: "mid" },
  { x: 0.955, y: 0.89, height: 0.24, blades: 3, hue: "#1bb8a6", glow: "#6cf8e3", layer: "mid" }
];

const TUBE_SPONGES = [
  { x: 0.28, y: 0.945, scale: 0.085, tubes: 4, body: "#146e78", rim: "#5effdc" },
  { x: 0.68, y: 0.94, scale: 0.075, tubes: 3, body: "#126373", rim: "#4ee3ff" },
  { x: 0.91, y: 0.945, scale: 0.105, tubes: 5, body: "#157a7e", rim: "#6cf8e3" }
];

const SEABED_POLYPS = [
  { x: 0.07, y: 0.945, count: 5, size: 0.015, color: "#6cf8e3", phase: 0.4 },
  { x: 0.19, y: 0.955, count: 4, size: 0.013, color: "#ff78ad", phase: 1.5 },
  { x: 0.37, y: 0.96, count: 4, size: 0.011, color: "#5ef7c2", phase: 2.3 },
  { x: 0.52, y: 0.962, count: 5, size: 0.01, color: "#5ce2ff", phase: 3.1 },
  { x: 0.63, y: 0.955, count: 4, size: 0.012, color: "#6cf8e3", phase: 4.0 },
  { x: 0.79, y: 0.95, count: 5, size: 0.014, color: "#ff7db0", phase: 5.2 }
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

  // Pelagic downwelling blue-green aura
  const surfaceGlow = context.createRadialGradient(
    viewWidth * 0.48,
    viewHeight * -0.05,
    viewWidth * 0.05,
    viewWidth * 0.48,
    viewHeight * 0.18,
    viewWidth * 0.7
  );
  surfaceGlow.addColorStop(0, "rgba(104, 250, 226, 0.2)");
  surfaceGlow.addColorStop(0.45, "rgba(38, 178, 178, 0.09)");
  surfaceGlow.addColorStop(1, "rgba(3, 27, 39, 0)");
  context.fillStyle = surfaceGlow;
  context.fillRect(0, 0, viewWidth, viewHeight);

  // Subtle bioluminescent reef bounce light near the lower depth
  const reefGlow = context.createRadialGradient(
    viewWidth * 0.5,
    viewHeight * 0.94,
    viewWidth * 0.04,
    viewWidth * 0.5,
    viewHeight * 0.88,
    viewWidth * 0.62
  );
  const pulse = 0.14 + Math.sin(time * 0.7) * 0.025;
  reefGlow.addColorStop(0, `rgba(64, 240, 214, ${pulse})`);
  reefGlow.addColorStop(0.55, "rgba(22, 134, 140, 0.07)");
  reefGlow.addColorStop(1, "rgba(3, 27, 39, 0)");
  context.fillStyle = reefGlow;
  context.fillRect(0, viewHeight * 0.35, viewWidth, viewHeight * 0.65);
}

function drawSurfaceCaustics(time) {
  context.save();
  for (let band = 0; band < 3; band += 1) {
    const yBase = viewHeight * (0.025 + band * 0.032);
    const alpha = 0.055 - band * 0.014;
    context.strokeStyle = `rgba(148, 255, 236, ${alpha})`;
    context.lineWidth = Math.max(1.5, viewHeight * (0.012 - band * 0.0025));
    context.beginPath();

    const segments = 18;
    for (let i = 0; i <= segments; i += 1) {
      const t = i / segments;
      const x = t * viewWidth;
      const wave =
        Math.sin(t * 7 + time * (0.65 + band * 0.18) + band * 1.4) * viewHeight * 0.009 +
        Math.cos(t * 13 - time * 0.45) * viewHeight * 0.004;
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
    const sway = Math.sin(time * shaft.speed + shaft.phase) * viewWidth * 0.028;
    const topCenter = viewWidth * shaft.x + sway;
    const topHalfWidth = viewWidth * shaft.width * 0.28;
    const bottomCenter = topCenter + viewWidth * shaft.tilt + sway * 0.4;
    const bottomHalfWidth = viewWidth * shaft.width * 1.12;
    const shaftBottom = viewHeight * 0.8;

    const shimmer = 0.84 + 0.16 * Math.sin(time * (shaft.speed * 2.1) + shaft.phase);
    const rayGradient = context.createLinearGradient(topCenter, 0, bottomCenter, shaftBottom);
    rayGradient.addColorStop(0, `rgba(144, 255, 236, ${shaft.alpha * shimmer})`);
    rayGradient.addColorStop(0.42, `rgba(74, 224, 210, ${shaft.alpha * 0.48 * shimmer})`);
    rayGradient.addColorStop(1, "rgba(20, 110, 128, 0)");

    context.fillStyle = rayGradient;
    context.beginPath();
    context.moveTo(topCenter - topHalfWidth, 0);
    context.lineTo(topCenter + topHalfWidth, 0);
    context.lineTo(bottomCenter + bottomHalfWidth, shaftBottom);
    context.lineTo(bottomCenter - bottomHalfWidth, shaftBottom);
    context.closePath();
    context.fill();
  }

  context.restore();
}

function drawDistantReefLayer(time) {
  context.save();

  // Far misty abyssal reef ridge
  const ridgeGrad = context.createLinearGradient(0, viewHeight * 0.64, 0, viewHeight);
  ridgeGrad.addColorStop(0, "#073547");
  ridgeGrad.addColorStop(0.55, "#052736");
  ridgeGrad.addColorStop(1, "#031824");
  context.fillStyle = ridgeGrad;

  context.beginPath();
  context.moveTo(0, viewHeight * 0.78);
  context.bezierCurveTo(
    viewWidth * 0.1, viewHeight * 0.66,
    viewWidth * 0.2, viewHeight * 0.74,
    viewWidth * 0.31, viewHeight * 0.81
  );
  context.bezierCurveTo(
    viewWidth * 0.42, viewHeight * 0.86,
    viewWidth * 0.56, viewHeight * 0.84,
    viewWidth * 0.68, viewHeight * 0.79
  );
  context.bezierCurveTo(
    viewWidth * 0.8, viewHeight * 0.74,
    viewWidth * 0.9, viewHeight * 0.65,
    viewWidth, viewHeight * 0.75
  );
  context.lineTo(viewWidth, viewHeight);
  context.lineTo(0, viewHeight);
  context.closePath();
  context.fill();

  // Distant silhouette coral spires veiled in blue-green depth haze
  const distantSpires = [
    { x: 0.08, y: 0.73, h: 0.09, branches: 3 },
    { x: 0.18, y: 0.735, h: 0.075, branches: 2 },
    { x: 0.76, y: 0.76, h: 0.08, branches: 3 },
    { x: 0.89, y: 0.7, h: 0.105, branches: 4 }
  ];

  context.strokeStyle = "rgba(38, 148, 152, 0.28)";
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

  // Atmospheric water haze separating far and mid planes
  const depthHaze = context.createLinearGradient(0, viewHeight * 0.62, 0, viewHeight * 0.92);
  depthHaze.addColorStop(0, "rgba(6, 58, 74, 0)");
  depthHaze.addColorStop(0.55, "rgba(7, 68, 82, 0.26)");
  depthHaze.addColorStop(1, "rgba(4, 34, 48, 0.12)");
  context.fillStyle = depthHaze;
  context.fillRect(0, viewHeight * 0.62, viewWidth, viewHeight * 0.3);

  context.restore();
}

function drawSeaFan(x, baseline, height, primaryColor, glowColor, time, phase) {
  context.save();
  const sway = Math.sin(time * 0.85 + phase) * height * 0.06;

  // Soft bioluminescent aura behind fan
  const aura = context.createRadialGradient(
    x + sway * 0.5,
    baseline - height * 0.55,
    height * 0.05,
    x + sway * 0.5,
    baseline - height * 0.55,
    height * 0.85
  );
  aura.addColorStop(0, glowColor);
  aura.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.globalAlpha = 0.18;
  context.fillStyle = aura;
  context.beginPath();
  context.arc(x + sway * 0.5, baseline - height * 0.55, height * 0.85, 0, Math.PI * 2);
  context.fill();

  context.globalAlpha = 0.85;
  context.strokeStyle = primaryColor;
  context.lineCap = "round";

  const ribs = 7;
  for (let i = 0; i < ribs; i += 1) {
    const ratio = (i / (ribs - 1)) * 2 - 1;
    const ribHeight = height * (1 - Math.abs(ratio) * 0.28);
    const midX = x + ratio * height * 0.26 + sway * 0.45;
    const midY = baseline - ribHeight * 0.55;
    const tipX = x + ratio * height * 0.48 + sway;
    const tipY = baseline - ribHeight;

    context.lineWidth = Math.max(1.5, viewWidth * 0.0032);
    context.beginPath();
    context.moveTo(x, baseline);
    context.quadraticCurveTo(midX, midY, tipX, tipY);
    context.stroke();

    // Fine cross-veins for organic lacy sea-fan silhouette
    context.lineWidth = Math.max(1, viewWidth * 0.0018);
    const subTipX = tipX + (ratio >= 0 ? 1 : -1) * height * 0.11;
    const subTipY = tipY + height * 0.14;
    context.beginPath();
    context.moveTo(midX, midY);
    context.quadraticCurveTo(midX + ratio * height * 0.1, midY - height * 0.14, subTipX, subTipY);
    context.stroke();

    // Glowing bioluminescent tips
    context.fillStyle = glowColor;
    context.beginPath();
    context.arc(tipX, tipY, Math.max(1.5, viewWidth * 0.0028), 0, Math.PI * 2);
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
    const offset = (b - (cluster.blades - 1) / 2) * viewWidth * 0.015;
    const bladeH = maxH * (1 - Math.abs(b - (cluster.blades - 1) / 2) * 0.16);
    const sway1 = Math.sin(time * 1.1 + cluster.x * 12 + b * 1.3) * viewWidth * 0.018;
    const sway2 = Math.cos(time * 0.85 + cluster.x * 8 + b) * viewWidth * 0.024;

    const grad = context.createLinearGradient(baseX + offset, baseY, baseX + offset + sway2, baseY - bladeH);
    grad.addColorStop(0, "#083e49");
    grad.addColorStop(0.6, cluster.hue);
    grad.addColorStop(1, cluster.glow);

    context.strokeStyle = grad;
    context.lineWidth = Math.max(2.2, viewWidth * 0.0065);
    context.beginPath();
    context.moveTo(baseX + offset, baseY);
    context.bezierCurveTo(
      baseX + offset + sway1,
      baseY - bladeH * 0.35,
      baseX + offset - sway1 * 0.6,
      baseY - bladeH * 0.72,
      baseX + offset + sway2,
      baseY - bladeH
    );
    context.stroke();
  }

  context.restore();
}

function drawMidgroundReef(time) {
  context.save();

  // Midground sculpted reef terrace
  const midGrad = context.createLinearGradient(0, viewHeight * 0.76, 0, viewHeight);
  midGrad.addColorStop(0, "#052f3f");
  midGrad.addColorStop(0.5, "#042230");
  midGrad.addColorStop(1, "#02131d");
  context.fillStyle = midGrad;

  context.beginPath();
  context.moveTo(0, viewHeight * 0.84);
  context.bezierCurveTo(
    viewWidth * 0.14, viewHeight * 0.77,
    viewWidth * 0.25, viewHeight * 0.88,
    viewWidth * 0.4, viewHeight * 0.87
  );
  context.bezierCurveTo(
    viewWidth * 0.54, viewHeight * 0.86,
    viewWidth * 0.67, viewHeight * 0.9,
    viewWidth * 0.78, viewHeight * 0.84
  );
  context.bezierCurveTo(
    viewWidth * 0.88, viewHeight * 0.79,
    viewWidth * 0.94, viewHeight * 0.83,
    viewWidth, viewHeight * 0.8
  );
  context.lineTo(viewWidth, viewHeight);
  context.lineTo(0, viewHeight);
  context.closePath();
  context.fill();

  // Midground swaying kelp & bioluminescent sea fans
  for (const cluster of KELP_CLUSTERS) {
    drawKelpCluster(cluster, time);
  }

  drawSeaFan(viewWidth * 0.2, viewHeight * 0.88, viewHeight * 0.14, "#24a89e", "#6cf8e3", time, 0.8);
  drawSeaFan(viewWidth * 0.77, viewHeight * 0.88, viewHeight * 0.15, "#1f9eb5", "#5ef0ff", time, 2.6);

  context.restore();
}

function drawTubeSponges(sponge, time) {
  const baseX = sponge.x * viewWidth;
  const baseY = sponge.y * viewHeight;
  const maxHeight = sponge.scale * viewHeight;
  const pulse = 0.78 + 0.22 * Math.sin(time * 1.4 + sponge.x * 15);

  context.save();

  // Soft floor glow around sponge cluster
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

    // Luminous rim opening
    context.globalAlpha = pulse;
    context.fillStyle = sponge.rim;
    context.beginPath();
    context.ellipse(tx + tilt, baseY - tubeH, tubeW * 0.45, tubeW * 0.22, 0, 0, Math.PI * 2);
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
  const haloColor = isWarmCoral ? "rgba(255, 110, 168, 0.2)" : "rgba(86, 255, 226, 0.22)";

  // Soft radial bioluminescent halo behind the coral
  const halo = context.createRadialGradient(
    x,
    baseline - height * 0.55,
    height * 0.06,
    x,
    baseline - height * 0.55,
    height * 0.95
  );
  halo.addColorStop(0, haloColor);
  halo.addColorStop(1, "rgba(0, 0, 0, 0)");
  context.fillStyle = halo;
  context.beginPath();
  context.arc(x, baseline - height * 0.55, height * 0.95, 0, Math.PI * 2);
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

    // Secondary organic fork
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

    // Reset main branch stroke width for next primary branch
    context.lineWidth = Math.max(3, viewWidth * 0.0085);

    // Glowing polyp tips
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

    context.globalAlpha = pulse * 0.3;
    context.fillStyle = polypCluster.color;
    context.beginPath();
    context.arc(px + sway, py, stemH * 0.45, 0, Math.PI * 2);
    context.fill();

    context.globalAlpha = pulse;
    context.beginPath();
    context.arc(px + sway, py, Math.max(1.5, stemH * 0.18), 0, Math.PI * 2);
    context.fill();
    context.globalAlpha = 1;
  }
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

  // Subtle glowing blue-green caustic rim along the seabed contour
  const rimGrad = context.createLinearGradient(0, 0, viewWidth, 0);
  rimGrad.addColorStop(0, "rgba(108, 248, 227, 0.25)");
  rimGrad.addColorStop(0.5, "rgba(92, 232, 212, 0.14)");
  rimGrad.addColorStop(1, "rgba(108, 248, 227, 0.28)");
  context.strokeStyle = rimGrad;
  context.lineWidth = Math.max(1.5, viewHeight * 0.003);
  traceSeabedRidge(seabedTop);
  context.stroke();
  context.restore();

  for (const sponge of TUBE_SPONGES) {
    drawTubeSponges(sponge, time);
  }

  for (const polypCluster of SEABED_POLYPS) {
    drawSeabedPolyps(polypCluster, time);
  }

  drawCoral(viewWidth * 0.12, viewHeight, viewHeight * 0.2, "#e65e91", time);
  drawCoral(viewWidth * 0.84, viewHeight, viewHeight * 0.24, "#38c9b9", time);
}

function drawBioluminescentParticles(time) {
  context.save();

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

    // Soft outer halo
    context.fillStyle = `rgba(${r}, ${g}, ${b}, ${baseAlpha * 0.24})`;
    context.beginPath();
    context.arc(x, y, particle.radius * 3.1, 0, Math.PI * 2);
    context.fill();

    // Bright bioluminescent core
    context.fillStyle = `rgba(${r}, ${g}, ${b}, ${baseAlpha})`;
    context.beginPath();
    context.arc(x, y, particle.radius, 0, Math.PI * 2);
    context.fill();
  }

  context.restore();
}

function drawRisingBubbles(time) {
  context.save();

  for (const bubble of RISING_BUBBLES) {
    const progress = (bubble.yOffset + time * bubble.speed) % 1;
    const y = (1 - progress) * viewHeight * 0.92;
    const x =
      bubble.x * viewWidth +
      Math.sin(time * bubble.wobbleFreq + bubble.phase) * bubble.wobbleAmp * viewWidth;
    const radius = bubble.radius * Math.min(1.25, Math.max(0.75, viewWidth / 760));
    const fade = Math.min(1, progress * 5) * Math.min(1, (1 - progress) * 4);
    const alpha = bubble.alpha * fade;

    if (alpha <= 0.01) {
      continue;
    }

    context.strokeStyle = `rgba(176, 255, 245, ${alpha})`;
    context.lineWidth = 1;
    context.beginPath();
    context.arc(x, y, radius, 0, Math.PI * 2);
    context.stroke();

    context.fillStyle = `rgba(225, 255, 252, ${alpha * 1.15})`;
    context.beginPath();
    context.arc(x - radius * 0.32, y - radius * 0.32, Math.max(0.7, radius * 0.24), 0, Math.PI * 2);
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

function drawBackground(time) {
  drawWaterColumn(time);
  drawSurfaceCaustics(time);
  drawLightShafts(time);
  drawDistantReefLayer(time);
  drawMidgroundReef(time);
  drawForegroundSeabed(time);
  drawBioluminescentParticles(time);
  drawRisingBubbles(time);
  drawAtmosphericVignette();
}

function animate(timestamp) {
  const deltaSeconds = gameState.lastFrameTime
    ? Math.min(0.1, Math.max(0, (timestamp - gameState.lastFrameTime) / 1000))
    : 0;
  gameState.lastFrameTime = timestamp;
  gameState.elapsedSeconds += deltaSeconds;

  drawBackground(gameState.elapsedSeconds);
  window.requestAnimationFrame(animate);
}

window.addEventListener("resize", resizeCanvas);
resizeCanvas();
window.requestAnimationFrame(animate);
