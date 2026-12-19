// Editorial cover illustrations, drawn as SVG. Each category has its own motif;
// the article slug picks the palette, pattern and layout, so two stories in the
// same category do not get the same picture.

const PALETTES = {
  bank_alert: [
    ["#0B3B3C", "#14706B", "#F2C14E", "#E9F5F1"],
    ["#10284B", "#27558F", "#F4B860", "#EAF1FA"],
    ["#213B2C", "#3F7D58", "#F0C808", "#F0F7EE"],
  ],
  data_breach: [
    ["#3B0D1B", "#8E1C3A", "#FF9F6B", "#FDECE8"],
    ["#1E1B3A", "#4B3F8F", "#FF6B6B", "#EFEDFB"],
    ["#2B1420", "#A23B3B", "#FFD166", "#FFF1E6"],
  ],
  web_security: [
    ["#06302B", "#0E7C66", "#9BE564", "#E6F7F1"],
    ["#0F2C3F", "#1F7A8C", "#FFC857", "#E4F3F6"],
    ["#1B2A41", "#3A6EA5", "#7BE0AD", "#EAF2FA"],
  ],
  settlement: [
    ["#4A2509", "#B0641B", "#FFE0A3", "#FFF5E4"],
    ["#33261D", "#8C5E3C", "#F2CC8F", "#FBF3E9"],
    ["#2D2A4A", "#7A5C99", "#F5C26B", "#F5F0FA"],
  ],
  insurance: [
    ["#211C5A", "#4F46B8", "#FFB86B", "#EEEDFC"],
    ["#0F3057", "#2E7DAF", "#FF8A5B", "#E7F2FA"],
    ["#3A1F4D", "#80529E", "#FFD27D", "#F6EEFA"],
  ],
  saas: [
    ["#12263A", "#33658A", "#F6AE2D", "#E8F1F7"],
    ["#1A1F3D", "#4059AD", "#6BE3D3", "#EAEEFB"],
    ["#1F2933", "#52667A", "#FF9B71", "#EDF1F5"],
  ],
};

