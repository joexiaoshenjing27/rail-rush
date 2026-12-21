import * as THREE from 'three';

// Shared toon gradient map for crisp 3-band cartoon shading
function createToonGradient() {
  const data = new Uint8Array([90, 175, 255]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.needsUpdate = true;
  return tex;
}

const TOON_GRADIENT = createToonGradient();
const OUTLINE_MAT = new THREE.MeshBasicMaterial({
  color: 0x111827,
  side: THREE.BackSide,
});

export function toonMat(color, extra = {}) {
  return new THREE.MeshToonMaterial({
    color,
    gradientMap: TOON_GRADIENT,
    ...extra,
  });
}

export function addOutline(mesh, scale = 1.05) {
  const outline = new THREE.Mesh(mesh.geometry, OUTLINE_MAT);
  outline.scale.setScalar(scale);
  mesh.add(outline);
  return mesh;
}

// Procedural graffiti canvas texture for train sides & track walls
function createGraffitiTexture(baseColor, accentA, accentB, codeText) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, 512, 160);

  // Diagonal racing stripes
  ctx.fillStyle = accentA;
  ctx.beginPath();
  ctx.moveTo(0, 125);
  ctx.lineTo(512, 95);
  ctx.lineTo(512, 130);
  ctx.lineTo(0, 155);
  ctx.closePath();
  ctx.fill();

  // Original geometric street-art blocks
  ctx.fillStyle = accentB;
  for (let i = 0; i < 6; i++) {
    const x = 36 + i * 76;
    ctx.save();
    ctx.translate(x, 86);
    ctx.rotate((i % 2 === 0 ? -1 : 1) * 0.14);
    ctx.fillRect(-18, -14, 36, 28);
    ctx.restore();
  }

  // Windows row
  ctx.fillStyle = '#0f172a';
  ctx.strokeStyle = '#e2e8f0';
  ctx.lineWidth = 4;
  for (let i = 0; i < 5; i++) {
    const wx = 34 + i * 92;
    ctx.fillRect(wx, 18, 64, 42);
    ctx.strokeRect(wx, 18, 64, 42);
    // Window highlight
    ctx.fillStyle = 'rgba(125,211,252,0.35)';
    ctx.fillRect(wx + 6, 23, 18, 30);
    ctx.fillStyle = '#0f172a';
  }

  // Original car code
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 26px sans-serif';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 5;
  ctx.strokeText(codeText, 20, 142);
  ctx.fillText(codeText, 20, 142);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createWallTexture(seedIdx) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');

  // Concrete wall base
  ctx.fillStyle = seedIdx % 2 === 0 ? '#475569' : '#3f4d63';
  ctx.fillRect(0, 0, 512, 256);

  // Brick/panel seams
  ctx.strokeStyle = 'rgba(15,23,42,0.35)';
  ctx.lineWidth = 3;
  for (let y = 0; y < 256; y += 64) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(512, y);
    ctx.stroke();
  }
  for (let x = 0; x < 512; x += 128) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, 256);
    ctx.stroke();
  }

  // Original mural splashes
  const palettes = [
    ['#f59e0b', '#22d3ee', 'RAIL RUSH'],
    ['#ec4899', '#a3e635', 'SPEED 09'],
    ['#38bdf8', '#fb7185', 'TURBO'],
  ];
  const [c1, c2, label] = palettes[seedIdx % palettes.length];
  ctx.fillStyle = c1;
  ctx.beginPath();
  ctx.arc(140, 135, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = c2;
  ctx.beginPath();
  ctx.moveTo(220, 185);
  ctx.lineTo(310, 75);
  ctx.lineTo(395, 185);
  ctx.closePath();
  ctx.fill();

  ctx.font = '900 42px sans-serif';
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = '#0f172a';
  ctx.lineWidth = 7;
  ctx.strokeText(label, 95, 152);
  ctx.fillText(label, 95, 152);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  return tex;
}

