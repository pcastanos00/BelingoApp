const DECADE_COLORS = [
  '#FFC93C', // 1–9 amarillo
  '#2F7BFF', // 10–19 azul
  '#EF4444', // 20–29 rojo
  '#1FBF8F', // 30–39 verde
  '#FF8A2A', // 40–49 naranja
  '#8B5CF6', // 50–59 violeta
  '#14C3C9', // 60–69 turquesa
  '#F0609E', // 70–79 rosa
  '#5DB8F0', // 80–89 azul celeste
];
const GOLD = '#E8B430';

export function ballColor(n) {
  if (n === 90) return GOLD;
  return DECADE_COLORS[Math.floor(n / 10)];
}

export function needsUnderline(n) {
  return n === 6 || n === 9;
}
