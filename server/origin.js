function cleanOrigin(value) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function publicOrigin(req, configured = process.env.PUBLIC_ORIGIN) {
  const explicit = cleanOrigin(configured);
  if (explicit) return explicit;
  const host = req.get('host');
  if (!host || /[/?#]/.test(host)) return null;
  const dynamic = cleanOrigin(`${req.protocol}://${host}`);
  if (!dynamic || !/^https:/.test(dynamic)) return null;
  return dynamic;
}

export function isLoopbackHost(hostname) {
  return !hostname || hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
}
