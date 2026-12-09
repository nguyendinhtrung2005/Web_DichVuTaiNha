"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowRightIcon, ChartNoAxesColumnIcon, CalendarDaysIcon, ClipboardListIcon, CircleHelpIcon, HistoryIcon, SettingsIcon, ShieldCheckIcon, UserRoundIcon, WalletCardsIcon, MapPinIcon, AwardIcon } from "lucide-react"
import { AreaLink as Link } from "@/components/shared/area-routes"
import { ToneBadge } from "@/components/shared/status-badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { useStaffAuth } from "./staff-auth-session"
import { StaffEmpty, StaffPageHeader } from "./staff-shared"
import { StaffProfileDemo } from "./staff-profile-demo"
import { readStaffProfile, staffProfileErrorMessage, type StaffProfile } from "./staff-profile-remote-model"
import { Skeleton } from "@/components/ui/skeleton"

type ProfileState = { data: StaffProfile } | { error: string } | null
const profileStatusLabel = (value: string) => ({
  ACTIVE: "Đang hoạt động",
  VERIFIED: "Đã xác minh",
  PENDING: "Chờ xác minh",
  REJECTED: "Bị từ chối",
  SUSPENDED: "Tạm ngưng",
}[value] || value)

/** Profile data is loaded only through the session-bound Staff API. */
export function StaffProfileRemote({ demoEnabled = false }: { demoEnabled?: boolean } = {}) {
  const auth = useStaffAuth()
  if (!auth || auth.status !== "authenticated" || !auth.session || auth.busy === "logout") return null
  const { user } = auth.session
  return <StaffProfileContent key={user.id} userId={user.id} demoEnabled={demoEnabled} checkSession={auth.checkSession} />
}

