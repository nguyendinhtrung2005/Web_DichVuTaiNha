"use client"

import { useId } from "react"
import { InfoIcon, RefreshCwIcon, UsersRoundIcon } from "lucide-react"
import { AreaLink } from "@/components/shared/area-routes"
import { staffTeamPresentation, staffTeamProgress, type StaffTeam } from "./staff-team-model"
import { StaffStatusPill, type StaffSemanticStatus } from "./staff-shared"

const labels: Record<string, string> = {
  ASSIGNED: "Chờ tiếp nhận",
  ACCEPTED: "Đã tiếp nhận",
  IN_PROGRESS: "Đang thực hiện",
  DONE: "Đã hoàn thành phần việc",
  CANCELLED: "Đã hủy phân công",
}

const bookingLabels: Record<string, string> = {
  pending: "Chờ xác nhận",
  confirmed: "Đã xác nhận",
  in_progress: "Đang thực hiện",
  completed: "Đã hoàn thành",
  cancelled: "Đã hủy",
}

function toSemanticStatus(raw: string): StaffSemanticStatus {
  if (raw === "ACCEPTED" || raw === "IN_PROGRESS" || raw === "DONE" || raw === "CANCELLED") return raw
  return "ASSIGNED"
}

export function StaffJobTeam({
  team,
  teamError,
  personalStatus,
  bookingStatus,
  bookingId,
  services = [],
  onRetry,
}: {
  team?: StaffTeam | null
  teamError?: string
  personalStatus: string
  bookingStatus: string | null
  bookingId?: string
  services?: readonly string[]
  onRetry: () => void
}) {
  const id = useId()
  const view = staffTeamPresentation(team, personalStatus, bookingStatus)
  const progress = staffTeamProgress(team, personalStatus, bookingStatus)
  const ownStatus = personalStatus === "WAITING" ? "ASSIGNED" : personalStatus
  const pct = team && team.counts.assigned > 0 ? Math.min(100, Math.round((team.counts.completed / team.counts.assigned) * 100)) : 0

  return (
    <section
      aria-labelledby={id}
      data-staff-team
      data-team-state={teamError ? "error" : view.code}
      className="min-w-0 rounded-[var(--ch-radius-card)] border-[1.5px] bg-[var(--ch-surface)] p-6"
      style={{ borderColor: "var(--ch-line)" }}
    >
      <header className="flex flex-wrap items-center justify-between gap-3 border-b-[1.5px] pb-4" style={{ borderColor: "var(--ch-line)" }}>
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className="flex size-9 shrink-0 items-center justify-center rounded-[10px]"
            style={{ backgroundColor: "var(--ch-tint-bg)", color: "var(--ch-blue-hover)" }}
          >
            <UsersRoundIcon aria-hidden="true" className="size-5" />
          </span>
          <div className="min-w-0">
            <h2 id={id} className="m-0 text-[18px] font-bold" style={{ color: "var(--ch-ink)" }}>
              Nhóm làm cùng
            </h2>
            {team?.packageName && (
              <p className="m-0 mt-0.5 text-xs font-semibold" style={{ color: "var(--ch-muted-b)" }}>
                {team.packageName}
              </p>
            )}
          </div>
        </div>
        <button type="button" onClick={onRetry} className="ch-b-staff-btn-ghost min-h-11 px-4 text-xs">
          <RefreshCwIcon aria-hidden="true" className="size-3.5" />
          <span>Cập nhật đội</span>
        </button>
      </header>

      {(bookingId || team?.bookingId) && (
        <p className="m-0 mt-4 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
          Đơn dịch vụ <strong style={{ color: "var(--ch-ink)" }}>#{bookingId || team?.bookingId}</strong>
          {services.length > 0 && <span> · {services.filter((name) => name.trim()).join(" · ")}</span>}
        </p>
      )}

      <div className="mt-3 flex flex-wrap gap-x-6 gap-y-2 text-sm leading-6" style={{ color: "var(--ch-muted-b)" }}>
        <p className="m-0">
          Phần việc của bạn: <strong style={{ color: "var(--ch-ink)" }}>{labels[ownStatus] || "Chưa có thông tin"}</strong>
        </p>
        <p className="m-0">
          Đơn dịch vụ:{" "}
          <strong style={{ color: "var(--ch-ink)" }}>
            {bookingStatus ? bookingLabels[bookingStatus] || "Chưa có thông tin" : "Chưa có thông tin"}
          </strong>
        </p>
      </div>

      {teamError ? (
        <div
          role="alert"
          className="mt-4 rounded-[14px] border-[1.5px] p-4 text-sm leading-6"
          style={{
            backgroundColor: "var(--ch-status-danger-bg)",
            borderColor: "#fca5a5",
            color: "var(--ch-status-danger-fg)",
          }}
        >
          <p className="m-0 font-semibold">Chưa tải được đội thực hiện. Thông tin công việc vẫn có thể xem.</p>
          <button type="button" onClick={onRetry} className="ch-b-staff-btn-ghost mt-3 min-h-11 px-4 text-xs">
            Thử tải đội lại
          </button>
        </div>
      ) : (
        <>
          <div
            className="mt-4 rounded-[14px] border-[1.5px] p-4 text-sm leading-6"
            role="status"
            style={
              view.code === "admin-required"
                ? {
                    backgroundColor: "var(--ch-status-warning-bg)",
                    borderColor: "#f59e0b",
                    color: "var(--ch-status-warning-fg)",
                  }
                : {
                    backgroundColor: "var(--ch-tint-bg)",
                    borderColor: "var(--ch-tint-border)",
                    color: "var(--ch-ink)",
                  }
            }
          >
            <strong className="block font-bold">{view.title}</strong>
            <p className="m-0 mt-1" style={{ color: view.code === "admin-required" ? "var(--ch-status-warning-fg)" : "var(--ch-muted-b)" }}>
              {view.message}
            </p>
          </div>

          {team ? (
            <>
              <dl className="mt-5 mb-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {[
                  { label: "Yêu cầu", value: team.requiredStaffCount ?? "Chưa xác nhận" },
                  { label: "Đã phân công", value: team.counts.assigned },
                  {
                    label: "Đã tiếp nhận",
                    value:
                      team.requiredStaffCount !== null
                        ? `${team.counts.accepted}/${team.requiredStaffCount}`
                        : team.counts.accepted,
                  },
                  { label: "Đang làm", value: progress.inProgressCount, dataAttr: progress.inProgressCount ?? undefined },
                  { label: "Hoàn thành", value: team.counts.completed },
                ].map((stat) => (
                  <div
                    key={stat.label}
                    className="rounded-[12px] border-[1.5px] p-3"
                    style={{ backgroundColor: "var(--ch-surface-alt)", borderColor: "var(--ch-line)" }}
                  >
                    <dt className="text-[12px] font-semibold" style={{ color: "var(--ch-label)" }}>
                      {stat.label}
                    </dt>
                    <dd
                      data-team-in-progress={stat.dataAttr}
                      className="m-0 mt-1 text-base font-extrabold tabular-nums"
                      style={{ color: "var(--ch-ink)" }}
                    >
                      {stat.value ?? "—"}
                    </dd>
                  </div>
                ))}
              </dl>

              <p className="m-0 text-xs leading-6" style={{ color: "var(--ch-muted-b)" }}>
                Đã tiếp nhận gồm cả người đang làm và đã hoàn thành. Đang thực hiện không gồm người đã hoàn thành.
              </p>

              {team.counts.assigned > 0 && (
                <div className="mt-4 space-y-2">
                  <label htmlFor={`${id}-progress`} className="flex flex-wrap justify-between gap-2 text-sm font-semibold" style={{ color: "var(--ch-ink)" }}>
                    <span>Tiến độ nhân viên đã phân công</span>
                    <strong className="tabular-nums">
                      {team.counts.completed}/{team.counts.assigned}
                    </strong>
                  </label>
                  <div className="h-2.5 overflow-hidden rounded-full" style={{ backgroundColor: "var(--ch-line)" }}>
                    <div
                      aria-hidden="true"
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${pct}%`, backgroundColor: "var(--ch-blue)" }}
                    />
                  </div>
                  <progress id={`${id}-progress`} max={team.counts.assigned} value={team.counts.completed} className="sr-only" />
                  <p className="m-0 text-xs" style={{ color: "var(--ch-muted-b)" }}>
                    Tiến độ này không thay thế xác nhận hoàn thành đơn.
                  </p>
                </div>
              )}

              {team.requiredStaffCount === null && view.code !== "unconfirmed" && (
                <p className="m-0 mt-3 flex items-center gap-2 text-xs font-medium" style={{ color: "var(--ch-muted-b)" }}>
                  <InfoIcon aria-hidden="true" className="size-4 shrink-0" />
                  <span>Chưa có thông tin số nhân viên yêu cầu.</span>
                </p>
              )}

              {team.counts.cancelled > 0 && (
                <p className="m-0 mt-3 text-xs font-medium" style={{ color: "var(--ch-muted-b)" }}>
                  Có {team.counts.cancelled} nhân viên có phân công đã hủy; không tính là hoàn thành.
                </p>
              )}

              <details className="mt-4 border-t-[1.5px] pt-3 text-sm" style={{ borderColor: "var(--ch-line)" }}>
                <summary className="cursor-pointer py-2 font-bold" style={{ color: "var(--ch-ink)" }}>
                  Thành viên và trạng thái được phép xem ({team.members.length})
                </summary>
                <ul className="m-0 mt-2 list-none space-y-2 p-0">
                  {team.members.map((member) => (
                    <li
                      key={member.assignmentId}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border-[1.5px] px-3.5 py-2.5"
                      style={{ borderColor: "var(--ch-line)", backgroundColor: "var(--ch-surface-alt)" }}
                    >
                      <span className="font-semibold" style={{ color: "var(--ch-ink)" }}>
                        {member.isSelf ? "Bạn" : member.displayName || "Thành viên"}
                      </span>
                      <StaffStatusPill status={toSemanticStatus(member.status)} label={labels[member.status] || member.status} />
                    </li>
                  ))}
                </ul>
                {team.memberVisibility === "SELF_ONLY" && (
                  <p className="m-0 mt-2 text-xs" style={{ color: "var(--ch-muted-b)" }}>
                    Danh sách đồng đội chưa được cấp quyền hiển thị.
                  </p>
                )}
              </details>
            </>
          ) : (
            <p className="m-0 mt-4 text-sm" style={{ color: "var(--ch-muted-b)" }}>
              Số nhân viên và danh sách đội chưa được cung cấp. Không suy ra từ khối lượng dịch vụ.
            </p>
          )}
        </>
      )}

      {(view.code === "admin-required" || (team?.counts.cancelled ?? 0) > 0) && (
        <p className="m-0 mt-4 border-t-[1.5px] pt-3 text-sm" style={{ borderColor: "var(--ch-line)", color: "var(--ch-muted-b)" }}>
          Cần kiểm tra phân công hoặc thay người?{" "}
          <AreaLink href="/ho-tro" className="font-bold underline" style={{ color: "var(--ch-blue-hover)" }}>
            Mở Hỗ trợ để xem cách liên hệ Admin
          </AreaLink>
          .
        </p>
      )}
    </section>
  )
}
