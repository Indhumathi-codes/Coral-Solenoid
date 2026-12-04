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

function resizeCanvas() {
  const bounds = canvas.getBoundingClientRect();
  const pixelRatio = window.devicePixelRatio || 1;

  viewWidth = Math.max(1, bounds.width);
  viewHeight = Math.max(1, bounds.height);
  canvas.width = Math.round(viewWidth * pixelRatio);
  canvas.height = Math.round(viewHeight * pixelRatio);
  context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
}

function drawBackground(time) {
  const water = context.createLinearGradient(0, 0, 0, viewHeight);
  water.addColorStop(0, "#08283b");
  water.addColorStop(0.58, "#075064");
  water.addColorStop(1, "#073447");
  context.fillStyle = water;
  context.fillRect(0, 0, viewWidth, viewHeight);

  const rayOffset = Math.sin(time * 0.18) * viewWidth * 0.025;
  context.save();
  context.globalAlpha = 0.12;
  context.fillStyle = "#8cffe8";

  for (let index = 0; index < 4; index += 1) {
    const center = viewWidth * (0.18 + index * 0.23) + rayOffset;
    const rayWidth = viewWidth * 0.08;
    context.beginPath();
    context.moveTo(center - rayWidth * 0.2, 0);
    context.lineTo(center + rayWidth * 0.2, 0);
    context.lineTo(center + rayWidth, viewHeight * 0.72);
    context.lineTo(center - rayWidth, viewHeight * 0.72);
    context.closePath();
    context.fill();
  }
  context.restore();

  const seabedTop = viewHeight * 0.88;
  context.fillStyle = "#062b38";
  context.beginPath();
  context.moveTo(0, seabedTop);
  context.bezierCurveTo(
    viewWidth * 0.22, viewHeight * 0.82,
    viewWidth * 0.34, viewHeight * 0.94,
    viewWidth * 0.56, seabedTop
  );
  context.bezierCurveTo(
    viewWidth * 0.76, viewHeight * 0.82,
    viewWidth * 0.85, viewHeight * 0.92,
    viewWidth, viewHeight * 0.85
  );
  context.lineTo(viewWidth, viewHeight);
  context.lineTo(0, viewHeight);
  context.closePath();
  context.fill();

  drawCoral(viewWidth * 0.12, viewHeight, viewHeight * 0.2, "#e65e91");
  drawCoral(viewWidth * 0.84, viewHeight, viewHeight * 0.25, "#38c9b9");
}

function drawCoral(x, baseline, height, color) {
  context.save();
  context.strokeStyle = color;
  context.lineWidth = Math.max(3, viewWidth * 0.009);
  context.lineCap = "round";
  context.shadowColor = color;
  context.shadowBlur = 14;

  for (let branch = -1; branch <= 1; branch += 1) {
    const startX = x + branch * height * 0.16;
    const branchHeight = height * (branch === 0 ? 1 : 0.72);
    context.beginPath();
    context.moveTo(startX, baseline);
    context.quadraticCurveTo(
      startX + branch * height * 0.08,
      baseline - branchHeight * 0.58,
      startX + branch * height * 0.13,
      baseline - branchHeight
    );
    context.stroke();
  }

  context.restore();
}

function animate(timestamp) {
  const deltaSeconds = gameState.lastFrameTime
    ? (timestamp - gameState.lastFrameTime) / 1000
    : 0;
  gameState.lastFrameTime = timestamp;
  gameState.elapsedSeconds += deltaSeconds;

  drawBackground(gameState.elapsedSeconds);
  window.requestAnimationFrame(animate);
}

window.addEventListener("resize", resizeCanvas);
resizeCanvas();
window.requestAnimationFrame(animate);
