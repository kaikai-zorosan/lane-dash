const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const overlay = document.getElementById("overlay");
const startButton = document.getElementById("start");
const title = document.getElementById("title");
const message = document.getElementById("message");
const itemGuide = document.getElementById("item-guide");
const scoreText = document.getElementById("score");
const bestText = document.getElementById("best");
const levelText = document.getElementById("level");
const coinProgressText = document.getElementById("coin-progress");

const LANES = 5;
let width = 0;
let height = 0;
let laneWidth = 0;
let playerLane = 2;
let targetLane = 2;
let playerX = 0;
let score = 0;
let best = Number(localStorage.getItem("lane-dash-best") || 0);
let state = "ready";
let lastTime = 0;
let elapsed = 0;
let spawnTimer = 0;
let objects = [];
let particles = [];
let coinsTowardBarrier = 0;
let barrierCharges = 0;
let itemBarrierActive = false;
let dashTimer = 0;
let invincibleTimer = 0;
let warpFlash = 0;
let audioContext = null;
bestText.textContent = best;

function updatePowerUpHud() {
  coinProgressText.textContent = `${coinsTowardBarrier}/10 · ${barrierCharges}${itemBarrierActive ? " + ACTIVE" : ""}`;
}

function resize() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  width = rect.width;
  height = rect.height;
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  laneWidth = width / LANES;
  playerX = laneCenter(playerLane);
}

function laneCenter(lane) {
  return laneWidth * lane + laneWidth / 2;
}

function getLevel() {
  return Math.floor(score / 6) + 1;
}

function beep(frequency, duration, volume = 0.05) {
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    const oscillator = audioContext.createOscillator();
    const gain = audioContext.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = frequency;
    gain.gain.setValueAtTime(volume, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
    oscillator.connect(gain);
    gain.connect(audioContext.destination);
    oscillator.start();
    oscillator.stop(audioContext.currentTime + duration);
  } catch (_) {}
}

function startGame() {
  score = 0;
  elapsed = 0;
  spawnTimer = 650;
  objects = [];
  particles = [];
  coinsTowardBarrier = 0;
  barrierCharges = 0;
  itemBarrierActive = false;
  updatePowerUpHud();
  dashTimer = 0;
  invincibleTimer = 0;
  warpFlash = 0;
  playerLane = 2;
  targetLane = 2;
  playerX = laneCenter(playerLane);
  scoreText.textContent = "0";
  levelText.textContent = "1";
  state = "playing";
  itemGuide.hidden = false;
  overlay.classList.add("hidden");
  lastTime = performance.now();
  beep(520, 0.08);
}

function endGame() {
  state = "gameover";
  if (score > best) {
    best = score;
    localStorage.setItem("lane-dash-best", String(best));
    bestText.textContent = best;
  }
  title.innerHTML = "GAME<br>OVER";
  message.textContent = `スコア ${score}　ベスト ${best}`;
  startButton.textContent = "もう一回";
  itemGuide.hidden = true;
  overlay.classList.remove("hidden");
  beep(110, 0.35, 0.08);
}

function move(direction) {
  if (state !== "playing") return;
  targetLane = Math.max(0, Math.min(LANES - 1, targetLane + direction));
  playerLane = targetLane;
  beep(direction > 0 ? 390 : 330, 0.035, 0.025);
}

