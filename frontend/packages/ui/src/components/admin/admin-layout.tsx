"use client"

import NextLink from "next/link"

import { useEffect, useId, useState, type ReactNode } from "react"
import { AreaLink as Link, useAreaRoutes } from "@/components/shared/area-routes"
import { usePathname } from "next/navigation"
import { CalendarDaysIcon, ChartNoAxesCombinedIcon, ChevronDownIcon, ChevronRightIcon, ClipboardListIcon, CreditCardIcon, LayoutDashboardIcon, LogOutIcon, MenuIcon, PackageIcon, PanelLeftCloseIcon, PanelLeftOpenIcon, SearchIcon, ShoppingBagIcon, SparklesIcon, StarIcon, UserRoundIcon, UsersIcon, BriefcaseBusinessIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover"
import { normalizeSearch } from "./admin-shared"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Logo } from "@/components/shared/logo"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { initials } from "@/lib/format"
import type { User } from "@/lib/types"

const navigation = [
  { href: "/", label: "Tổng quan", icon: LayoutDashboardIcon, group: "Điều hành" },
  { href: "/don-dich-vu", label: "Đơn dịch vụ", icon: ClipboardListIcon, group: "Điều hành" },
  { href: "/don-mua", label: "Đơn mua sản phẩm", icon: ShoppingBagIcon, group: "Điều hành" },
  { href: "/phan-cong", label: "Phân công", icon: BriefcaseBusinessIcon, group: "Điều hành" },
  { href: "/lich-lam-viec", label: "Lịch làm việc", icon: CalendarDaysIcon, group: "Điều hành" },
  { href: "/tai-khoan", label: "Tài khoản", icon: UsersIcon, group: "Quản lý" },
  { href: "/dich-vu", label: "Dịch vụ", icon: SparklesIcon, group: "Quản lý" },
  { href: "/san-pham", label: "Sản phẩm", icon: PackageIcon, group: "Quản lý" },
  { href: "/thanh-toan", label: "Thanh toán", icon: CreditCardIcon, group: "Quản lý" },
  { href: "/danh-gia", label: "Đánh giá", icon: StarIcon, group: "Quản lý" },
  { href: "/bao-cao", label: "Báo cáo", icon: ChartNoAxesCombinedIcon, group: "Quản lý" },
  { href: "/ho-so", label: "Hồ sơ", icon: UserRoundIcon, group: "Quản lý" },
]

function AdminNavigation({ route, collapsed = false, onNavigate }: { route: string; collapsed?: boolean; onNavigate?: () => void }) {
  return (
    <nav aria-label="Điều hướng quản trị" className="admin-b-navigation">
      {navigation.map(({ href, label, icon: Icon, group }, index) => {
        const active = href === "/" ? route === "" : route === href.slice(1) || (href === "/don-dich-vu" && route === "don")
        return (
          <div key={href}>
            {!collapsed && (index === 0 || navigation[index - 1].group !== group) && <p className={`admin-b-nav-group ${index ? "mt-5" : ""}`}>{group}</p>}
            <Link href={href} onClick={onNavigate} aria-current={active ? "page" : undefined} aria-label={collapsed ? label : undefined} title={collapsed ? label : undefined} className={`admin-b-nav-item ${collapsed ? "justify-center" : ""}`}>
              <Icon aria-hidden="true" className="size-5 shrink-0" strokeWidth={2} />
              {!collapsed && <span>{label}</span>}
            </Link>
          </div>
        )
      })}
    </nav>
  )
}

