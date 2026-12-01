/**
 * Public browser SDK configuration, not a server credential. OFF unless explicitly approved.
 * @returns {{provider: "google", browserKey: string, maxZoom: number, language: string, region: string} | null}
 */
export function googleMapsBrowserConfig(env = process.env) {
  if (env.GOOGLE_MAPS_ENABLED !== 'true') return null
  const browserKey = env.GOOGLE_MAPS_BROWSER_API_KEY
  if (typeof browserKey !== 'string' || !/^[A-Za-z0-9_-]{20,256}$/.test(browserKey)) return null
  return { provider: 'google', browserKey, maxZoom: 19, language: 'vi', region: 'VN' }
}
