import * as THREE from 'three';

export interface ProceduralTextureSet {
  asphaltMap: THREE.CanvasTexture;
  asphaltBump: THREE.CanvasTexture;
  asphaltRoughness: THREE.CanvasTexture;
  sidewalkMap: THREE.CanvasTexture;
  terracottaBrickMap: THREE.CanvasTexture;
  terracottaBump: THREE.CanvasTexture;
  facadeMap: THREE.CanvasTexture;
  facadeBump: THREE.CanvasTexture;
  facadeRoughness: THREE.CanvasTexture;
  steppeGroundMap: THREE.CanvasTexture;
  parkGrassMap: THREE.CanvasTexture;
  grassBump: THREE.CanvasTexture;
  barkMap: THREE.CanvasTexture;
  fabricBump: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  waterRippleMap: THREE.CanvasTexture;
  waterBump: THREE.CanvasTexture;
  trainLiveryMap: THREE.CanvasTexture;

  faceHappyMap: THREE.CanvasTexture;
  faceCheerfulMap: THREE.CanvasTexture;
  faceExcitedMap: THREE.CanvasTexture;
  faceCalmMap: THREE.CanvasTexture;
  dispose: () => void;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function createVenueSignTexture(
  title: string,
  subtitle: string,
  bgHex: string,
  accentHex: string
): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(512, 128);
  ctx.fillStyle = bgHex;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 6;
  ctx.strokeRect(5, 5, 502, 118);