function StaffProfileContent({ userId, demoEnabled, checkSession }: { userId: string; demoEnabled: boolean; checkSession: () => unknown }) {
  const [state, setState] = useState<ProfileState>(null), [retry, setRetry] = useState(0)
  const generation = useRef(0)
  useEffect(() => {
    const version = ++generation.current, controller = new AbortController()
    const timer = window.setTimeout(() => { if (!controller.signal.aborted) { setState({ error: "Hết thời gian tải hồ sơ. Vui lòng thử lại." }); controller.abort() } }, 15_000)
    setState(null)
    void readStaffProfile(userId, controller.signal).then(data => {
      if (!controller.signal.aborted && version === generation.current) setState({ data })
    }).catch(error => {
      if (!controller.signal.aborted && version === generation.current) {
        setState({ error: staffProfileErrorMessage(error) })
        if (error instanceof Error && "status" in error && [401, 403, 409].includes(Number(error.status))) void checkSession()
      }
    }).finally(() => window.clearTimeout(timer))
    return () => { controller.abort(); window.clearTimeout(timer) }
  }, [userId, retry, checkSession])

  const data = state && "data" in state ? state.data : null
  return <div className="staff-profile min-w-0 space-y-6" data-staff-profile data-profile-account-id={userId}>
    <StaffPageHeader title="Hồ sơ cá nhân" description="Thông tin tài khoản và hồ sơ nhân viên của bạn tại CleanHome." />
    <Card className="staff-profile-summary">
      <CardContent><span className="staff-profile-symbol"><UserRoundIcon aria-hidden="true" /></span><div className="staff-profile-summary-copy"><p className="staff-eyebrow">Không gian cá nhân</p><h2>{data?.fullName || "Nhân viên CleanHome"}</h2><p>Theo dõi thông tin của bạn, sẵn sàng cho mỗi ngày làm việc.</p></div><ToneBadge tone="success">Tài khoản đang hoạt động</ToneBadge></CardContent>
    </Card>
    <div className="staff-profile-grid">
      <div className="staff-profile-information">
        <Card className="staff-profile-account">
          <CardContent><header className="staff-profile-section-heading"><span><ShieldCheckIcon aria-hidden="true" /></span><div><h2>Thông tin tài khoản</h2><p>Thông tin từ tài khoản bạn đang đăng nhập.</p></div></header>
            <dl className="staff-profile-fields"><div><dt>Mã tài khoản</dt><dd data-profile-field="account-id">{userId}</dd></div><div><dt>Vai trò</dt><dd data-profile-field="role">Nhân viên</dd></div><div><dt>Trạng thái tài khoản</dt><dd data-profile-field="status">Đang hoạt động</dd></div></dl>
          </CardContent>
        </Card>
        {!state ? <Card role="status" aria-busy="true"><CardContent><Skeleton className="h-8 w-40" /><p>Đang tải hồ sơ nhân viên...</p></CardContent></Card>
          : "error" in state ? <section className="staff-profile-missing" aria-label="Không tải được hồ sơ nhân viên" role="alert">
            <StaffEmpty title="Chưa thể tải hồ sơ" description={state.error} />
            <Button variant="outline" onClick={() => setRetry(value => value + 1)}>Thử lại</Button>
          </section>
            : <Card className="staff-profile-account"><CardContent>
              <header className="staff-profile-section-heading"><span><UserRoundIcon aria-hidden="true" /></span><div><h2>Hồ sơ nhân viên</h2><p>Dữ liệu đang lưu trong hồ sơ tài khoản của bạn.</p></div></header>
              <dl className="staff-profile-fields">
                <div><dt>Họ và tên</dt><dd>{data?.fullName}</dd></div>
                <div><dt>Số điện thoại</dt><dd>{data?.phone}</dd></div>
                <div><dt>Trạng thái hồ sơ</dt><dd>{data && profileStatusLabel(data.employee.verificationStatus)}</dd></div>
                <div><dt>Kinh nghiệm</dt><dd>{data?.employee.experienceYears} năm</dd></div>
                <div><dt>Tỷ lệ phản hồi</dt><dd>{data?.employee.responseRate}%</dd></div>
                <div><dt>Chi nhánh</dt><dd>{data?.branch.name}</dd></div>
                <div><dt>Địa chỉ chi nhánh</dt><dd>{data?.branch.addressText}</dd></div>
              </dl>
              <h3>Kỹ năng</h3>
              {data?.skills.length ? <ul>{data.skills.map((skill, index) => <li key={skill.name + index}>{skill.name} · {skill.level}</li>)}</ul> : <p>Chưa có kỹ năng được ghi nhận trong hồ sơ.</p>}
              <h3>Chứng chỉ</h3>
              {data?.certificates.length ? <ul>{data.certificates.map((certificate, index) => <li key={certificate.skillName + certificate.issuedAt + index}>
                {certificate.skillName} · {profileStatusLabel(certificate.verificationStatus)} · Cấp ngày {certificate.issuedAt}{certificate.expiresAt ? " · Hết hạn " + certificate.expiresAt : ""}
              </li>)}</ul> : <p>Chưa có chứng chỉ được ghi nhận trong hồ sơ.</p>}
            </CardContent></Card>}
        {demoEnabled && process.env.NODE_ENV === "development" && <StaffProfileDemo key={userId} enabled={demoEnabled} accountScope={userId} />}
      </div>
      <aside className="staff-profile-aside" aria-label="Lối tắt cá nhân">
        <Card><CardContent><header className="staff-profile-section-heading"><div><h2>Lối tắt cá nhân</h2><p>Công việc, lịch sử và các mục dành cho bạn.</p></div></header>
          <nav aria-label="Đi đến công việc và lịch" className="staff-profile-shortcuts">
            <Button variant="outline" render={<Link href="/cong-viec" />} nativeButton={false}><ClipboardListIcon aria-hidden="true" /><span><strong>Công việc</strong><span>Xem danh sách được phân công</span></span><ArrowRightIcon aria-hidden="true" /></Button>
            <Button variant="outline" render={<Link href="/lich-lam-viec" />} nativeButton={false}><CalendarDaysIcon aria-hidden="true" /><span><strong>Lịch làm việc</strong><span>Theo dõi lịch hẹn của bạn</span></span><ArrowRightIcon aria-hidden="true" /></Button>
            <Button variant="outline" render={<Link href="/lich-su" />} nativeButton={false}><HistoryIcon aria-hidden="true" /><span><strong>Lịch sử công việc</strong><span>Xem các phân công đã hoàn thành</span></span><ArrowRightIcon aria-hidden="true" /></Button>
            <Button variant="outline" render={<Link href="/thong-ke-cong-viec" />} nativeButton={false}><ChartNoAxesColumnIcon aria-hidden="true" /><span><strong>Thống kê công việc</strong><span>Phân công theo khoảng lịch hẹn</span></span><ArrowRightIcon aria-hidden="true" /></Button>
            <Button variant="outline" render={<Link href="/thu-nhap" />} nativeButton={false}><WalletCardsIcon aria-hidden="true" /><span><strong>Thu nhập</strong><span>Xem thống kê và bảng kê thu nhập</span></span><ArrowRightIcon aria-hidden="true" /></Button>
            <Button variant="outline" render={<Link href="/khu-vuc" />} nativeButton={false}><MapPinIcon aria-hidden="true" /><span><strong>Khu vực & ca làm</strong><span>Xem khu vực và trải nghiệm lịch ca</span></span><ArrowRightIcon aria-hidden="true" /></Button>
            <Button variant="outline" render={<Link href="/thanh-tich" />} nativeButton={false}><AwardIcon aria-hidden="true" /><span><strong>Thành tích & đánh giá</strong><span>Xem chỉ số công việc; đánh giá khi API khả dụng</span></span><ArrowRightIcon aria-hidden="true" /></Button>
            <Button variant="outline" render={<Link href="/ho-tro" />} nativeButton={false}><CircleHelpIcon aria-hidden="true" /><span><strong>Hỗ trợ</strong><span>Thông tin trợ giúp và liên hệ</span></span><ArrowRightIcon aria-hidden="true" /></Button>
            <Button variant="outline" render={<Link href="/cai-dat" />} nativeButton={false}><SettingsIcon aria-hidden="true" /><span><strong>Cài đặt</strong><span>Tùy chọn giao diện trình duyệt</span></span><ArrowRightIcon aria-hidden="true" /></Button>
          </nav>
        </CardContent></Card>
        <div className="staff-profile-help"><ShieldCheckIcon aria-hidden="true" /><div><h2>Quản lý tài khoản</h2><p>Cần cập nhật thông tin? Vui lòng liên hệ người quản lý.</p><p>Bạn có thể đăng xuất từ menu tài khoản ở đầu trang.</p></div></div>
      </aside>
    </div>
  </div>
}
