/** Maps JavaScript only. No Places, geocoding, routes, GPS or financial requests. */
export type GoogleMapsConfig = { provider: "google"; browserKey: string; maxZoom: number; language: string; region: string }
export type GoogleMapPoint = { lat: number; lng: number }
export type GoogleMapBoundary = { type: "Polygon"; coordinates: number[][][] } | { type: "MultiPolygon"; coordinates: number[][][][] }
type Feature = { type: "Feature"; properties: Record<string, never>; geometry: object }
type Listener = { remove(): void }
type MapInstance = { data: { addGeoJson(value: object): unknown; setStyle(value: object): void; forEach(fn: (feature: unknown) => void): void; remove(feature: unknown): void; setMap(value: null): void }; fitBounds(bounds: unknown, padding: number): void; unbindAll(): void }
export type GoogleMapsSdk = { Map: new (node: HTMLElement, options: object) => MapInstance; LatLngBounds: new () => { extend(point: GoogleMapPoint): void }; event: { addListenerOnce(map: MapInstance, name: string, fn: () => void): Listener; clearInstanceListeners(value: unknown): void } }
type Host = { google?: { maps?: GoogleMapsSdk }; gm_authFailure?: () => void; [key: string]: unknown }
const unavailable = (code: string) => new Error(code)

/** Injectable browser boundary for no-network tests; runtime uses the real DOM only after user action. */
export function createGoogleMapsLoader(host: Host, document: Document, schedule = setTimeout, cancel = clearTimeout) {
  let pending: Promise<GoogleMapsSdk> | null = null, activeKey: string | null = null, authFailed = false, serial = 0
  const subscribers = new Set<() => void>()
  return {
    subscribe(fn: () => void) { subscribers.add(fn); return () => { subscribers.delete(fn) } },
    load(config: GoogleMapsConfig): Promise<GoogleMapsSdk> {
      if (!config || config.provider !== "google" || !/^[A-Za-z0-9_-]{20,256}$/.test(config.browserKey)) return Promise.reject(unavailable("GOOGLE_MAPS_NOT_CONFIGURED"))
      if (authFailed) return Promise.reject(unavailable("GOOGLE_MAPS_AUTH_FAILED"))
      if (activeKey && activeKey !== config.browserKey) return Promise.reject(unavailable("GOOGLE_MAPS_CONFIG_CONFLICT"))
      if (pending) return pending
      // An SDK owned by another integration cannot silently supply this configuration.
      if (host.google?.maps || document.querySelector('script[src^="https://maps.googleapis.com/maps/api/js"]')) return Promise.reject(unavailable("GOOGLE_MAPS_EXTERNAL_SDK"))
      activeKey = config.browserKey
      const callback = "__cleanhomeGoogleMaps" + ++serial, previousAuth = host.gm_authFailure
      const script = document.createElement("script")
      const url = new URL("https://maps.googleapis.com/maps/api/js")
      for (const [key, value] of Object.entries({ key: config.browserKey, v: "quarterly", loading: "async", callback, language: "vi", region: "VN" })) url.searchParams.set(key, value)
      script.src = url.href; script.async = true; script.referrerPolicy = "strict-origin-when-cross-origin"
      script.nonce = document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce || ""
      let resolveLoad!: (sdk: GoogleMapsSdk) => void, rejectLoad!: (error: Error) => void
      const request = new Promise<GoogleMapsSdk>((resolve, reject) => { resolveLoad = resolve; rejectLoad = reject })
      pending = request
      let finished = false
      const cleanupCallback = () => { host[callback] = () => {} }
      const fail = (code: string) => {
        if (finished) return
        finished = true; cancel(timer); cleanupCallback(); script.remove()
        pending = null; activeKey = null
        if (!authFailed) host.gm_authFailure = previousAuth
        rejectLoad(unavailable(code))
      }
      const timer = schedule(() => fail("GOOGLE_MAPS_TIMEOUT"), 15000)
      host.gm_authFailure = () => {
        authFailed = true
        fail("GOOGLE_MAPS_AUTH_FAILED")
        for (const fn of subscribers) { try { fn() } catch {} }
        try { previousAuth?.() } catch {}
      }
      host[callback] = () => {
        if (finished) return
        const sdk = host.google?.maps
        if (!sdk?.Map || !sdk?.LatLngBounds || !sdk?.event) { fail("GOOGLE_MAPS_INVALID_SDK"); return }
        finished = true; cancel(timer); cleanupCallback(); resolveLoad(sdk)
      }
      script.onerror = () => fail("GOOGLE_MAPS_NETWORK_ERROR")
      try { document.head.append(script) } catch { fail("GOOGLE_MAPS_NETWORK_ERROR") }
      return request
    },
  }
}
let browserLoader: ReturnType<typeof createGoogleMapsLoader> | null = null
function loader() {
  if (typeof window === "undefined" || typeof document === "undefined") throw unavailable("GOOGLE_MAPS_BROWSER_REQUIRED")
  return browserLoader ??= createGoogleMapsLoader(window as unknown as Host, document)
}
export function loadGoogleMaps(config: GoogleMapsConfig) { try { return loader().load(config) } catch { return Promise.reject(unavailable("GOOGLE_MAPS_BROWSER_REQUIRED")) } }
export function onGoogleMapsAuthFailure(fn: () => void) { return loader().subscribe(fn) }

