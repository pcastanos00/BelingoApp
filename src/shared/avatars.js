// Flat illustrated animal avatars, drawn as inline SVG so they work offline and scale to any size.
const eye = (x, y, r = 4.6) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#1d2433"/><circle cx="${x + r * 0.35}" cy="${y - r * 0.4}" r="${r * 0.35}" fill="#fff"/>`;
const eyes = (y = 52, dx = 12, r) => eye(50 - dx, y, r) + eye(50 + dx, y, r);
const cheeks = (y = 62, dx = 20, c = '#ff8fa3') => `<ellipse cx="${50 - dx}" cy="${y}" rx="5.5" ry="3.6" fill="${c}" opacity=".55"/><ellipse cx="${50 + dx}" cy="${y}" rx="5.5" ry="3.6" fill="${c}" opacity=".55"/>`;
const smile = (y = 66, w = 6) => `<path d="M${50 - w} ${y}q${w} ${w * 0.8} ${w * 2} 0" fill="none" stroke="#1d2433" stroke-width="2.4" stroke-linecap="round"/>`;

const DRAW = {
  gato: () => `
    <path d="M20 48 26 14 46 32Z" fill="#e8913f"/><path d="M80 48 74 14 54 32Z" fill="#e8913f"/>
    <path d="M25 40 28 22 39 32Z" fill="#ffb8c2"/><path d="M75 40 72 22 61 32Z" fill="#ffb8c2"/>
    <ellipse cx="50" cy="58" rx="32" ry="27" fill="#f2a65a"/>
    <path d="M44 33q6 6 12 0M47 37q3 4 6 0" stroke="#d27b2d" stroke-width="2.4" fill="none" stroke-linecap="round"/>
    <ellipse cx="44" cy="68" rx="8" ry="6" fill="#fff5e8"/><ellipse cx="56" cy="68" rx="8" ry="6" fill="#fff5e8"/>
    ${eyes(54)}<path d="M46.5 63h7l-3.5 4z" fill="#ff7a8a"/>
    <path d="M30 64h-12M30 69l-11 3M70 64h12M70 69l11 3" stroke="#8a5a2b" stroke-width="1.6" stroke-linecap="round"/>`,
  perro: () => `
    <ellipse cx="50" cy="56" rx="29" ry="28" fill="#c9905b"/>
    <ellipse cx="22" cy="54" rx="10" ry="20" fill="#7a4e2d" transform="rotate(18 22 54)"/>
    <ellipse cx="78" cy="54" rx="10" ry="20" fill="#7a4e2d" transform="rotate(-18 78 54)"/>
    <ellipse cx="62" cy="44" rx="9" ry="8" fill="#a8703f"/>
    <ellipse cx="50" cy="68" rx="15" ry="12" fill="#f3dcc0"/>
    ${eyes(50, 11)}<ellipse cx="50" cy="62" rx="6" ry="4.4" fill="#1d2433"/>
    <path d="M50 66v4M44 71q6 5 12 0" stroke="#1d2433" stroke-width="2.2" fill="none" stroke-linecap="round"/>
    <path d="M47 74q3 8 6 0" fill="#ff7a8a"/>`,
  zorro: () => `
    <path d="M18 30 34 50 26 58Z" fill="#c4561a"/><path d="M82 30 66 50 74 58Z" fill="#c4561a"/>
    <path d="M18 30 40 44 30 56Z" fill="#f07b2c"/><path d="M82 30 60 44 70 56Z" fill="#f07b2c"/>
    <path d="M16 44Q50 20 84 44 72 76 50 84 28 76 16 44Z" fill="#f07b2c"/>
    <path d="M16 44Q30 58 50 84 28 76 16 44ZM84 44Q70 58 50 84 72 76 84 44Z" fill="#fff4e6"/>
    ${eyes(52, 12, 4.2)}<ellipse cx="50" cy="74" rx="5" ry="3.6" fill="#1d2433"/>`,
  oso: () => `
    <circle cx="26" cy="32" r="11" fill="#8b5e3c"/><circle cx="74" cy="32" r="11" fill="#8b5e3c"/>
    <circle cx="26" cy="32" r="5.5" fill="#d9a77c"/><circle cx="74" cy="32" r="5.5" fill="#d9a77c"/>
    <circle cx="50" cy="56" r="30" fill="#a87548"/>
    <ellipse cx="50" cy="67" rx="13" ry="10" fill="#e8c39e"/>
    ${eyes(51, 11)}<ellipse cx="50" cy="62.5" rx="5.4" ry="3.8" fill="#1d2433"/>${smile(68, 4)}`,
  conejo: () => `
    <ellipse cx="38" cy="24" rx="8" ry="22" fill="#eae6f2"/><ellipse cx="62" cy="24" rx="8" ry="22" fill="#eae6f2"/>
    <ellipse cx="38" cy="25" rx="3.6" ry="15" fill="#ffb8c8"/><ellipse cx="62" cy="25" rx="3.6" ry="15" fill="#ffb8c8"/>
    <ellipse cx="50" cy="60" rx="28" ry="25" fill="#f6f3fa"/>
    ${eyes(56, 11)}${cheeks(66, 19)}<path d="M46.5 64h7l-3.5 3.5z" fill="#ff7a8a"/>
    <path d="M50 67.5v3" stroke="#1d2433" stroke-width="2"/><rect x="46.5" y="71" width="7" height="6" rx="1.5" fill="#fff" stroke="#d8d2e2"/>`,
  panda: () => `
    <circle cx="27" cy="31" r="10" fill="#22262e"/><circle cx="73" cy="31" r="10" fill="#22262e"/>
    <ellipse cx="50" cy="56" rx="31" ry="28" fill="#fbfbfb"/>
    <ellipse cx="38" cy="54" rx="8" ry="10" fill="#22262e" transform="rotate(-25 38 54)"/>
    <ellipse cx="62" cy="54" rx="8" ry="10" fill="#22262e" transform="rotate(25 62 54)"/>
    <circle cx="39" cy="53" r="3.2" fill="#fff"/><circle cx="61" cy="53" r="3.2" fill="#fff"/>
    <ellipse cx="50" cy="66" rx="5" ry="3.6" fill="#22262e"/>${smile(70, 4)}${cheeks(66, 22)}`,
  buho: () => `
    <path d="M22 26 34 38 24 44Z" fill="#6e4f36"/><path d="M78 26 66 38 76 44Z" fill="#6e4f36"/>
    <ellipse cx="50" cy="58" rx="30" ry="29" fill="#8d6748"/>
    <ellipse cx="50" cy="70" rx="17" ry="13" fill="#d8b892"/>
    <circle cx="38" cy="50" r="12" fill="#fff8ea"/><circle cx="62" cy="50" r="12" fill="#fff8ea"/>
    ${eye(38, 50, 6)}${eye(62, 50, 6)}<path d="M45 58h10l-5 8z" fill="#f2a23a"/>
    <path d="M43 74q3 3 6 0M51 74q3 3 6 0M47 79q3 3 6 0" stroke="#a8825d" stroke-width="1.8" fill="none"/>`,
  rana: () => `
    <circle cx="34" cy="36" r="12" fill="#5fb63f"/><circle cx="66" cy="36" r="12" fill="#5fb63f"/>
    <ellipse cx="50" cy="60" rx="34" ry="24" fill="#6cc24a"/>
    <circle cx="34" cy="35" r="7.5" fill="#fff"/><circle cx="66" cy="35" r="7.5" fill="#fff"/>
    ${eye(34, 36, 4.2)}${eye(66, 36, 4.2)}${cheeks(64, 22, '#ff9aa8')}
    <path d="M32 64q18 16 36 0" fill="none" stroke="#2f6b22" stroke-width="2.8" stroke-linecap="round"/>
    <circle cx="46" cy="54" r="1.4" fill="#2f6b22"/><circle cx="54" cy="54" r="1.4" fill="#2f6b22"/>`,
  leon: () => `
    ${Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2;
      return `<circle cx="${(50 + Math.cos(a) * 30).toFixed(1)}" cy="${(55 + Math.sin(a) * 29).toFixed(1)}" r="11" fill="${i % 2 ? '#c96f1e' : '#d9822b'}"/>`;
    }).join('')}
    <circle cx="50" cy="55" r="27" fill="#d9822b"/>
    <circle cx="33" cy="36" r="6" fill="#f7c873"/><circle cx="67" cy="36" r="6" fill="#f7c873"/>
    <circle cx="50" cy="57" r="22" fill="#f7c873"/>
    ${eyes(52, 9, 4)}<path d="M45 61h10l-5 5z" fill="#7a4a22"/>
    <path d="M50 66v3M44 70q6 4 12 0" stroke="#7a4a22" stroke-width="2.2" fill="none" stroke-linecap="round"/>`,
  pinguino: () => `
    <ellipse cx="50" cy="58" rx="31" ry="30" fill="#24324a"/>
    <path d="M50 40Q32 30 27 50 26 72 50 82 74 72 73 50 68 30 50 40Z" fill="#fff"/>
    ${eyes(54, 10)}<path d="M44 62h12l-6 7z" fill="#f59a2c"/>${cheeks(65, 17)}`,
  cerdito: () => `
    <path d="M22 40 28 16 44 34Z" fill="#f08aa0"/><path d="M78 40 72 16 56 34Z" fill="#f08aa0"/>
    <ellipse cx="50" cy="57" rx="31" ry="28" fill="#f7a8b8"/>
    ${eyes(50, 12)}
    <ellipse cx="50" cy="66" rx="12" ry="9" fill="#f08aa0"/>
    <ellipse cx="45.5" cy="66" rx="2.6" ry="3.4" fill="#b0485f"/><ellipse cx="54.5" cy="66" rx="2.6" ry="3.4" fill="#b0485f"/>`,
  pollito: () => `
    <path d="M46 24q4-12 8 0q6-8 6 4" fill="#ffc21a"/>
    <circle cx="50" cy="56" r="31" fill="#ffd54a"/>
    ${eyes(52, 11)}${cheeks(62, 20)}<path d="M43 60l7-5 7 5-7 5z" fill="#f28a1d"/>`,
};

