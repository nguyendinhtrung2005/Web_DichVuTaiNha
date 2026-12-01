"use client"
import { StaffBranchMap } from "./staff-branch-map"
import { GoogleBranchMap } from "../shared/google-branch-map"
import { branchPoint, servicePolygon, type StaffMapsConfig } from "./staff-maps-model"

export function StaffMapProvider(props: { config?: StaffMapsConfig | null; latitude: string | null; longitude: string | null; serviceArea: unknown; branchName: string | null; branchAddress?: string | null }) {
  const config = props.config
  if (config && "provider" in config && config.provider === "google") return <GoogleBranchMap config={config} point={branchPoint(props.latitude, props.longitude)} boundary={servicePolygon(props.serviceArea)} name={props.branchName || "Chi nhánh được phân công"} address={props.branchAddress || null} />
  return <StaffBranchMap {...props} config={config && "tileUrl" in config ? config : null} />
}
