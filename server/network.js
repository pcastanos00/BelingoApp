import { networkInterfaces } from 'node:os';

const PRIVATE = [/^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./];
const VIRTUAL = /docker|vbox|virtual|vmnet|veth|br-|utun|awdl|llw|bridge|tailscale|zt/i;

/** IPv4 LAN addresses, best candidates first (private ranges on physical interfaces). */
export function lanAddresses() {
  const list = [];
  for (const [name, addrs] of Object.entries(networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family !== 'IPv4' && a.family !== 4) continue;
      if (a.internal || a.address.startsWith('169.254.')) continue;
      const score = (PRIVATE.some((r) => r.test(a.address)) ? 0 : 2) + (VIRTUAL.test(name) ? 1 : 0)
        + (a.address.startsWith('192.168.') ? 0 : 0.5);
      list.push({ name, address: a.address, score });
    }
  }
  return list.sort((x, y) => x.score - y.score).map(({ name, address }) => ({ name, address }));
}