// Cached shared geometries and materials
export const SharedAssets = {
  trainTextures: [
    createGraffitiTexture('#2563eb', '#facc15', '#38bdf8', 'RR-104'),
    createGraffitiTexture('#dc2626', '#fb923c', '#fef08a', 'RR-208'),
    createGraffitiTexture('#059669', '#34d399', '#fde047', 'RR-315'),
    createGraffitiTexture('#7c3aed', '#f472b6', '#22d3ee', 'RR-422'),
  ],
  wallTextures: [createWallTexture(0), createWallTexture(1), createWallTexture(2)],
  coinGeo: new THREE.CylinderGeometry(0.42, 0.42, 0.14, 14),
  coinMat: toonMat(0xffd13b, { emissive: 0x664400, emissiveIntensity: 0.35 }),
  railMat: toonMat(0x94a3b8),
  sleeperMat: toonMat(0x5c4033),
  gravelMat: toonMat(0x64748b),
  rampMat: toonMat(0xf59e0b),
  roofMat: toonMat(0xcbd5e1),
  darkMat: toonMat(0x1e293b),
  warningRedMat: toonMat(0xef4444, { emissive: 0x991b1b, emissiveIntensity: 0.4 }),
  warningYellowMat: toonMat(0xfacc15),
  headlightMat: new THREE.MeshBasicMaterial({ color: 0xfef9c3 }),
};

SharedAssets.coinGeo.rotateZ(Math.PI / 2);

// Create articulated cartoon runner
export function createCharacterModel(charDef) {
  const c = charDef.colors;
  const root = new THREE.Group();

  const bodyPivot = new THREE.Group();
  root.add(bodyPivot);

  // Torso
  const torso = addOutline(
    new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.68, 0.36), toonMat(c.jacket))
  );
  torso.position.y = 1.04;
  torso.castShadow = true;
  bodyPivot.add(torso);

  // Accent stripe on torso
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.64, 0.14, 0.38), toonMat(c.accent));
  stripe.position.y = 1.06;
  bodyPivot.add(stripe);

  // Head
  const headGroup = new THREE.Group();
  headGroup.position.y = 1.56;
  const head = addOutline(
    new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), toonMat(c.skin))
  );
  head.castShadow = true;
  headGroup.add(head);

  // Cap / Helmet
  const capTop = addOutline(
    new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.2, 0.5), toonMat(c.cap))
  );
  capTop.position.y = 0.22;
  headGroup.add(capTop);
  const capBrim = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.08, 0.26), toonMat(c.cap));
  capBrim.position.set(0, 0.14, 0.3);
  headGroup.add(capBrim);
  bodyPivot.add(headGroup);

  // Limbs with pivot at shoulder/hip
  const makeLimb = (w, h, d, color, yOffset) => {
    const pivot = new THREE.Group();
    const mesh = addOutline(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), toonMat(color)));
    mesh.position.y = yOffset;
    mesh.castShadow = true;
    pivot.add(mesh);
    return pivot;
  };

  const leftArm = makeLimb(0.18, 0.54, 0.18, c.jacket, -0.24);
  leftArm.position.set(-0.42, 1.3, 0);
  bodyPivot.add(leftArm);

  const rightArm = makeLimb(0.18, 0.54, 0.18, c.jacket, -0.24);
  rightArm.position.set(0.42, 1.3, 0);
  bodyPivot.add(rightArm);

  const leftLeg = makeLimb(0.22, 0.58, 0.22, c.pants, -0.29);
  leftLeg.position.set(-0.17, 0.7, 0);
  const leftShoe = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.16, 0.34), toonMat(c.shoes));
  leftShoe.position.set(0, -0.56, -0.05);
  leftLeg.add(leftShoe);
  bodyPivot.add(leftLeg);

  const rightLeg = makeLimb(0.22, 0.58, 0.22, c.pants, -0.29);
  rightLeg.position.set(0.17, 0.7, 0);
  const rightShoe = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.16, 0.34), toonMat(c.shoes));
  rightShoe.position.set(0, -0.56, -0.05);
  rightLeg.add(rightShoe);
  bodyPivot.add(rightLeg);

  // Hoverboard attachment (under feet, hidden by default)
  const boardGroup = new THREE.Group();
  const boardDeck = addOutline(
    new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 1.55), toonMat(0x22d3ee, { emissive: 0x0e7490, emissiveIntensity: 0.4 }))
  );
  boardDeck.position.y = 0.08;
  boardGroup.add(boardDeck);
  const boardGlow = new THREE.Mesh(
    new THREE.BoxGeometry(0.44, 0.05, 1.2),
    new THREE.MeshBasicMaterial({ color: 0xfde047 })
  );
  boardGlow.position.y = 0.02;
  boardGroup.add(boardGlow);
  boardGroup.visible = false;
  root.add(boardGroup);

  // Jetpack attachment (on back, hidden by default)
  const jetpackGroup = new THREE.Group();
  jetpackGroup.position.set(0, 1.05, 0.28);
  const tankGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.56, 10);
  const tankMat = toonMat(0xf97316);
  const leftTank = addOutline(new THREE.Mesh(tankGeo, tankMat));
  leftTank.position.x = -0.15;
  const rightTank = addOutline(new THREE.Mesh(tankGeo, tankMat));
  rightTank.position.x = 0.15;
  const flameMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
  const flameGeo = new THREE.ConeGeometry(0.11, 0.45, 8);
  flameGeo.rotateX(Math.PI);
  const leftFlame = new THREE.Mesh(flameGeo, flameMat);
  leftFlame.position.set(-0.15, -0.45, 0);
  const rightFlame = new THREE.Mesh(flameGeo, flameMat);
  rightFlame.position.set(0.15, -0.45, 0);
  jetpackGroup.add(leftTank, rightTank, leftFlame, rightFlame);
  jetpackGroup.visible = false;
  bodyPivot.add(jetpackGroup);

  // Super sneakers glow aura
  const sneakerAuraMat = new THREE.MeshBasicMaterial({ color: 0x4ade80 });
  const leftAura = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.42), sneakerAuraMat);
  leftAura.position.set(0, -0.62, -0.05);
  leftAura.visible = false;
  leftLeg.add(leftAura);

  const rightAura = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.1, 0.42), sneakerAuraMat);
  rightAura.position.set(0, -0.62, -0.05);
  rightAura.visible = false;
  rightLeg.add(rightAura);

  return {
    root,
    bodyPivot,
    headGroup,
    leftArm,
    rightArm,
    leftLeg,
    rightLeg,
    boardGroup,
    jetpackGroup,
    leftFlame,
    rightFlame,
    leftAura,
    rightAura,
  };
}

