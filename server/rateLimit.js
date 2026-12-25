export function createSocketRateLimiter({ limit = 100, intervalMs = 10_000 } = {}) {
  return (socket) => {
    socket.data.rate = { start: Date.now(), count: 0 };
    return () => {
      const now = Date.now();
      const rate = socket.data.rate;
      if (now - rate.start >= intervalMs) {
        rate.start = now;
        rate.count = 0;
      }
      rate.count += 1;
      return rate.count <= limit;
    };
  };
}