function spawnObject() {
  const level = getLevel();
  const multiLaneChance = Math.min(0.72, 0.35 + (level - 1) * 0.025);
  const tripleLaneChance = Math.min(0.22, 0.05 + (level - 1) * 0.008);
  let blockCount = 1;
  if (Math.random() < tripleLaneChance) {
    blockCount = 3;
  } else if (Math.random() < multiLaneChance) {
    blockCount = 2;
  }
  const availableLanes = [0, 1, 2, 3, 4];

  for (let i = availableLanes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [availableLanes[i], availableLanes[j]] = [availableLanes[j], availableLanes[i]];
  }

  const blockedLanes = availableLanes.slice(0, blockCount);
  for (const lane of blockedLanes) {
    objects.push({
      lane,
      y: -70,
      size: laneWidth * 0.58,
      type: "block",
      hit: false
    });
  }

  const pickupRoll = Math.random();
  let pickupType = null;
  if (pickupRoll < 0.04) pickupType = "barrier";
  else if (pickupRoll < 0.07) pickupType = "dash";
  else if (pickupRoll < 0.11) pickupType = "invincible";
  else if (pickupRoll < 0.19) pickupType = "coin";
  if (pickupType) {
    const openLanes = availableLanes.slice(blockCount);
    if (openLanes.length > 0) {
      const lane = openLanes[Math.floor(Math.random() * openLanes.length)];
      objects.push({
        lane,
        y: -70,
        size: pickupType === "coin" ? 18 : 20,
        type: pickupType,
        hit: false
      });
    }
  }
}

function burst(x, y, color) {
  for (let i = 0; i < 12; i++) {
    const angle = (Math.PI * 2 * i) / 12;
    particles.push({
      x,
      y,
      vx: Math.cos(angle) * (30 + Math.random() * 70),
      vy: Math.sin(angle) * (30 + Math.random() * 70),
      life: 0.45,
      color
    });
  }
}

function activateDash() {
  dashTimer = 3;
  warpFlash = 0.3;
  const playerY = height - 105;
  let skipped = 0;
  for (const object of objects) {
    if (object.type === "block" && !object.hit && object.y >= 0 && object.y <= playerY) {
      object.hit = true;
      skipped++;
    }
  }
  if (skipped > 0) {
    score += skipped;
    scoreText.textContent = score;
  }
  burst(playerX, playerY, "#c77dff");
  beep(880, 0.22, 0.07);
}

function update(dt) {
  if (state !== "playing") return;

  elapsed += dt;
  dashTimer = Math.max(0, dashTimer - dt);
  invincibleTimer = Math.max(0, invincibleTimer - dt);
  warpFlash = Math.max(0, warpFlash - dt);
  const level = getLevel();
  levelText.textContent = level;
  const baseSpeed = Math.min(650, 370 + (level - 1) * 12);
  const speed = dashTimer > 0
    ? Math.min(1300, baseSpeed * 2)
    : baseSpeed;
  spawnTimer -= dt * 1000;
  if (spawnTimer <= 0) {
    spawnObject();
    spawnTimer = Math.max(340, 820 - (level - 1) * 20) * (0.68 + Math.random() * 0.44);
  }

  const targetX = laneCenter(targetLane);
  playerX += (targetX - playerX) * Math.min(1, dt * 14);

  for (const object of objects) {
    object.y += speed * dt;
  }

  const playerY = height - 105;
  for (const object of objects) {
    if (object.hit || object.type === "block" || object.lane !== targetLane) continue;
    if (Math.abs(object.y - playerY) >= 45) continue;

    object.hit = true;
    if (object.type === "coin") {
      score += 5;
      scoreText.textContent = score;
      coinsTowardBarrier++;
      if (coinsTowardBarrier === 10) {
        coinsTowardBarrier = 0;
        barrierCharges++;
        burst(laneCenter(object.lane), object.y, "#55e6c1");
        beep(920, 0.22, 0.06);
      }
      updatePowerUpHud();
      burst(laneCenter(object.lane), object.y, "#ffcf4a");
      beep(760, 0.09, 0.05);
    } else if (object.type === "barrier") {
      itemBarrierActive = true;
      updatePowerUpHud();
      burst(laneCenter(object.lane), object.y, "#55e6c1");
      beep(620, 0.14, 0.05);
    } else if (object.type === "dash") {
      activateDash();
    } else if (object.type === "invincible") {
      invincibleTimer = 5;
      burst(laneCenter(object.lane), object.y, "#6ab8ff");
      beep(700, 0.18, 0.05);
    }
  }

  for (let i = objects.length - 1; i >= 0; i--) {
    const object = objects[i];
    if (!object.hit && object.type === "block" && object.lane === targetLane &&
        Math.abs(object.y - playerY) < 45) {
      if (dashTimer > 0 || invincibleTimer > 0) {
        object.hit = true;
        burst(playerX, playerY, dashTimer > 0 ? "#c77dff" : "#6ab8ff");
      } else if (itemBarrierActive) {
        itemBarrierActive = false;
        updatePowerUpHud();
        object.hit = true;
        burst(playerX, playerY, "#55e6c1");
        beep(460, 0.16, 0.06);
      } else if (barrierCharges > 0) {
        barrierCharges--;
        updatePowerUpHud();
        object.hit = true;
        burst(playerX, playerY, "#55e6c1");
        beep(460, 0.16, 0.06);
      } else {
        burst(playerX, playerY, "#ff6078");
        endGame();
        return;
      }
    }
    if (object.y > height + 80) {
      if (!object.hit && object.type === "block") {
        score += 1;
        scoreText.textContent = score;
      }
      objects.splice(i, 1);
    }
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const particle = particles[i];
    particle.life -= dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.vy += 180 * dt;
    if (particle.life <= 0) particles.splice(i, 1);
  }
}

