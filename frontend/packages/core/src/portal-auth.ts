"use client"

import { ApiError, apiRequest } from "./api-client"
import type { Role, User } from "./types"

export type PortalAuthState = {
  status: "loading" | "ready" | "unavailable"
  role: "staff" | "admin" | null
  user: User | null
  error?: string
}

let state: PortalAuthState = { status: "loading", role: null, user: null }
const serverState: PortalAuthState = { status: "loading", role: null, user: null }
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((listener) => listener())

export const portalAuthSnapshot = () => state
export const portalAuthServerSnapshot = () => serverState
export const subscribePortalAuth = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

function isPortalRole(role: Role): role is "staff" | "admin" {
  return role === "staff" || role === "admin"
}

function validatePortalUser(value: unknown, role: "staff" | "admin"): User {
  if (!value || typeof value !== "object") throw new ApiError("API trả thông tin tài khoản không hợp lệ.", 502, "INVALID_RESPONSE")
  const user = value as Partial<User>
  if (typeof user.id !== "string" || typeof user.code !== "string" || typeof user.name !== "string"
    || typeof user.phone !== "string" || typeof user.email !== "string" || typeof user.address !== "string"
    || typeof user.createdAt !== "string" || user.role !== role || user.status !== "active") {
    throw new ApiError("Tài khoản không có quyền truy cập khu vực này.", 403, "ROLE_FORBIDDEN")
  }
  return user as User
}

let generation = 0
let mutationBusy = false
let refreshFlight: { role: "staff" | "admin"; generation: number; promise: Promise<void> } | null = null

export function refreshPortalSession(role: Role): Promise<void> {
  if (!isPortalRole(role) || mutationBusy) return Promise.resolve()
  if (refreshFlight?.role === role && refreshFlight.generation === generation) return refreshFlight.promise
  const request = ++generation
  state = { status: "loading", role, user: state.role === role ? state.user : null }
  emit()
  const promise = (async () => {
    try {
      const user = validatePortalUser(await apiRequest<User>("/portal-auth/session"), role)
      if (request === generation) state = { status: "ready", role, user }
    } catch (error) {
      if (request !== generation) return
      state = error instanceof ApiError && error.status === 401
        ? { status: "ready", role, user: null }
        : { status: "unavailable", role, user: null, error: error instanceof Error ? error.message : "Chưa thể xác minh phiên đăng nhập." }
    } finally {
      if (request === generation) emit()
      if (refreshFlight?.generation === request) refreshFlight = null
    }
  })()
  refreshFlight = { role, generation: request, promise }
  return promise
}

export async function loginPortal(role: Role, identifier: string, password: string) {
  if (!isPortalRole(role)) throw new ApiError("Vai trò đăng nhập không hợp lệ.", 400, "INVALID_ROLE")
  if (mutationBusy) throw new ApiError("Đang xử lý phiên đăng nhập. Vui lòng chờ.", 409, "AUTH_OPERATION_IN_PROGRESS")
  mutationBusy = true
  const request = ++generation
  refreshFlight = null
  state = { status: "loading", role, user: null }
  emit()
  try {
    const user = validatePortalUser(await apiRequest<User>("/portal-auth/login", {
      method: "POST", body: JSON.stringify({ role, identifier, password }),
    }), role)
    if (request !== generation) throw new ApiError("Phiên đã thay đổi. Vui lòng xác minh lại.", 409, "AUTH_SESSION_CHANGED")
    state = { status: "ready", role, user }
    emit()
    return user
  } catch (error) {
    if (request === generation) {
      state = { status: "unavailable", role, user: null, error: "Chưa thể xác minh phiên đăng nhập." }
      emit()
    }
    throw error
  } finally { mutationBusy = false }
}

export async function logoutPortal() {
  if (mutationBusy) throw new ApiError("Đang xử lý phiên đăng nhập. Vui lòng chờ.", 409, "AUTH_OPERATION_IN_PROGRESS")
  mutationBusy = true
  const request = ++generation, role = state.role
  refreshFlight = null
  try {
    const result = await apiRequest<{ loggedOut: boolean }>("/auth/logout", { method: "POST", body: "{}" })
    if (result?.loggedOut !== true) throw new ApiError("Chưa xác nhận được đăng xuất. Vui lòng kiểm tra lại phiên.", 502, "INVALID_RESPONSE")
    if (request === generation) { state = { status: "ready", role, user: null }; emit() }
  } catch (error) {
    if (request === generation) {
      state = { status: "unavailable", role, user: null, error: "Chưa thể xác nhận đăng xuất. Vui lòng kiểm tra lại phiên." }
      emit()
    }
    throw error
  } finally { mutationBusy = false }
}
