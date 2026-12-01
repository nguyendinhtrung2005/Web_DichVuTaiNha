"use client"
import { useEffect, useId, useRef, useState } from "react"
import { createGoogleBranchMap, loadGoogleMaps, onGoogleMapsAuthFailure, type GoogleMapsConfig, type GoogleMapPoint, type GoogleMapBoundary } from "@/lib/google-maps"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"

/** Read-only, on-demand branch geometry. No device location or customer address is sent. */
export function GoogleBranchMap({ config, point, boundary, name, address }: { config: GoogleMapsConfig; point: GoogleMapPoint | null; boundary: GoogleMapBoundary | null; name: string; address: string | null }) {
  const [open, setOpen] = useState(false), [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle"), [retry, setRetry] = useState(0)
  const node = useRef<HTMLDivElement>(null), instructions = useId(), geometry = JSON.stringify(boundary)
  useEffect(() => {
    if (!open || !node.current || (!point && !boundary)) return
    let disposed = false, failed = false, destroy: (() => void) | undefined
    const target = node.current
    const fail = () => { if (!disposed) { failed = true; setState("error") } }
    setState("loading")
    const unsubscribe = onGoogleMapsAuthFailure(fail), timer = window.setTimeout(fail, 20000)
    void loadGoogleMaps(config).then(sdk => {
      if (disposed || failed) return
      destroy = createGoogleBranchMap(sdk, target, point, JSON.parse(geometry), config.maxZoom, () => { if (!disposed && !failed) { window.clearTimeout(timer); setState("ready") } })
    }).catch(fail)
    return () => { disposed = true; window.clearTimeout(timer); unsubscribe(); destroy?.() }
  }, [open, config.browserKey, config.maxZoom, point?.lat, point?.lng, geometry, retry])
  return <Card className="staff-branch-map" data-staff-map={state} data-map-provider="google"><CardContent>
    <h2>Bản đồ khu vực phục vụ</h2>
    <p className="break-words">{name}{address ? ` · ${address}` : ""}</p>
    {!point && !boundary ? <p>Chưa có tọa độ hoặc ranh giới chi nhánh để hiển thị.</p> : <>
      <p>Google Maps · Không yêu cầu vị trí thiết bị của bạn.</p>
      {!open ? <Button variant="outline" onClick={() => setOpen(true)}>Mở bản đồ</Button> : <>
        <p id={instructions}>Dùng Tab để chọn bản đồ và các nút thu phóng. Địa chỉ chi nhánh luôn hiển thị phía trên.</p>
        <div ref={node} className="staff-branch-map-canvas" role="region" aria-label="Bản đồ chi nhánh Google Maps" aria-describedby={instructions} aria-busy={state === "loading"} tabIndex={0} />
        {state === "loading" && <p role="status">Đang tải bản đồ...</p>}
        {state === "ready" && <p role="status">Đã tải bản đồ chi nhánh.</p>}
        {state === "error" && <div role="alert"><p>Chưa thể tải bản đồ. Kiểm tra kết nối hoặc liên hệ quản trị viên để kiểm tra quyền truy cập bản đồ.</p><Button variant="outline" onClick={() => setRetry(n => n + 1)}>Thử tải bản đồ lại</Button></div>}
      </>}
    </>}
    <p className="staff-areas-muted">{boundary ? "Ranh giới theo thông tin chi nhánh cung cấp." : "Chưa có ranh giới vùng phục vụ để hiển thị."}</p>
  </CardContent></Card>
}