function AdminQuickSearch() {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState("")
  const id = useId()
  const matches = navigation.filter((item) => normalizeSearch(`${item.label} ${item.group}`).includes(normalizeSearch(query)))
  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setQuery("") }}>
      <PopoverTrigger render={<Button variant="outline" className="admin-b-search-trigger" aria-label="Tìm nhanh màn hình quản trị" />}>
        <SearchIcon aria-hidden="true" className="size-4 shrink-0" /><span className="hidden md:inline">Tìm nhanh màn hình…</span>
      </PopoverTrigger>
      <PopoverContent align="end" className="ch-app admin-app ch-b-app admin-b-search-panel">
        <PopoverTitle className="sr-only">Tìm nhanh màn hình quản trị</PopoverTitle>
        <label htmlFor={id} className="mb-2 block text-[13px] font-bold">Tên màn hình</label>
        <Input id={id} type="search" autoComplete="off" autoFocus value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Đơn dịch vụ, phân công, lịch…" />
        <p role="status" className="my-3 text-xs text-muted-foreground">{matches.length ? `${matches.length} màn hình` : "Không tìm thấy màn hình phù hợp."}</p>
        <nav aria-label="Kết quả tìm màn hình" className="grid max-h-72 gap-1 overflow-y-auto">
          {matches.map(({ href, label, icon: Icon }) => <Link key={href} href={href} className="admin-b-search-result" onClick={() => setOpen(false)}><Icon aria-hidden="true" className="size-4 shrink-0" /><span>{label}</span><ChevronRightIcon aria-hidden="true" className="ml-auto size-4" /></Link>)}
        </nav>
      </PopoverContent>
    </Popover>
  )
}