  ctx.fillStyle = accentHex;
  ctx.fillRect(14, 16, 10, 96);

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 40px "Space Grotesk", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 266, 52, 460);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 20px "Space Grotesk", sans-serif';
  ctx.fillText(subtitle, 266, 96, 460);

  const tex = paintTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createFaceMoodTexture(mood: 'happy' | 'cheerful' | 'excited' | 'calm'): THREE.CanvasTexture {
  const [c, ctx] = makeCanvas(256, 256);
  ctx.clearRect(0, 0, 256, 256);

  // Subtle cheekbone warmth & jaw/brow contour shading (blends naturally over any skinColor)
  for (const cx of [54, 202]) {
    const cheekGrad = ctx.createRadialGradient(cx, 152, 2, cx, 152, 26);
    cheekGrad.addColorStop(0, mood === 'excited' ? 'rgba(220, 90, 95, 0.24)' : 'rgba(200, 95, 90, 0.14)');
    cheekGrad.addColorStop(1, 'rgba(200, 95, 90, 0)');
    ctx.fillStyle = cheekGrad;
    ctx.beginPath();
    ctx.arc(cx, 152, 26, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subtle upper-lid socket & under-chin shadow for Meshy/City sculptural depth
  for (const ex of [82, 174]) {
    const lidGrad = ctx.createRadialGradient(ex, 106, 4, ex, 108, 28);
    lidGrad.addColorStop(0, 'rgba(35, 20, 14, 0.22)');
    lidGrad.addColorStop(1, 'rgba(35, 20, 14, 0)');
    ctx.fillStyle = lidGrad;
    ctx.beginPath();
    ctx.arc(ex, 108, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Natural sculpted eyebrows (hair-stroke taper)
  ctx.strokeStyle = '#18120e';
  ctx.lineCap = 'round';
  ctx.lineWidth = 7;
  const browLift = mood === 'excited' ? -7 : mood === 'cheerful' ? -3 : 0;
  ctx.beginPath();
  ctx.moveTo(54, 84 + browLift);
  ctx.quadraticCurveTo(80, 73 + browLift, 104, 82 + browLift);
  ctx.moveTo(152, 82 + browLift);
  ctx.quadraticCurveTo(176, 73 + browLift, 202, 84 + browLift);
  ctx.stroke();

  // Natural almond City-style eyes (layered sclera, rich iris gradient, pupil, crisp lash line & specular glint)
  const eyeHeight = mood === 'excited' ? 14 : 11.5;
  for (const ex of [82, 174]) {
    // Sclera with subtle outer shading
    ctx.fillStyle = '#f3f1ee';
    ctx.beginPath();
    ctx.ellipse(ex, 112, 19, eyeHeight, 0, 0, Math.PI * 2);
    ctx.fill();

    // Rich dark hazel-brown iris
    const irisGrad = ctx.createRadialGradient(ex, 112, 2, ex, 112, 10.5);
    irisGrad.addColorStop(0, '#140c08');
    irisGrad.addColorStop(0.45, '#3b2416');
    irisGrad.addColorStop(0.88, '#583822');
    irisGrad.addColorStop(1, '#1a120d');
    ctx.fillStyle = irisGrad;
    ctx.beginPath();
    ctx.arc(ex, 112, 10.5, 0, Math.PI * 2);
    ctx.fill();

    // Crisp pupil
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(ex, 112, 4.8, 0, Math.PI * 2);
    ctx.fill();

    // Upper eyelid & lash line
    ctx.strokeStyle = '#1a110d';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(ex - 20, 112);
    ctx.quadraticCurveTo(ex, 112 - eyeHeight * 1.15, ex + 20, 112);
    ctx.stroke();

    // Subtle lower rim
    ctx.strokeStyle = 'rgba(40, 22, 16, 0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(ex - 16, 114);
    ctx.quadraticCurveTo(ex, 114 + eyeHeight * 0.9, ex + 16, 114);
    ctx.stroke();

    // Natural eye catchlight
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.beginPath();
    ctx.arc(ex - 3.6, 108.5, 2.8, 0, Math.PI * 2);
    ctx.fill();
  }

  // Sculpted nose bridge highlight & subtle nostril shading
  ctx.fillStyle = 'rgba(255, 240, 225, 0.18)';
  ctx.beginPath();
  ctx.ellipse(128, 130, 4, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = 'rgba(65, 32, 20, 0.38)';
  ctx.beginPath();
  ctx.ellipse(121, 146, 4.5, 3, 0.2, 0, Math.PI * 2);
  ctx.ellipse(135, 146, 4.5, 3, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Natural City-proportioned mouth & subtle lip shading
  ctx.lineCap = 'round';
  if (mood === 'excited') {
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.moveTo(98, 174);
    ctx.quadraticCurveTo(128, 178, 158, 174);
    ctx.quadraticCurveTo(152, 202, 128, 202);
    ctx.quadraticCurveTo(104, 202, 98, 174);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(107, 176, 42, 7);
    ctx.strokeStyle = 'rgba(70, 28, 22, 0.85)';
    ctx.lineWidth = 4;
    ctx.stroke();
  } else if (mood === 'cheerful') {
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(101, 176);
    ctx.quadraticCurveTo(128, 198, 155, 176);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(72, 30, 24, 0.82)';
    ctx.lineWidth = 4.2;
    ctx.stroke();
  } else if (mood === 'happy') {
    ctx.strokeStyle = 'rgba(68, 30, 24, 0.78)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(103, 178);
    ctx.quadraticCurveTo(128, 194, 153, 178);
    ctx.stroke();
  } else {
    // calm composed expression
    ctx.strokeStyle = 'rgba(65, 32, 26, 0.76)';
    ctx.lineWidth = 4.2;
    ctx.beginPath();
    ctx.moveTo(106, 180);
    ctx.quadraticCurveTo(128, 186, 150, 180);
    ctx.stroke();
  }

  // Subtle chin crease
  ctx.strokeStyle = 'rgba(55, 28, 20, 0.22)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(116, 206);
  ctx.quadraticCurveTo(128, 211, 140, 206);
  ctx.stroke();

  const tex = paintTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  return [c, ctx];
}

export function createProceduralTextures(maxAnisotropy: number): ProceduralTextureSet {
  const rand = seededRand(20260711);

  // 1. Realistic Seamless Bituminous Asphalt Road Albedo, Bump & Roughness
  const [asphC, asphCtx] = makeCanvas(512, 512);
  asphCtx.fillStyle = '#454548';
  asphCtx.fillRect(0, 0, 512, 512);
  // Subtle organic tonal variation patches (isotropic)
  for (let i = 0; i < 65; i++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const pr = 14 + rand() * 28;
    const g = asphCtx.createRadialGradient(px, py, 2, px, py, pr);
    const dark = rand() > 0.5;
    g.addColorStop(0, dark ? 'rgba(14, 16, 20, 0.14)' : 'rgba(54, 60, 68, 0.12)');
    g.addColorStop(1, 'rgba(37, 41, 48, 0)');
    asphCtx.fillStyle = g;
    asphCtx.beginPath();
    asphCtx.arc(px, py, pr, 0, Math.PI * 2);
    asphCtx.fill();
  }
  for (let i = 0; i < 16000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const v = 26 + Math.floor(rand() * 34);
    asphCtx.fillStyle = `rgb(${v},${v + 2},${v + 5})`;
    asphCtx.fillRect(x, y, rand() > 0.72 ? 2 : 1.4, rand() > 0.72 ? 2 : 1.4);
  }
  // Subtle weathered tar hairline seams
  asphCtx.strokeStyle = 'rgba(14, 16, 20, 0.28)';
  asphCtx.lineWidth = 1.2;
  for (let i = 0; i < 6; i++) {
    const sy = rand() * 512;
    asphCtx.beginPath();
    asphCtx.moveTo(0, sy);
    asphCtx.bezierCurveTo(170, sy + (rand() - 0.5) * 16, 340, sy + (rand() - 0.5) * 16, 512, sy);
    asphCtx.stroke();
  }

  // Longitudinal wheel wear and dusty verges. The texture spans the full width of each street.
  for (const [center, width, shade] of [
    [0.01, 0.12, '#cca77778'],
    [0.99, 0.12, '#cca77778'],
    [0.32, 0.081, '#1a171638'],
    [0.68, 0.081, '#1a171638'],
    [0.155, 0.05, '#1e191922'],
    [0.845, 0.05, '#1e191922'],
  ] as const) {
    const edge = asphCtx.createLinearGradient((center - width) * 512, 0, (center + width) * 512, 0);
    edge.addColorStop(0, '#34292000');
    edge.addColorStop(0.5, shade);
    edge.addColorStop(1, '#34292000');
    asphCtx.fillStyle = edge;
    asphCtx.fillRect(0, 0, 512, 512);
  }
  const grit = seededRand(610);
  for (let i = 0; i < 285; i++) {
    const x = grit() ** 2 * 36;
    asphCtx.fillStyle = grit() > 0.4 ? '#ceb08062' : '#211e1966';
    asphCtx.fillRect(grit() < 0.5 ? x : 510 - x, grit() * 512, 1 + grit() * 3, 2 + grit() * 8);
  }
  const asphaltMap = paintTexture(asphC);
  asphaltMap.colorSpace = THREE.SRGBColorSpace;
  asphaltMap.wrapS = THREE.RepeatWrapping;
  asphaltMap.wrapT = THREE.RepeatWrapping;
  asphaltMap.anisotropy = maxAnisotropy;

  // Asphalt Bump
  const [bumpC, bumpCtx] = makeCanvas(256, 256);
  bumpCtx.fillStyle = '#808080';
  bumpCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 7000; i++) {
    const v = 78 + Math.floor(rand() * 98);
    bumpCtx.fillStyle = `rgb(${v},${v},${v})`;
    bumpCtx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  const asphaltBump = paintTexture(bumpC);
  asphaltBump.wrapS = THREE.RepeatWrapping;
  asphaltBump.wrapT = THREE.RepeatWrapping;

  // Asphalt Roughness (isotropic micro-aggregate roughness variation)
  const [asphRC, asphRCtx] = makeCanvas(256, 256);
  asphRCtx.fillStyle = '#cfcfcf';
  asphRCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 4500; i++) {
    const v = 162 + Math.floor(rand() * 72);
    asphRCtx.fillStyle = `rgba(${v},${v},${v},0.45)`;
    asphRCtx.fillRect(rand() * 256, rand() * 256, 2, 2);
  }
  const asphaltRoughness = paintTexture(asphRC);
  asphaltRoughness.wrapS = THREE.RepeatWrapping;
  asphaltRoughness.wrapT = THREE.RepeatWrapping;

  // 2. Architectural Sidewalk Pavers
  const [swC, swCtx] = makeCanvas(256, 256);
  swCtx.fillStyle = '#9b9282';
  swCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) {
    for (let x = 0; x < 256; x += 32) {
      const jitter = Math.floor((rand() - 0.5) * 10);
      const shade = 142 + (((x + y) / 32) % 2) * 9 + jitter;
      swCtx.fillStyle = `rgb(${shade + 7}, ${shade}, ${shade - 13})`;
      swCtx.fillRect(x + 1, y + 1, 30, 30);
    }
  }
  swCtx.strokeStyle = '#6f6759';
  swCtx.lineWidth = 2;
  for (let x = 0; x <= 256; x += 32) {
    swCtx.beginPath();
    swCtx.moveTo(x, 0);
    swCtx.lineTo(x, 256);
    swCtx.stroke();
  }
  for (let y = 0; y <= 256; y += 32) {
    swCtx.beginPath();
    swCtx.moveTo(0, y);
    swCtx.lineTo(256, y);
    swCtx.stroke();
  }
  const sidewalkMap = paintTexture(swC);
  sidewalkMap.colorSpace = THREE.SRGBColorSpace;
  sidewalkMap.wrapS = THREE.RepeatWrapping;
  sidewalkMap.wrapT = THREE.RepeatWrapping;
  sidewalkMap.repeat.set(40, 40);
  sidewalkMap.anisotropy = maxAnisotropy;

  // 3. Silk Road Terracotta Brick Pattern + Bump
  const [brC, brCtx] = makeCanvas(256, 256);
  brCtx.fillStyle = '#c89b6b';
  brCtx.fillRect(0, 0, 256, 256);
  const brickH = 16;
  const brickW = 32;
  for (let row = 0; row < 16; row++) {
    const offset = (row % 2) * 16;
    for (let col = -1; col < 9; col++) {
      const tone = 178 + ((row * 7 + col * 13) % 28);
      brCtx.fillStyle = `rgb(${tone}, ${Math.round(tone * 0.76)}, ${Math.round(tone * 0.51)})`;
      brCtx.fillRect(col * brickW + offset + 1, row * brickH + 1, brickW - 2, brickH - 2);
    }
  }
  brCtx.fillStyle = '#2e7f8c';
  brCtx.fillRect(0, 112, 256, 14);
  brCtx.fillStyle = '#e7c67e';
  for (let x = 8; x < 256; x += 32) {
    brCtx.fillRect(x, 115, 16, 8);
  }
  const terracottaBrickMap = paintTexture(brC);
  terracottaBrickMap.colorSpace = THREE.SRGBColorSpace;
  terracottaBrickMap.wrapS = THREE.RepeatWrapping;
  terracottaBrickMap.wrapT = THREE.RepeatWrapping;
  terracottaBrickMap.anisotropy = maxAnisotropy;

  const [bbC, bbCtx] = makeCanvas(256, 256);
  bbCtx.fillStyle = '#5a5a5a';
  bbCtx.fillRect(0, 0, 256, 256);
  bbCtx.fillStyle = '#dcdcdc';
  for (let row = 0; row < 16; row++) {
    const offset = (row % 2) * 16;
    for (let col = -1; col < 9; col++) {
      bbCtx.fillRect(col * brickW + offset + 2, row * brickH + 2, brickW - 4, brickH - 4);
    }
  }
  const terracottaBump = paintTexture(bbC);
  terracottaBump.wrapS = THREE.RepeatWrapping;
  terracottaBump.wrapT = THREE.RepeatWrapping;

  // 4. Realistic Architectural Facade Albedo + Bump + Roughness (matte masonry vs sky-reflective glass panes)
  const [facC, facCtx] = makeCanvas(512, 512);
  const [facBC, facBCtx] = makeCanvas(256, 256);
  const [facRC, facRCtx] = makeCanvas(256, 256);

  facCtx.fillStyle = '#dcd4c6';
  facCtx.fillRect(0, 0, 512, 512);
  facBCtx.fillStyle = '#dcdcdc';
  facBCtx.fillRect(0, 0, 256, 256);
  facRCtx.fillStyle = '#dcdcdc'; // matte masonry ~0.86 roughness
  facRCtx.fillRect(0, 0, 256, 256);

  // Subtle architectural stone cladding joints
  facCtx.strokeStyle = 'rgba(130, 122, 108, 0.25)';
  facCtx.lineWidth = 2;
  for (let y = 0; y < 512; y += 64) {
    facCtx.beginPath();
    facCtx.moveTo(0, y);
    facCtx.lineTo(512, y);
    facCtx.stroke();
  }

  for (let row = 0; row < 8; row++) {
    const y = 16 + row * 64;
    for (let col = 0; col < 8; col++) {
      const x = 14 + col * 64;
      // Outer window frame shadow & sill
      facCtx.fillStyle = '#47505a';
      facCtx.fillRect(x - 2, y - 2, 40, 44);
      // Sky-tinted reflective glass gradient
      const glassGrad = facCtx.createLinearGradient(x, y, x + 36, y + 40);
      const litRoom = rand() > 0.82;
      glassGrad.addColorStop(0, litRoom ? '#4b5563' : '#243a4c');
      glassGrad.addColorStop(0.55, litRoom ? '#64748b' : '#3d637d');
      glassGrad.addColorStop(1, litRoom ? '#94a3b8' : '#1b2c3b');
      facCtx.fillStyle = glassGrad;
      facCtx.fillRect(x, y, 36, 40);

      // Subtle vertical mullion + diagonal specular sheen
      facCtx.fillStyle = 'rgba(215, 232, 244, 0.22)';
      facCtx.beginPath();
      facCtx.moveTo(x + 2, y + 2);
      facCtx.lineTo(x + 22, y + 2);
      facCtx.lineTo(x + 6, y + 36);
      facCtx.lineTo(x + 2, y + 36);
      facCtx.closePath();
      facCtx.fill();

      facCtx.fillStyle = '#334155';
      facCtx.fillRect(x + 17, y, 2, 40);
      facCtx.fillRect(x, y + 24, 36, 2);

      // Stone sill underneath
      facCtx.fillStyle = '#b4a895';
      facCtx.fillRect(x - 4, y + 40, 44, 6);

      // Paired bump (inset window) & roughness (glossy glass = #222222 ~0.13)
      const bx = x * 0.5;
      const by = y * 0.5;
      facBCtx.fillStyle = '#555555';
      facBCtx.fillRect(bx, by, 18, 20);
      facBCtx.fillStyle = '#f5f5f5';
      facBCtx.fillRect(bx - 2, by + 20, 22, 3);

      facRCtx.fillStyle = '#242424';
      facRCtx.fillRect(bx, by, 18, 20);
    }
  }
  const facadeMap = paintTexture(facC);
  facadeMap.colorSpace = THREE.SRGBColorSpace;
  facadeMap.wrapS = THREE.RepeatWrapping;
  facadeMap.wrapT = THREE.RepeatWrapping;
  facadeMap.anisotropy = maxAnisotropy;

  const facadeBump = paintTexture(facBC);
  facadeBump.wrapS = THREE.RepeatWrapping;
  facadeBump.wrapT = THREE.RepeatWrapping;

  const facadeRoughness = paintTexture(facRC);
  facadeRoughness.wrapS = THREE.RepeatWrapping;
  facadeRoughness.wrapT = THREE.RepeatWrapping;

  // 5. Central Asian Steppe Ground + Lush Park Grass Turf + Grass Bump
  const [stC, stCtx] = makeCanvas(512, 512);
  stCtx.fillStyle = '#828a5e';
  stCtx.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 8000; i++) {
    const x = rand() * 512;
    const y = rand() * 512;
    const g = 112 + Math.floor(rand() * 44);
    stCtx.fillStyle = `rgb(${Math.round(g * 0.94)}, ${g}, ${Math.round(g * 0.63)})`;
    stCtx.fillRect(x, y, 3, 3);
  }
  const steppeGroundMap = paintTexture(stC);
  steppeGroundMap.colorSpace = THREE.SRGBColorSpace;
  steppeGroundMap.wrapS = THREE.RepeatWrapping;
  steppeGroundMap.wrapT = THREE.RepeatWrapping;
  steppeGroundMap.repeat.set(36, 36);
  steppeGroundMap.anisotropy = maxAnisotropy;

  const [pgC, pgCtx] = makeCanvas(256, 256);
  const [gbC, gbCtx] = makeCanvas(256, 256);
  pgCtx.fillStyle = '#476e37';
  pgCtx.fillRect(0, 0, 256, 256);
  gbCtx.fillStyle = '#787878';
  gbCtx.fillRect(0, 0, 256, 256);
  // Subtle manicured lawn striping
  pgCtx.fillStyle = 'rgba(88, 132, 62, 0.24)';
  for (let sx = 0; sx < 256; sx += 64) {
    pgCtx.fillRect(sx, 0, 32, 256);
  }
  for (let i = 0; i < 4500; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const g = 88 + Math.floor(rand() * 52);
    pgCtx.fillStyle = `rgb(${Math.round(g * 0.56)}, ${g}, ${Math.round(g * 0.42)})`;
    pgCtx.fillRect(x, y, 2, 3);
    const bv = 95 + Math.floor(rand() * 110);
    gbCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    gbCtx.fillRect(x, y, 2, 2);
  }
  const parkGrassMap = paintTexture(pgC);
  parkGrassMap.colorSpace = THREE.SRGBColorSpace;
  parkGrassMap.wrapS = THREE.RepeatWrapping;
  parkGrassMap.wrapT = THREE.RepeatWrapping;
  parkGrassMap.repeat.set(16, 16);
  parkGrassMap.anisotropy = maxAnisotropy;

  const grassBump = paintTexture(gbC);
  grassBump.wrapS = THREE.RepeatWrapping;
  grassBump.wrapT = THREE.RepeatWrapping;
  grassBump.repeat.set(16, 16);

  // 6. Tree Bark & Woven Clothing Fabric Bump (for Meshy-City character textiles)
  const [bkC, bkCtx] = makeCanvas(128, 256);
  bkCtx.fillStyle = '#4e3929';
  bkCtx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 420; i++) {
    const x = rand() * 128;
    const y = rand() * 256;
    const w = 2 + rand() * 4;
    const h = 14 + rand() * 34;
    bkCtx.fillStyle = i % 3 === 0 ? '#38271b' : i % 3 === 1 ? '#614835' : '#443224';
    bkCtx.fillRect(x, y, w, h);
  }
  const barkMap = paintTexture(bkC);
  barkMap.colorSpace = THREE.SRGBColorSpace;
  barkMap.wrapS = THREE.RepeatWrapping;
  barkMap.wrapT = THREE.RepeatWrapping;

  const [fbC, fbCtx] = makeCanvas(128, 128);
  fbCtx.fillStyle = '#808080';
  fbCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const v = ((x + y) % 4 === 0 ? 150 : 108) + Math.floor((rand() - 0.5) * 18);
      fbCtx.fillStyle = `rgb(${v},${v},${v})`;
      fbCtx.fillRect(x, y, 2, 2);
    }
  }
  const fabricBump = paintTexture(fbC);
  fabricBump.wrapS = THREE.RepeatWrapping;
  fabricBump.wrapT = THREE.RepeatWrapping;
  fabricBump.repeat.set(4, 4);

  // 7. Radial Contact Shadow Disc
  const [csC, csCtx] = makeCanvas(128, 128);
  const grad = csCtx.createRadialGradient(64, 64, 10, 64, 64, 62);
  grad.addColorStop(0, 'rgba(8, 10, 14, 0.85)');
  grad.addColorStop(0.55, 'rgba(8, 10, 14, 0.45)');
  grad.addColorStop(1, 'rgba(8, 10, 14, 0)');
  csCtx.fillStyle = grad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = paintTexture(csC);

  // 8. Talas River Water Albedo & Dynamic Specular Wave Bump
  const [waC, waCtx] = makeCanvas(256, 256);
  const [wbC, wbCtx] = makeCanvas(256, 256);
  const waterGrad = waCtx.createLinearGradient(0, 0, 256, 0);
  waterGrad.addColorStop(0, '#1e5866');
  waterGrad.addColorStop(0.5, '#2b7382');
  waterGrad.addColorStop(1, '#1e5866');
  waCtx.fillStyle = waterGrad;
  waCtx.fillRect(0, 0, 256, 256);
  wbCtx.fillStyle = '#808080';
  wbCtx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 650; i++) {
    const rx = rand() * 256;
    const ry = rand() * 256;
    const rw = 14 + rand() * 34;
    waCtx.fillStyle = i % 2 === 0 ? 'rgba(138, 218, 226, 0.14)' : 'rgba(16, 56, 66, 0.20)';
    waCtx.fillRect(rx, ry, rw, 2);
    const bv = i % 2 === 0 ? 185 : 75;
    wbCtx.fillStyle = `rgba(${bv},${bv},${bv},0.55)`;
    wbCtx.fillRect(rx, ry, rw, 2.5);
  }
  const waterRippleMap = paintTexture(waC);
  waterRippleMap.colorSpace = THREE.SRGBColorSpace;
  waterRippleMap.wrapS = THREE.RepeatWrapping;
  waterRippleMap.wrapT = THREE.RepeatWrapping;
  waterRippleMap.repeat.set(78, 135);

  const waterBump = paintTexture(wbC);
  waterBump.wrapS = THREE.RepeatWrapping;
  waterBump.wrapT = THREE.RepeatWrapping;
  waterBump.repeat.set(120, 192);

  // 10. Kazakhstan Temir Zholy (KTZ) Express Train Livery
  const [trC, trCtx] = makeCanvas(512, 128);
  trCtx.fillStyle = '#edf2f7';
  trCtx.fillRect(0, 0, 512, 128);
  trCtx.fillStyle = '#114d86';
  trCtx.fillRect(0, 0, 512, 26);
  trCtx.fillRect(0, 92, 512, 36);
  trCtx.fillStyle = '#eab308';
  trCtx.fillRect(0, 84, 512, 8);
  for (let wx = 22; wx < 490; wx += 44) {
    trCtx.fillStyle = '#182838';
    trCtx.fillRect(wx, 34, 30, 38);
    trCtx.fillStyle = '#5da9d6';
    trCtx.fillRect(wx + 3, 37, 10, 30);
  }
  const trainLiveryMap = paintTexture(trC);
  trainLiveryMap.colorSpace = THREE.SRGBColorSpace;
  trainLiveryMap.anisotropy = maxAnisotropy;

  // 18. Expressive City-Styled Realistic Character Face Overlay Maps
  const faceHappyMap = createFaceMoodTexture('happy');
  const faceCheerfulMap = createFaceMoodTexture('cheerful');
  const faceExcitedMap = createFaceMoodTexture('excited');
  const faceCalmMap = createFaceMoodTexture('calm');

  return {
    asphaltMap,
    asphaltBump,
    asphaltRoughness,
    sidewalkMap,
    terracottaBrickMap,
    terracottaBump,
    facadeMap,
    facadeBump,
    facadeRoughness,
    steppeGroundMap,
    parkGrassMap,
    grassBump,
    barkMap,
    fabricBump,
    contactShadowMap,
    waterRippleMap,
    waterBump,
    trainLiveryMap,

    faceHappyMap,
    faceCheerfulMap,
    faceExcitedMap,
    faceCalmMap,
    dispose: () => {
      asphaltMap.dispose();
      asphaltBump.dispose();
      asphaltRoughness.dispose();
      sidewalkMap.dispose();
      terracottaBrickMap.dispose();
      terracottaBump.dispose();
      facadeMap.dispose();
      facadeBump.dispose();
      facadeRoughness.dispose();
      steppeGroundMap.dispose();
      parkGrassMap.dispose();
      grassBump.dispose();
      barkMap.dispose();
      fabricBump.dispose();
      contactShadowMap.dispose();
      waterRippleMap.dispose();
      waterBump.dispose();
      trainLiveryMap.dispose();

      faceHappyMap.dispose();
      faceCheerfulMap.dispose();
      faceExcitedMap.dispose();
      faceCalmMap.dispose();
    },
  };
}

// Use the full painted source, including the road textures.
export function paintTexture(src: HTMLCanvasElement) {
  const tex = new THREE.CanvasTexture(src);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  return tex;
}