// Original Chaser: Patrol Robot + Hovering Drone
export function createChaserModel() {
  const root = new THREE.Group();

  // Patrol Robot
  const bot = new THREE.Group();
  const botBody = addOutline(
    new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.95, 0.6), toonMat(0x334155))
  );
  botBody.position.y = 1.05;
  botBody.castShadow = true;
  bot.add(botBody);

  const visor = new THREE.Mesh(
    new THREE.BoxGeometry(0.64, 0.2, 0.12),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  visor.position.set(0, 1.3, -0.3);
  bot.add(visor);

  const siren = new THREE.Mesh(
    new THREE.CylinderGeometry(0.14, 0.18, 0.22, 10),
    new THREE.MeshBasicMaterial({ color: 0x38bdf8 })
  );
  siren.position.set(0, 1.66, 0);
  bot.add(siren);

  const leftLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.56, 0.24), toonMat(0x1e293b));
  leftLeg.position.set(-0.22, 0.34, 0);
  const rightLeg = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.56, 0.24), toonMat(0x1e293b));
  rightLeg.position.set(0.22, 0.34, 0);
  bot.add(leftLeg, rightLeg);
  root.add(bot);

  // Hovering Companion Drone
  const drone = new THREE.Group();
  drone.position.set(0.95, 2.0, -0.4);
  const droneCore = addOutline(
    new THREE.Mesh(new THREE.SphereGeometry(0.28, 12, 10), toonMat(0xf59e0b))
  );
  const droneEye = new THREE.Mesh(
    new THREE.SphereGeometry(0.12, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xef4444 })
  );
  droneEye.position.set(0, 0, -0.24);
  const rotor = new THREE.Mesh(
    new THREE.BoxGeometry(0.75, 0.04, 0.12),
    toonMat(0xe2e8f0)
  );
  rotor.position.y = 0.32;
  drone.add(droneCore, droneEye, rotor);
  root.add(drone);

  return { root, bot, leftLeg, rightLeg, siren, drone, rotor };
}