export function AdminLayout({ route, user, onLogout, children }: { route: string; user: User | null; onLogout: () => void; children: ReactNode }) {
  const { homeHref, siteHref } = useAreaRoutes()
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)
  const [collapsed, setCollapsed] = useState(false)
  const auth = route === "dang-nhap" || route === "dang-ky"
  const userName = typeof user?.name === "string" ? user.name : "Quản trị viên"
  const userEmail = typeof user?.email === "string" ? user.email : ""
  const userAvatar = typeof user?.avatar === "string" ? user.avatar : undefined
  const pageLabel = navigation.find((item) => item.href === (route ? `/${route}` : "/"))?.label || (route === "don" ? "Chi tiết đơn" : "Quản trị")
  const [previousPath, setPreviousPath] = useState(pathname)
  if (previousPath !== pathname) { setPreviousPath(pathname); setMobileOpen(false) }
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)")
    const closeOnDesktop = () => { if (desktop.matches) setMobileOpen(false) }
    desktop.addEventListener("change", closeOnDesktop)
    return () => desktop.removeEventListener("change", closeOnDesktop)
  }, [])

  return (
    <div className={`ch-app admin-app ch-b-app min-h-screen ${collapsed ? "admin-collapsed" : ""} ${auth ? "admin-auth-layout" : ""}`}>
      <a href="#admin-main" className="admin-b-skip-link">Đến nội dung chính</a>
      {!auth && (
        <aside className="admin-sidebar fixed inset-y-0 left-0 z-40 hidden min-h-0 flex-col lg:flex" aria-label="Thanh điều hướng quản trị">
          <div className="admin-b-brand">{collapsed
            ? <Link href="/" aria-label="CleanHome - Tổng quan" className="admin-b-logo-mark"><SparklesIcon aria-hidden="true" className="size-5" /></Link>
            : <><Logo href={homeHref} /><span className="admin-b-brand-caption">KHÔNG GIAN QUẢN TRỊ</span></>}
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto px-3 pb-4"><AdminNavigation route={route} collapsed={collapsed} /></div>
          <div className="admin-b-sidebar-footer">
            <Button variant="ghost" onClick={() => setCollapsed((value) => !value)} className={`admin-b-collapse w-full ${collapsed ? "justify-center" : "justify-start"}`} aria-label={collapsed ? "Mở rộng thanh điều hướng" : "Thu gọn thanh điều hướng"} aria-expanded={!collapsed}>
              {collapsed ? <PanelLeftOpenIcon aria-hidden="true" /> : <><PanelLeftCloseIcon aria-hidden="true" /><span>Thu gọn</span></>}
            </Button>
          </div>
        </aside>
      )}
      <div className="admin-workspace flex min-h-screen min-w-0 flex-col">
        <header className="admin-b-header sticky top-0 z-30 flex min-w-0 items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            {!auth && (
              <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetTrigger render={<Button variant="outline" size="icon" className="size-11 lg:hidden" aria-label="Mở menu quản trị" />}><MenuIcon aria-hidden="true" className="size-5" /></SheetTrigger>
                <SheetContent side="left" showCloseButton={false} className="ch-app admin-app ch-b-app admin-b-drawer max-h-dvh w-[min(19rem,calc(100vw-2rem))] gap-5 overflow-y-auto p-5">
                  <SheetHeader className="shrink-0 p-0">
                    <SheetTitle className="admin-b-brand flex items-center justify-between gap-3"><Logo href={homeHref} /><SheetClose render={<Button variant="ghost" size="icon" className="admin-b-collapse size-11" aria-label="Đóng menu quản trị" />}><XIcon aria-hidden="true" className="size-5" /></SheetClose></SheetTitle>
                    <SheetDescription className="admin-b-drawer-description">Không gian quản trị CleanHome</SheetDescription>
                  </SheetHeader>
                  <AdminNavigation route={route} onNavigate={() => setMobileOpen(false)} />
                  {user && <Button variant="ghost" className="admin-b-collapse mt-auto min-h-11 shrink-0" onClick={() => { setMobileOpen(false); onLogout() }}><LogOutIcon aria-hidden="true" />Đăng xuất</Button>}
                </SheetContent>
              </Sheet>
            )}
            {auth ? <Logo href={homeHref} /> : (
              <nav aria-label="Đường dẫn quản trị" className="min-w-0">
                <ol className="m-0 flex list-none flex-wrap items-center gap-x-2 gap-y-1 p-0 text-sm">
                  <li><Link href="/" className="admin-b-breadcrumb-link">Quản trị</Link></li>
                  <li aria-hidden="true"><ChevronRightIcon className="size-3.5 text-muted-foreground" /></li>
                  <li aria-current="page" className="font-semibold">{pageLabel}</li>
                </ol>
              </nav>
            )}
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-4">
            {!auth && <AdminQuickSearch />}
            {user ? (
              <DropdownMenu>
                <DropdownMenuTrigger render={<Button variant="ghost" className="max-w-[11rem] gap-2 px-1.5 sm:max-w-xs sm:px-2" aria-label={`Tài khoản của ${userName}`} />}>
                  <Avatar className="size-8"><AvatarImage src={userAvatar} alt="" /><AvatarFallback className="admin-b-avatar-fallback text-xs">{initials(userName)}</AvatarFallback></Avatar>
                  <span className="hidden max-w-40 truncate text-sm sm:inline">{userName}</span><ChevronDownIcon aria-hidden="true" className="size-4" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="ch-app admin-app ch-b-app admin-b-account-menu w-64 max-w-[calc(100vw-2rem)]">
                  <DropdownMenuGroup>
                    <DropdownMenuLabel className="min-w-0 px-3 py-3"><span className="block break-words font-semibold text-foreground">{userName}</span><span className="mt-1 block break-all text-xs font-normal">{userEmail}</span></DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem className="min-h-11 gap-2 px-3" render={<Link href="/ho-so" />}><UserRoundIcon aria-hidden="true" />Hồ sơ cá nhân</DropdownMenuItem>
                    <DropdownMenuItem className="min-h-11 gap-2 px-3" onClick={onLogout}><LogOutIcon aria-hidden="true" />Đăng xuất</DropdownMenuItem>
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : <span className="admin-b-role-label">Quản trị viên</span>}
          </div>
        </header>
        <main id="admin-main" tabIndex={-1} className={`mx-auto w-full min-w-0 flex-1 outline-none ${auth ? "max-w-5xl px-4 py-8 sm:px-6 sm:py-12" : "max-w-[90rem] px-4 py-7 sm:px-6 sm:py-8 lg:px-8"}`}>{children}</main>
        <footer className="admin-b-footer flex flex-wrap items-center justify-between gap-x-5 gap-y-2 px-4 py-4 text-xs sm:px-6 lg:px-8">
          <span>CleanHome · Không gian quản trị</span>
          <div className="flex flex-wrap gap-x-5"><NextLink href={siteHref("customer")} className="admin-b-breadcrumb-link">Website khách hàng</NextLink><NextLink href={siteHref("staff")} className="admin-b-breadcrumb-link">Khu vực nhân viên</NextLink></div>
        </footer>
      </div>
    </div>
  )
}
