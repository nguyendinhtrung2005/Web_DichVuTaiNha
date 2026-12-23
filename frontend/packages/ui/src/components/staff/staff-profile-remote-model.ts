export type StaffProfile = {
  fullName: string
  phone: string
  employee: { status: string; verificationStatus: string; experienceYears: number; responseRate: string }
  branch: { id: string; name: string; addressText: string }
  skills: { name: string; level: string }[]
  certificates: { skillName: string; issuedAt: string; expiresAt: string | null; verificationStatus: string }[]
}

export class StaffProfileRequestError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = "StaffProfileRequestError" }
}

function isProfile(value: unknown): value is { data: StaffProfile; timezone: "Asia/Ho_Chi_Minh" } {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false
  const payload = value as Record<string, unknown>, data = payload.data
  if (payload.timezone !== "Asia/Ho_Chi_Minh" || !data || typeof data !== "object" || Array.isArray(data)) return false
  const profile = data as Record<string, unknown>, employee = profile.employee, branch = profile.branch
  if (typeof profile.fullName !== "string" || typeof profile.phone !== "string" || !employee || typeof employee !== "object"
    || !branch || typeof branch !== "object" || !Array.isArray(profile.skills) || !Array.isArray(profile.certificates)) return false
  const employeeData = employee as Record<string, unknown>, branchData = branch as Record<string, unknown>
  return typeof employeeData.status === "string" && typeof employeeData.verificationStatus === "string"
    && Number.isSafeInteger(employeeData.experienceYears) && Number(employeeData.experienceYears) >= 0
    && typeof employeeData.responseRate === "string" && /^\d+(?:\.\d{1,2})?$/.test(employeeData.responseRate)
    && Number(employeeData.responseRate) <= 100
    && typeof branchData.id === "string" && typeof branchData.name === "string" && typeof branchData.addressText === "string"
    && profile.skills.every(item => !!item && typeof item === "object" && typeof (item as Record<string, unknown>).name === "string" && typeof (item as Record<string, unknown>).level === "string")
    && profile.certificates.every(item => !!item && typeof item === "object" && typeof (item as Record<string, unknown>).skillName === "string"
      && typeof (item as Record<string, unknown>).issuedAt === "string" && ((item as Record<string, unknown>).expiresAt === null || typeof (item as Record<string, unknown>).expiresAt === "string")
      && typeof (item as Record<string, unknown>).verificationStatus === "string")
}

export async function readStaffProfile(accountId: string, signal: AbortSignal, fetchImpl: typeof fetch = fetch): Promise<StaffProfile> {
  const response = await fetchImpl("/api/staff/profile", {
    method: "GET", credentials: "same-origin", cache: "no-store", redirect: "error", signal,
    headers: { Accept: "application/json", "X-Staff-Account-Id": accountId },
  })
  if (!response.ok) {
    await response.body?.cancel()
    throw new StaffProfileRequestError(response.status, "Không thể tải hồ sơ nhân viên.")
  }
  if (response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    await response.body?.cancel()
    throw new StaffProfileRequestError(502, "Dữ liệu hồ sơ trả về không hợp lệ.")
  }
  let payload: unknown
  try { payload = await response.json() } catch { throw new StaffProfileRequestError(502, "Dữ liệu hồ sơ trả về không hợp lệ.") }
  if (!isProfile(payload)) throw new StaffProfileRequestError(502, "Dữ liệu hồ sơ trả về không hợp lệ.")
  return payload.data
}

export function staffProfileErrorMessage(error: unknown): string {
  if (error instanceof StaffProfileRequestError && error.status === 404) return "Tài khoản này chưa có hồ sơ nhân viên liên kết. Vui lòng liên hệ người quản lý để kiểm tra."
  if (error instanceof StaffProfileRequestError && error.status === 403) return "Hồ sơ chưa được xác minh hoặc tài khoản không còn quyền truy cập."
  if (error instanceof StaffProfileRequestError && error.status === 401) return "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
  if (error instanceof StaffProfileRequestError && error.status === 409) return "Tài khoản đăng nhập đã thay đổi. Vui lòng tải lại trang."
  return error instanceof StaffProfileRequestError ? error.message : "Chưa thể tải hồ sơ nhân viên. Vui lòng thử lại."
}