/** Reuse the existing validated branch point/servicePolygon result. Never forward Feature properties. */
export function googleBranchFeatures(point: GoogleMapPoint | null, boundary: GoogleMapBoundary | null) {
  const features: Feature[] = [], points: GoogleMapPoint[] = []
  const add = (lat: number, lng: number) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || points.length >= 5001) throw unavailable("GOOGLE_MAPS_INVALID_GEOMETRY")
    points.push({ lat, lng })
  }
  if (point) { add(point.lat, point.lng); features.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: [point.lng, point.lat] } }) }
  if (boundary) {
    const polygons = boundary.type === "Polygon" ? [boundary.coordinates] : boundary.type === "MultiPolygon" ? boundary.coordinates : []
    if (!polygons.length || polygons.length > 8) throw unavailable("GOOGLE_MAPS_INVALID_GEOMETRY")
    for (const polygon of polygons) {
      if (!Array.isArray(polygon) || !polygon.length || polygon.length > 20) throw unavailable("GOOGLE_MAPS_INVALID_GEOMETRY")
      for (const ring of polygon) {
        if (!Array.isArray(ring) || ring.length < 4 || ring.length > 1000 || new Set(ring.slice(0, -1).map(p => String(p))).size < 3) throw unavailable("GOOGLE_MAPS_INVALID_GEOMETRY")
        for (const pair of ring) { if (!Array.isArray(pair) || pair.length !== 2) throw unavailable("GOOGLE_MAPS_INVALID_GEOMETRY"); add(pair[1], pair[0]) }
        if (ring[0][0] !== ring[ring.length - 1][0] || ring[0][1] !== ring[ring.length - 1][1]) throw unavailable("GOOGLE_MAPS_INVALID_GEOMETRY")
      }
    }
    features.push({ type: "Feature", properties: {}, geometry: { type: boundary.type, coordinates: JSON.parse(JSON.stringify(boundary.coordinates)) } })
  }
  if (!points.length) throw unavailable("GOOGLE_MAPS_GEOMETRY_REQUIRED")
  return { geoJson: { type: "FeatureCollection", features }, points }
}
export function createGoogleBranchMap(sdk: GoogleMapsSdk, node: HTMLElement, point: GoogleMapPoint | null, boundary: GoogleMapBoundary | null, maxZoom: number, ready: () => void) {
  const data = googleBranchFeatures(point, boundary)
  const map = new sdk.Map(node, { center: data.points[0], zoom: 13, maxZoom, mapTypeControl: false, streetViewControl: false, clickableIcons: false, keyboardShortcuts: true, gestureHandling: "cooperative" })
  const idle = sdk.event.addListenerOnce(map, "idle", ready)
  let removed = false
  const dispose = () => { if (removed) return; removed = true; idle.remove(); sdk.event.clearInstanceListeners(map); sdk.event.clearInstanceListeners(map.data); map.data.forEach(feature => map.data.remove(feature)); map.data.setMap(null); map.unbindAll(); node.replaceChildren() }
  try {
    map.data.addGeoJson(data.geoJson)
    map.data.setStyle({ clickable: false, strokeColor: "#2563eb", strokeWeight: 2, fillColor: "#2563eb", fillOpacity: 0.12 })
    if (boundary) { const bounds = new sdk.LatLngBounds(); for (const p of data.points) bounds.extend(p); map.fitBounds(bounds, 24) }
    return dispose
  } catch { dispose(); throw unavailable("GOOGLE_MAPS_RENDER_FAILED") }
}