function hash(text) {
  let h = 2166136261;
  for (const ch of text) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// Deterministic 0..1 values from the slug
function createRandom(seed) {
  let state = hash(seed) || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function drawPattern(kind, color) {
  let out = "";
  if (kind === 0) {
    for (let x = 40; x < 1200; x += 60) {
      for (let y = 40; y < 675; y += 60) {
        out += `<circle cx="${x}" cy="${y}" r="2.5" fill="${color}"/>`;
      }
    }
  } else if (kind === 1) {
    for (let x = -600; x < 1200; x += 54) {
      out += `<path d="M${x} 675 L${x + 675} 0" stroke="${color}" stroke-width="2"/>`;
    }
  } else {
    for (let r = 120; r < 900; r += 78) {
      out += `<circle cx="600" cy="338" r="${r}" fill="none" stroke="${color}" stroke-width="2"/>`;
    }
  }
  return `<g opacity="0.16">${out}</g>`;
}

// Motifs are drawn around 0,0 in a box of roughly 560 x 440

function drawBank([dark, mid, accent, light], rnd) {
  let columns = "";
  for (let i = 0; i < 4; i++) {
    const x = -176 + i * 98;
    columns += `<rect x="${x}" y="-58" width="58" height="178" fill="${light}"/><rect x="${x + 36}" y="-58" width="22" height="178" fill="${mid}" opacity="0.35"/>`;
  }
  const points = [];
  let y = 90;
  for (let i = 0; i < 6; i++) {
    points.push([-270 + i * 108, Math.round(y)]);
    y -= 26 + rnd() * 34 - (i % 2) * 44 * rnd();
  }
  const [lastX, lastY] = points[points.length - 1];
  return `
    <path d="M-230 -84 L0 -206 L230 -84 Z" fill="${light}"/>
    <path d="M0 -206 L230 -84 L0 -84 Z" fill="${mid}" opacity="0.3"/>
    <circle cx="0" cy="-126" r="24" fill="${accent}"/>
    <rect x="-212" y="-84" width="424" height="26" fill="${accent}"/>
    ${columns}
    <rect x="-212" y="120" width="424" height="28" fill="${light}"/>
    <rect x="-244" y="148" width="488" height="32" fill="${accent}"/>
    <polyline points="${points.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${dark}" stroke-width="26" stroke-linejoin="round" stroke-linecap="round"/>
    <polyline points="${points.map((p) => p.join(",")).join(" ")}" fill="none" stroke="${accent}" stroke-width="12" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${lastX}" cy="${lastY}" r="22" fill="${accent}" stroke="${dark}" stroke-width="8"/>`;
}

function drawBreach([dark, mid, accent, light], rnd) {
  let nodes = "";
  for (let i = 0; i < 8; i++) {
    const angle = (i / 8) * Math.PI * 2 + rnd() * 0.5;
    const x = Math.round(Math.cos(angle) * 290);
    const y = Math.round(Math.sin(angle) * 205);
    const color = rnd() > 0.5 ? accent : light;
    nodes += `<path d="M0 0 L${x} ${y}" stroke="${light}" stroke-width="4" opacity="0.45" stroke-dasharray="12 12"/><circle cx="${x}" cy="${y}" r="${14 + Math.round(rnd() * 14)}" fill="${color}"/>`;
  }
  return `
    ${nodes}
    <path d="M0 -212 L164 -152 V-8 C164 98 92 168 0 212 C-92 168 -164 98 -164 -8 V-152 Z" fill="${light}"/>
    <path d="M0 -212 L164 -152 V-8 C164 98 92 168 0 212 Z" fill="${mid}" opacity="0.28"/>
    <path d="M0 -168 L126 -122 V-8 C126 76 72 130 0 166 C-72 130 -126 76 -126 -8 V-122 Z" fill="${dark}"/>
    <path d="M22 -212 L-26 -96 L30 -40 L-34 44 L24 102 L-8 212" fill="none" stroke="${accent}" stroke-width="16" stroke-linejoin="round"/>
    <circle cx="-62" cy="-30" r="24" fill="${light}"/>
    <path d="M-74 -18 L-82 52 H-42 L-50 -18 Z" fill="${light}"/>`;
}

function drawBrowser([dark, mid, accent, light], rnd) {
  let lines = "";
  for (let i = 0; i < 6; i++) {
    const y = -84 + i * 42;
    const first = 50 + Math.round(rnd() * 70);
    const second = 70 + Math.round(rnd() * 120);
    const indent = -232 + Math.round(rnd() * 2) * 30;
    lines += `<rect x="${indent}" y="${y}" width="${first}" height="16" rx="8" fill="${i % 3 === 1 ? accent : mid}"/><rect x="${indent + first + 16}" y="${y}" width="${second}" height="16" rx="8" fill="${light}" opacity="0.5"/>`;
  }
  return `
    <rect x="-276" y="-196" width="552" height="392" rx="22" fill="${light}"/>
    <path d="M-264 -134 H264 V172 A12 12 0 0 1 252 184 H-252 A12 12 0 0 1 -264 172 Z" fill="${dark}"/>
    <circle cx="-240" cy="-165" r="10" fill="${accent}"/>
    <circle cx="-208" cy="-165" r="10" fill="${mid}"/>
    <circle cx="-176" cy="-165" r="10" fill="${mid}" opacity="0.5"/>
    <rect x="-140" y="-177" width="384" height="24" rx="12" fill="${mid}" opacity="0.25"/>
    ${lines}
    <path d="M106 48 V2 A60 60 0 0 1 226 2 V48" fill="none" stroke="${light}" stroke-width="26"/>
    <rect x="70" y="42" width="192" height="158" rx="22" fill="${accent}"/>
    <circle cx="166" cy="108" r="20" fill="${dark}"/>
    <path d="M156 112 H176 L182 164 H150 Z" fill="${dark}"/>`;
}

function drawScales([dark, mid, accent, light], rnd) {
  const tilt = Math.round((rnd() - 0.5) * 70);
  const pan = (x, y) => `
    <path d="M${x} ${y} L${x - 82} ${y + 150} M${x} ${y} L${x + 82} ${y + 150}" stroke="${light}" stroke-width="7"/>
    <path d="M${x - 98} ${y + 150} H${x + 98} C${x + 84} ${y + 214} ${x - 84} ${y + 214} ${x - 98} ${y + 150} Z" fill="${accent}"/>`;
  let coins = "";
  const count = 2 + Math.round(rnd() * 2);
  for (let i = 0; i < count; i++) {
    coins += `<rect x="158" y="${-110 - tilt + 124 - i * 24}" width="84" height="20" rx="10" fill="${light}"/>`;
  }
  return `
    <rect x="-13" y="-176" width="26" height="350" fill="${light}"/>
    <rect x="-96" y="168" width="192" height="30" rx="8" fill="${accent}"/>
    <rect x="-60" y="144" width="120" height="26" fill="${light}"/>
    <path d="M-200 ${-110 + tilt} L200 ${-110 - tilt}" stroke="${light}" stroke-width="20" stroke-linecap="round"/>
    <circle cx="0" cy="-110" r="28" fill="${accent}" stroke="${dark}" stroke-width="8"/>
    <circle cx="0" cy="-190" r="20" fill="${accent}"/>
    <rect x="-236" y="${-110 + tilt + 68}" width="72" height="84" rx="6" fill="${light}"/>
    <rect x="-222" y="${-110 + tilt + 86}" width="44" height="8" fill="${mid}"/>
    <rect x="-222" y="${-110 + tilt + 104}" width="44" height="8" fill="${mid}"/>
    ${coins}
    ${pan(-200, -110 + tilt)}
    ${pan(200, -110 - tilt)}`;
}

function drawUmbrella([dark, mid, accent, light], rnd) {
  let rain = "";
  for (let i = 0; i < 16; i++) {
    const x = -330 + i * 44;
    const y = -280 + Math.round(rnd() * 90);
    rain += `<path d="M${x} ${y} l-10 34" stroke="${light}" stroke-width="7" stroke-linecap="round" opacity="0.5"/>`;
  }
  return `
    ${rain}
    <path d="M-270 -10 A270 206 0 0 1 270 -10 Q225 -54 180 -10 Q135 -54 90 -10 Q45 -54 0 -10 Q-45 -54 -90 -10 Q-135 -54 -180 -10 Q-225 -54 -270 -10 Z" fill="${accent}"/>
    <path d="M-90 -10 Q-76 -150 0 -216 Q76 -150 90 -10 Q45 -54 0 -10 Q-45 -54 -90 -10 Z" fill="${light}"/>
    <rect x="-7" y="-244" width="14" height="36" rx="7" fill="${light}"/>
    <path d="M0 -24 V176 A30 30 0 0 0 60 176" fill="none" stroke="${light}" stroke-width="14" stroke-linecap="round"/>
    <path d="M-222 96 L-128 22 L-34 96 Z" fill="${accent}"/>
    <rect x="-200" y="96" width="144" height="110" fill="${light}"/>
    <rect x="-146" y="134" width="38" height="72" fill="${mid}"/>
    <rect x="-184" y="116" width="28" height="28" fill="${mid}"/>
    <path d="M96 152 L122 102 H206 L236 152 Z" fill="${mid}"/>
    <rect x="76" y="146" width="186" height="42" rx="14" fill="${light}"/>
    <circle cx="116" cy="190" r="20" fill="${dark}" stroke="${accent}" stroke-width="8"/>
    <circle cx="222" cy="190" r="20" fill="${dark}" stroke="${accent}" stroke-width="8"/>`;
}

function drawCloud([dark, mid, accent, light], rnd) {
  let racks = "";
  for (let i = 0; i < 3; i++) {
    const x = -220 + i * 160;
    racks += `<path d="M${x + 60} 92 V30" stroke="${accent}" stroke-width="9" stroke-dasharray="14 10"/>`;
    for (let j = 0; j < 2; j++) {
      const y = 92 + j * 62;
      racks += `<rect x="${x}" y="${y}" width="120" height="52" rx="9" fill="${light}"/><circle cx="${x + 24}" cy="${y + 26}" r="8" fill="${rnd() > 0.35 ? mid : accent}"/><rect x="${x + 46}" y="${y + 21}" width="${30 + Math.round(rnd() * 28)}" height="10" rx="5" fill="${dark}" opacity="0.45"/>`;
    }
  }
  return `
    ${racks}
    <path d="M-170 40 A82 82 0 0 1 -158 -122 A122 122 0 0 1 72 -158 A98 98 0 0 1 206 -62 A54 54 0 0 1 188 40 Z" fill="${light}"/>
    <path d="M72 -158 A98 98 0 0 1 206 -62 A54 54 0 0 1 188 40 H40 Z" fill="${mid}" opacity="0.25"/>
    <path d="M22 -126 L-52 -30 H2 L-20 34 L62 -62 H8 Z" fill="${accent}"/>`;
}

const MOTIFS = {
  bank_alert: drawBank,
  data_breach: drawBreach,
  web_security: drawBrowser,
  settlement: drawScales,
  insurance: drawUmbrella,
  saas: drawCloud,
};

export function buildCoverArt({ category, seed }) {
  const key = MOTIFS[category] ? category : "bank_alert";
  const rnd = createRandom(`${key}:${seed}`);
  for (let i = 0; i < 4; i++) rnd();

  const palette = PALETTES[key][Math.floor(rnd() * 3)];
  const [dark, mid, accent, light] = palette;
  const pattern = drawPattern(Math.floor(rnd() * 3), light);
  const offsetX = [-110, 0, 110][Math.floor(rnd() * 3)];
  const haloX = 600 + offsetX;
  const sun = { x: rnd() > 0.5 ? 120 : 1080, y: 60 + Math.round(rnd() * 120) };

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="675" viewBox="0 0 1200 675">
    <defs><linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${mid}"/><stop offset="1" stop-color="${dark}"/></linearGradient></defs>
    <rect width="1200" height="675" fill="url(#bg)"/>
    ${pattern}
    <circle cx="${sun.x}" cy="${sun.y}" r="${150 + Math.round(rnd() * 90)}" fill="${accent}" opacity="0.2"/>
    <circle cx="${haloX}" cy="322" r="292" fill="${dark}" opacity="0.55"/>
    <g transform="translate(${haloX} 322)">${MOTIFS[key](palette, rnd)}</g>
  </svg>`;
}
