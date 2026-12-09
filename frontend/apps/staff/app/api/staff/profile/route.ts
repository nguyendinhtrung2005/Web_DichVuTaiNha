import { handleStaffProfile } from "../../../../lib/server/profile-http.mjs"

export const runtime = "nodejs"
export const dynamic = "force-dynamic"

export function GET(request: Request) {
  return handleStaffProfile(request)
}