function drawBackground() {
  const gradient = ctx.createLinearGradient(0, 0, 0, height);
  gradient.addColorStop(0, "#18233d");
  gradient.addColorStop(1, "#0a0f1d");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = "rgba(150, 172, 220, 0.10)";
  ctx.lineWidth = 2;
  for (let lane = 1; lane < LANES; lane++) {
    const x = lane * laneWidth;
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
    ctx.stroke();
  }

  const offset = (elapsed * 180) % 72;
  ctx.strokeStyle = "rgba(150, 172, 220, 0.07)";
  ctx.lineWidth = 1;
  for (let y = offset - 72; y < height; y += 72) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
    ctx.stroke();
  }
}

function drawBlock(object) {
  const x = laneCenter(object.lane);
  ctx.save();
  ctx.translate(x, object.y);
  ctx.rotate(Math.sin(object.y * 0.02) * 0.05);
  ctx.fillStyle = "#ff6078";
  ctx.shadowColor = "rgba(255, 96, 120, 0.55)";
  ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.roundRect(-object.size / 2, -object.size / 2, object.size, object.size, 12);
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.25)";
  ctx.fillRect(-object.size / 2 + 8, -object.size / 2 + 8, object.size - 16, 5);
  ctx.restore();
}

function drawCoin(object) {
  const x = laneCenter(object.lane);
  ctx.save();
  ctx.translate(x, object.y);
  ctx.rotate(elapsed * 5);
  ctx.fillStyle = "#ffcf4a";
  ctx.shadowColor = "rgba(255, 207, 74, 0.7)";
  ctx.shadowBlur = 20;
  ctx.beginPath();
  ctx.arc(0, 0, object.size, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#c68a24";
  ctx.beginPath();
  ctx.arc(0, 0, object.size * 0.58, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawBarrier(object) {
  const x = laneCenter(object.lane);
  ctx.save();
  ctx.translate(x, object.y);
  ctx.fillStyle = "#55e6c1";
  ctx.shadowColor = "rgba(85, 230, 193, 0.8)";
  ctx.shadowBlur = 22;
  ctx.beginPath();
  ctx.moveTo(0, -object.size);
  ctx.lineTo(object.size * 0.8, -object.size * 0.55);
  ctx.lineTo(object.size * 0.65, object.size * 0.35);
  ctx.lineTo(0, object.size);
  ctx.lineTo(-object.size * 0.65, object.size * 0.35);
  ctx.lineTo(-object.size * 0.8, -object.size * 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#eafffa";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawDashItem(object) {
  const x = laneCenter(object.lane);
  ctx.save();
  ctx.translate(x, object.y);
  ctx.rotate(Math.sin(elapsed * 6) * 0.12);
  ctx.fillStyle = "#c77dff";
  ctx.shadowColor = "rgba(199, 125, 255, 0.85)";
  ctx.shadowBlur = 24;
  ctx.beginPath();
  ctx.moveTo(3, -object.size);
  ctx.lineTo(-object.size * 0.65, 1);
  ctx.lineTo(-4, 1);
  ctx.lineTo(-8, object.size);
  ctx.lineTo(object.size * 0.7, -5);
  ctx.lineTo(7, -5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawInvincibilityItem(object) {
  const x = laneCenter(object.lane);
  ctx.save();
  ctx.translate(x, object.y);
  ctx.rotate(elapsed * 2);
  ctx.fillStyle = "#6ab8ff";
  ctx.shadowColor = "rgba(106, 184, 255, 0.85)";
  ctx.shadowBlur = 22;
  ctx.beginPath();
  for (let point = 0; point < 10; point++) {
    const angle = -Math.PI / 2 + (point * Math.PI) / 5;
    const radius = point % 2 === 0 ? object.size : object.size * 0.48;
    const px = Math.cos(angle) * radius;
    const py = Math.sin(angle) * radius;
    if (point === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPlayer() {
  const y = height - 105;
  ctx.save();
  ctx.translate(playerX, y);
  if (dashTimer > 0 || invincibleTimer > 0 || barrierCharges > 0 || itemBarrierActive) {
    const shieldColor = dashTimer > 0 ? "#c77dff" : invincibleTimer > 0 ? "#6ab8ff" : "#55e6c1";
    ctx.strokeStyle = shieldColor;
    ctx.lineWidth = 3;
    ctx.shadowColor = shieldColor;
    ctx.shadowBlur = 22;
    ctx.beginPath();
    ctx.arc(0, 0, 39 + Math.sin(elapsed * 8) * 2, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.fillStyle = "rgba(85, 230, 193, 0.18)";
  ctx.beginPath();
  ctx.ellipse(0, 35, 32, 10, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#55e6c1";
  ctx.shadowColor = "rgba(85, 230, 193, 0.7)";
  ctx.shadowBlur = 22;
  ctx.beginPath();
  ctx.moveTo(0, -30);
  ctx.lineTo(26, 23);
  ctx.lineTo(0, 15);
  ctx.lineTo(-26, 23);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawParticles() {
  for (const particle of particles) {
    ctx.globalAlpha = Math.max(0, particle.life * 2);
    ctx.fillStyle = particle.color;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawWarpFlash() {
  if (warpFlash <= 0) return;
  ctx.save();
  ctx.globalAlpha = Math.min(0.18, warpFlash * 0.6);
  ctx.fillStyle = "#c77dff";
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = Math.min(0.6, warpFlash * 2);
  ctx.strokeStyle = "#f4e8ff";
  ctx.lineWidth = 2;
  for (let i = 0; i < 10; i++) {
    const x = (width / 10) * i + ((elapsed * 800) % (width / 10));
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x - 45, height);
    ctx.stroke();
  }
  ctx.restore();
}

function draw() {
  drawBackground();
  for (const object of objects) {
    if (object.hit) continue;
    if (object.type === "coin") drawCoin(object);
    else if (object.type === "barrier") drawBarrier(object);
    else if (object.type === "dash") drawDashItem(object);
    else if (object.type === "invincible") drawInvincibilityItem(object);
    else drawBlock(object);
  }
  drawParticles();
  drawPlayer();
  drawWarpFlash();
}

function loop(now) {
  const dt = Math.min(0.032, (now - lastTime) / 1000);
  lastTime = now;
  update(dt);
  draw();
  requestAnimationFrame(loop);
}

function handlePointer(event) {
  if (state !== "playing") return;
  const rect = canvas.getBoundingClientRect();
  const x = event.clientX - rect.left;
  move(x < rect.width / 2 ? -1 : 1);
}

canvas.addEventListener("pointerdown", handlePointer);
startButton.addEventListener("click", (event) => {
  event.stopPropagation();
  startGame();
});
window.addEventListener("resize", resize);

resize();
requestAnimationFrame(loop);