// Create cartoon train car (optionally with climbable front ramp & headlights)
export function createTrainModel({ colorIndex = 0, length = 14, hasRamp = false, moving = false } = {}) {
  const group = new THREE.Group();
  const width = 2.08;
  const height = 3.2;

  const sideTex = SharedAssets.trainTextures[colorIndex % SharedAssets.trainTextures.length];
  const sideMat = new THREE.MeshToonMaterial({ map: sideTex, gradientMap: TOON_GRADIENT });
  const frontMat = toonMat(moving ? 0xf97316 : 0x334155);
  const materials = [
    sideMat, // +x
    sideMat, // -x
    SharedAssets.roofMat, // +y
    SharedAssets.darkMat, // -y
    frontMat, // +z (player facing)
    frontMat, // -z
  ];

  const bodyGeo = new THREE.BoxGeometry(width, height, length);
  const body = new THREE.Mesh(bodyGeo, materials);
  body.position.y = height / 2;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // Subtle roof edge trim
  const roofTrim = new THREE.Mesh(
    new THREE.BoxGeometry(width + 0.06, 0.14, length + 0.06),
    SharedAssets.darkMat
  );
  roofTrim.position.y = height - 0.07;
  group.add(roofTrim);

  // Windshield on +z front face
  const windshield = new THREE.Mesh(
    new THREE.BoxGeometry(width * 0.72, 0.85, 0.08),
    toonMat(0x0f172a)
  );
  windshield.position.set(0, 2.25, length / 2 + 0.02);
  group.add(windshield);

  // Headlights (brighter & pulsing for oncoming trains)
  const lightGeo = new THREE.BoxGeometry(0.32, 0.24, 0.1);
  const lightMat = moving
    ? new THREE.MeshBasicMaterial({ color: 0xfef08a })
    : toonMat(0xfde047);
  const l1 = new THREE.Mesh(lightGeo, lightMat);
  l1.position.set(-0.62, 1.0, length / 2 + 0.04);
  const l2 = new THREE.Mesh(lightGeo, lightMat);
  l2.position.set(0.62, 1.0, length / 2 + 0.04);
  group.add(l1, l2);

  if (moving) {
    // Glowing oncoming beam cone indicator
    const beamGeo = new THREE.ConeGeometry(1.1, 4.5, 10, 1, true);
    beamGeo.rotateX(-Math.PI / 2);
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xfef08a,
      transparent: true,
      opacity: 0.2,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const beam = new THREE.Mesh(beamGeo, beamMat);
    beam.position.set(0, 1.0, length / 2 + 2.3);
    group.add(beam);
  }

  // Climbable Ramp attached to +z side
  if (hasRamp) {
    const rampLen = 5.0;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.lineTo(rampLen, 0);
    shape.lineTo(rampLen, height);
    shape.closePath();

    const extrudeGeo = new THREE.ExtrudeGeometry(shape, {
      depth: width * 0.94,
      bevelEnabled: false,
    });
    extrudeGeo.rotateY(Math.PI / 2);
    extrudeGeo.translate(-width * 0.47, 0, length / 2 + rampLen);

    const rampMesh = new THREE.Mesh(extrudeGeo, SharedAssets.rampMat);
    rampMesh.receiveShadow = true;
    group.add(rampMesh);
  }

  return group;
}

// Create Barrier: 'low' (jump), 'high' (roll), 'wall' (lane switch)
export function createBarrierModel(type) {
  const group = new THREE.Group();

  if (type === 'low') {
    // Low hurdle (height ~1.1)
    const postGeo = new THREE.BoxGeometry(0.18, 1.1, 0.18);
    const p1 = new THREE.Mesh(postGeo, SharedAssets.darkMat);
    p1.position.set(-0.92, 0.55, 0);
    const p2 = new THREE.Mesh(postGeo, SharedAssets.darkMat);
    p2.position.set(0.92, 0.55, 0);
    const bar = addOutline(
      new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.36, 0.22), SharedAssets.warningRedMat)
    );
    bar.position.y = 0.92;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.08, 0.12, 0.25),
      SharedAssets.warningYellowMat
    );
    stripe.position.y = 0.92;
    group.add(p1, p2, bar, stripe);
  } else if (type === 'high') {
    // High overhead beam (roll underneath, clearance y < 1.25)
    const postGeo = new THREE.BoxGeometry(0.18, 2.55, 0.18);
    const p1 = new THREE.Mesh(postGeo, SharedAssets.darkMat);
    p1.position.set(-0.96, 1.275, 0);
    const p2 = new THREE.Mesh(postGeo, SharedAssets.darkMat);
    p2.position.set(0.96, 1.275, 0);
    const beam = addOutline(
      new THREE.Mesh(new THREE.BoxGeometry(2.15, 0.95, 0.32), toonMat(0x2563eb))
    );
    beam.position.y = 1.95;
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(2.18, 0.18, 0.35),
      SharedAssets.warningYellowMat
    );
    stripe.position.y = 1.6;
    group.add(p1, p2, beam, stripe);
  } else {
    // Full blocker wall with warning beacons
    const wall = addOutline(
      new THREE.Mesh(new THREE.BoxGeometry(2.08, 2.45, 0.55), toonMat(0x475569))
    );
    wall.position.y = 1.225;
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(2.12, 0.38, 0.58),
      SharedAssets.warningYellowMat
    );
    band.position.y = 1.35;
    const beaconGeo = new THREE.SphereGeometry(0.16, 10, 8);
    const b1 = new THREE.Mesh(beaconGeo, SharedAssets.warningRedMat);
    b1.position.set(-0.68, 2.55, 0);
    const b2 = new THREE.Mesh(beaconGeo, SharedAssets.warningRedMat);
    b2.position.set(0.68, 2.55, 0);
    group.add(wall, band, b1, b2);
  }

  return group;
}

