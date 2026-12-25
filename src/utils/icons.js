import {
  Play, Pause, Volume2, VolumeX, Settings, Maximize, Minimize, RotateCcw, History, Trophy, Rows3,
  Printer, FileDown, X, Plus, House, Repeat, Check, CircleAlert, LayoutGrid, Timer, ArrowLeft, Search, Hand,
} from 'lucide';

const NODES = {
  play: Play, pause: Pause, volume: Volume2, mute: VolumeX, settings: Settings, maximize: Maximize,
  minimize: Minimize, restart: RotateCcw, history: History, trophy: Trophy, line: Rows3, printer: Printer,
  pdf: FileDown, close: X, plus: Plus, home: House, repeat: Repeat, check: Check, alert: CircleAlert,
  grid: LayoutGrid, timer: Timer, back: ArrowLeft, search: Search, hand: Hand,
};

export function icon(name, size = 20) {
  const node = NODES[name];
  if (!node) return '';
  const children = node.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return `<svg class="icon" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${children}</svg>`;
}