export const AVATARS = [
  { id: 'gato', name: 'Gato', bg: '#ffe3a3' },
  { id: 'perro', name: 'Perro', bg: '#cde7ff' },
  { id: 'zorro', name: 'Zorro', bg: '#d8f3e6' },
  { id: 'oso', name: 'Oso', bg: '#fce1d4' },
  { id: 'conejo', name: 'Conejo', bg: '#e6e0ff' },
  { id: 'panda', name: 'Panda', bg: '#dff5d8' },
  { id: 'buho', name: 'Búho', bg: '#ffe8c2' },
  { id: 'rana', name: 'Rana', bg: '#fff3b0' },
  { id: 'leon', name: 'León', bg: '#ffe0e6' },
  { id: 'pinguino', name: 'Pingüino', bg: '#d6f1ff' },
  { id: 'cerdito', name: 'Cerdito', bg: '#e3f6f5' },
  { id: 'pollito', name: 'Pollito', bg: '#e8f0ff' },
];
export const AVATAR_IDS = AVATARS.map((a) => a.id);

export function avatarSvg(id) {
  const a = AVATARS.find((x) => x.id === id) || AVATARS[0];
  return `<svg class="avatar-svg" viewBox="0 0 100 100" role="img" aria-label="${a.name}"><circle cx="50" cy="50" r="50" fill="${a.bg}"/><g>${DRAW[a.id]()}</g></svg>`;
}