// Create Coin mesh
export function createCoinModel() {
  const mesh = new THREE.Mesh(SharedAssets.coinGeo, SharedAssets.coinMat);
  return mesh;
}

// Create Powerup pickup models
export function createPowerupModel(type) {
  const group = new THREE.Group();

  if (type === 'magnet') {
    const uMat = toonMat(0xef4444);
    const tipMat = toonMat(0xe2e8f0);
    const left = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.65, 0.22), uMat);
    left.position.set(-0.28, 0.1, 0);
    const right = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.65, 0.22), uMat);
    right.position.set(0.28, 0.1, 0);
    const bottom = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.22, 0.22), uMat);
    bottom.position.set(0, -0.22, 0);
    const t1 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.24), tipMat);
    t1.position.set(-0.28, 0.45, 0);
    const t2 = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.18, 0.24), tipMat);
    t2.position.set(0.28, 0.45, 0);
    group.add(left, right, bottom, t1, t2);
  } else if (type === 'jetpack') {
    const tankGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.75, 10);
    const mat = toonMat(0xf97316, { emissive: 0x7c2d12, emissiveIntensity: 0.35 });
    const l = new THREE.Mesh(tankGeo, mat);
    l.position.x = -0.22;
    const r = new THREE.Mesh(tankGeo, mat);
    r.position.x = 0.22;
    group.add(l, r);
  } else if (type === 'sneakers') {
    const shoeMat = toonMat(0x22c55e, { emissive: 0x14532d, emissiveIntensity: 0.3 });
    const sole = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.22, 0.78), toonMat(0xffffff));
    sole.position.y = -0.18;
    const upper = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.56), shoeMat);
    upper.position.set(0, 0.08, 0.08);
    group.add(sole, upper);
  } else if (type === 'multiplier') {
    const star = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.46, 0),
      toonMat(0x38bdf8, { emissive: 0x0369a1, emissiveIntensity: 0.45 })
    );
    group.add(star);
  } else if (type === 'mystery') {
    const box = addOutline(
      new THREE.Mesh(
        new THREE.BoxGeometry(0.72, 0.72, 0.72),
        toonMat(0xa855f7, { emissive: 0x581c87, emissiveIntensity: 0.35 })
      )
    );
    const ribbon = new THREE.Mesh(
      new THREE.BoxGeometry(0.76, 0.16, 0.76),
      SharedAssets.warningYellowMat
    );
    group.add(box, ribbon);
  } else if (type === 'key') {
    const mat = toonMat(0x22d3ee, { emissive: 0x0e7490, emissiveIntensity: 0.45 });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.08, 8, 14), mat);
    ring.position.y = 0.28;
    const shaft = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.56, 0.12), mat);
    shaft.position.y = -0.14;
    const tooth = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, 0.12), mat);
    tooth.position.set(0.12, -0.32, 0);
    group.add(ring, shaft, tooth);
  } else {
    // Hoverboard pickup
    const deck = addOutline(
      new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, 1.05), toonMat(0xec4899))
    );
    deck.rotation.x = 0.35;
    group.add(deck);
  }

  return group;
}
