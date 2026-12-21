"use client"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { AreaLink as Link, useAreaRoutes } from "@/components/shared/area-routes"
import { usePathname } from "next/navigation"
import { ChevronDownIcon, LogOutIcon, MenuIcon, SparklesIcon, UserRoundIcon, XIcon } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet"
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import { initials } from "@/lib/format"
import { STAFF_NAVIGATION, STAFF_SECONDARY_NAVIGATION, STAFF_FOOTER_NAVIGATION, staffNavigationActive, staffSidebarNavigationActive } from "./staff-navigation"
import { StaffBottomNavigation } from "./staff-bottom-nav"
import { useStaffDisplayPreferences } from "./staff-display-preferences"

type StaffLayoutIdentity = { id: string; name?: string; email?: string; avatar?: string }

function StaffLogo({ href }: { href: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 shrink-0 items-center gap-2.5 rounded-[var(--ch-radius-btn-sm)] text-[20px] font-extrabold tracking-[-0.01em] no-underline"
      style={{ color: "var(--ch-ink)" }}
    >
      <span
        className="flex size-9 shrink-0 items-center justify-center rounded-[var(--ch-radius-btn-sm)] text-white"
        style={{ backgroundColor: "var(--ch-ink)" }}
      >
        <SparklesIcon aria-hidden="true" className="size-5" strokeWidth={2} />
      </span>
      <span>CleanHome</span>
    </Link>
  )
}

function StaffMobileNavigation({ route, onNavigate }: { route: string; onNavigate?: () => void }) {
  return (
    <nav aria-label="Điều hướng nhân viên" className="staff-navigation">
      {(["Công việc", "Cá nhân"] as const).map((group) => (
        <div key={group}>
          <p className="staff-nav-group">{group}</p>
          <div className="flex flex-col gap-1.5">
            {[...STAFF_NAVIGATION, ...STAFF_SECONDARY_NAVIGATION]
              .filter((item) => item.group === group)
              .map(({ href, label, icon: Icon }) => {
                const active = staffSidebarNavigationActive(href, route)
                return (
                  <Link
                    key={href}
                    href={href}
                    onClick={onNavigate}
                    aria-current={active ? "page" : undefined}
                    className="staff-nav-link"
                  >
                    <Icon aria-hidden="true" className="size-5 shrink-0" />
                    <span>{label}</span>
                  </Link>
                )
              })}
          </div>
        </div>
      ))}
      <div className="staff-navigation-footer">
        {STAFF_FOOTER_NAVIGATION.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            data-staff-settings-link
            aria-current={staffSidebarNavigationActive(href, route) ? "page" : undefined}
            className="staff-nav-link"
          >
            <Icon aria-hidden="true" className="size-5 shrink-0" />
            <span>{label}</span>
          </Link>
        ))}
      </div>
    </nav>
  )
}

export function StaffLayout({
  route,
  user,
  onLogout,
  logoutBusy = false,
  children,
}: {
  route: string
  user: StaffLayoutIdentity | null
  onLogout: () => void
  logoutBusy?: boolean
  children: ReactNode
}) {
  const { homeHref } = useAreaRoutes()
  const display = useStaffDisplayPreferences()
  const pathname = usePathname()
  const [mobileOpen, setMobileOpen] = useState(false)
  const mobileTrigger = useRef<HTMLButtonElement>(null)
  const auth = route === "dang-nhap" || route === "dang-ky"
  const userName = typeof user?.name === "string" ? user.name : "Nhân viên"
  const userEmail = typeof user?.email === "string" ? user.email : ""
  const userAvatar = typeof user?.avatar === "string" ? user.avatar : undefined
  const extraItems = [...STAFF_SECONDARY_NAVIGATION, ...STAFF_FOOTER_NAVIGATION]
  const activeExtra = extraItems.find((item) => staffSidebarNavigationActive(item.href, route))

  const [previousPath, setPreviousPath] = useState(pathname)
  if (previousPath !== pathname) { setPreviousPath(pathname); setMobileOpen(false) }

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)")
    const closeOnDesktop = () => {
      if (desktop.matches) setMobileOpen(false)
    }
    desktop.addEventListener("change", closeOnDesktop)
    return () => desktop.removeEventListener("change", closeOnDesktop)
  }, [])

  return (
    <div
      data-staff-motion={display?.preferences.motion || "system"}
      data-staff-focus={display?.preferences.focus || "standard"}
      className={"ch-app staff-app ch-b-app min-h-screen text-foreground" + (auth ? " staff-auth-layout" : "")}
      style={{ backgroundColor: "var(--ch-surface-alt)" }}
    >
      <a
        href="#staff-main"
        className="fixed top-2 left-2 z-[70] -translate-y-24 rounded-[var(--ch-radius-btn-sm)] bg-[var(--ch-blue)] px-4 py-3 text-sm font-semibold text-white focus:translate-y-0"
      >
        Đến nội dung chính
      </a>

      <div className="staff-workspace flex min-h-screen min-w-0 flex-col">
        <header
          className="staff-header sticky top-0 z-30 border-b-[1.5px] bg-[var(--ch-surface)]"
          style={{ borderColor: "var(--ch-line)" }}
        >
          <div className="mx-auto flex min-h-16 w-full max-w-[1240px] min-w-0 items-center justify-between gap-4 px-4 sm:min-h-[72px] sm:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              {!auth && (
                <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                  <SheetTrigger
                    render={
                      <Button
                        variant="outline"
                        size="icon"
                        ref={mobileTrigger}
                        className="size-11 lg:hidden"
                        aria-label="Mở menu nhân viên"
                      />
                    }
                  >
                    <MenuIcon aria-hidden="true" className="size-5" />
                  </SheetTrigger>
                  <SheetContent
                    data-staff-motion={display?.preferences.motion || "system"}
                    data-staff-focus={display?.preferences.focus || "standard"}
                    side="left"
                    finalFocus={mobileTrigger}
                    showCloseButton={false}
                    className="staff-preference-surface staff-mobile-sheet w-[min(19rem,calc(100vw-2rem))] gap-6 overflow-y-auto p-5"
                  >
                    <SheetHeader className="p-0">
                      <SheetTitle className="flex items-center justify-between gap-3">
                        <StaffLogo href={homeHref} />
                        <SheetClose
                          render={
                            <Button variant="ghost" size="icon" className="size-11" aria-label="Đóng menu nhân viên" />
                          }
                        >
                          <XIcon aria-hidden="true" className="size-5" />
                        </SheetClose>
                      </SheetTitle>
                      <SheetDescription className="mt-3">Không gian làm việc của nhân viên</SheetDescription>
                    </SheetHeader>
                    <StaffMobileNavigation route={route} onNavigate={() => setMobileOpen(false)} />
                    {user && (
                      <Button
                        variant="outline"
                        className="mt-auto min-h-11"
                        disabled={logoutBusy}
                        onClick={() => {
                          setMobileOpen(false)
                          onLogout()
                        }}
                      >
                        <LogOutIcon aria-hidden="true" />
                        {logoutBusy ? "Đang đăng xuất..." : "Đăng xuất"}
                      </Button>
                    )}
                  </SheetContent>
                </Sheet>
              )}

              <div className="flex items-center gap-3">
                <StaffLogo href={homeHref} />
                <span
                  className="hidden rounded-[var(--ch-radius-pill)] border px-2.5 py-0.5 text-[12px] font-bold sm:inline-flex"
                  style={{
                    backgroundColor: "var(--ch-tint-bg)",
                    borderColor: "var(--ch-tint-border)",
                    color: "var(--ch-blue-hover)",
                  }}
                >
                  Nhân viên
                </span>
              </div>
            </div>

            {!auth && (
              <nav aria-label="Điều hướng chính nhân viên" className="hidden items-center gap-6 lg:flex">
                {STAFF_NAVIGATION.map(({ href, label }) => {
                  const active = staffNavigationActive(href, route) && !activeExtra
                  return (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active ? "page" : undefined}
                      className="staff-b-topbar-link"
                    >
                      {label}
                    </Link>
                  )
                })}
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <button
                        type="button"
                        aria-current={activeExtra ? "page" : undefined}
                        className="staff-b-topbar-link cursor-pointer gap-1 border-0 bg-transparent"
                      />
                    }
                  >
                    <span>{activeExtra ? activeExtra.label : "Mục khác"}</span>
                    <ChevronDownIcon aria-hidden="true" className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    data-staff-motion={display?.preferences.motion || "system"}
                    data-staff-focus={display?.preferences.focus || "standard"}
                    align="start"
                    className="staff-preference-surface w-60"
                  >
                    <DropdownMenuGroup>
                      <DropdownMenuLabel className="px-3 py-2 text-xs font-bold uppercase" style={{ color: "var(--ch-label)" }}>
                        Tiện ích &amp; cá nhân
                      </DropdownMenuLabel>
                      {extraItems.map(({ href, label, icon: Icon }) => {
                        const isActive = staffSidebarNavigationActive(href, route)
                        return (
                          <DropdownMenuItem
                            key={href}
                            className="min-h-11 gap-2.5 px-3 font-semibold"
                            style={isActive ? { backgroundColor: "var(--ch-tint-bg)", color: "var(--ch-blue-hover)" } : undefined}
                            render={<Link href={href} />}
                          >
                            <Icon aria-hidden="true" className="size-4" />
                            <span>{label}</span>
                          </DropdownMenuItem>
                        )
                      })}
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </nav>
            )}

            <div className="flex items-center gap-2">
              {user ? (
                <DropdownMenu>
                  <DropdownMenuTrigger
                    render={
                      <Button
                        variant="ghost"
                        className="staff-account-trigger max-w-[11rem] gap-2 px-1.5 sm:max-w-xs sm:px-2"
                        aria-label={"Tài khoản của " + userName}
                      />
                    }
                  >
                    <Avatar className="size-8">
                      <AvatarImage src={userAvatar} alt="" />
                      <AvatarFallback
                        className="text-xs font-bold"
                        style={{ backgroundColor: "var(--ch-tint-bg)", color: "var(--ch-blue-hover)" }}
                      >
                        {initials(userName)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="hidden max-w-36 truncate text-sm font-semibold sm:inline" style={{ color: "var(--ch-ink)" }}>
                      {userName}
                    </span>
                    <ChevronDownIcon aria-hidden="true" className="size-4" />
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    data-staff-motion={display?.preferences.motion || "system"}
                    data-staff-focus={display?.preferences.focus || "standard"}
                    align="end"
                    className="staff-preference-surface w-64 max-w-[calc(100vw-2rem)]"
                  >
                    <DropdownMenuGroup>
                      <DropdownMenuLabel className="min-w-0 px-3 py-3">
                        <span className="block break-words font-bold text-[var(--ch-ink)]">{userName}</span>
                        {userEmail && <span className="mt-1 block break-all text-xs font-normal">{userEmail}</span>}
                      </DropdownMenuLabel>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="min-h-11 gap-2 px-3" render={<Link href="/ho-so" />}>
                        <UserRoundIcon aria-hidden="true" />
                        <span>Hồ sơ cá nhân</span>
                      </DropdownMenuItem>
                      <DropdownMenuItem className="min-h-11 gap-2 px-3" disabled={logoutBusy} onClick={onLogout}>
                        <LogOutIcon aria-hidden="true" />
                        <span>{logoutBusy ? "Đang đăng xuất..." : "Đăng xuất"}</span>
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              ) : (
                <span
                  className="staff-header-label shrink-0 rounded-[var(--ch-radius-pill)] border px-3 py-1.5 text-xs font-bold"
                  style={{
                    backgroundColor: "var(--ch-tint-bg)",
                    borderColor: "var(--ch-tint-border)",
                    color: "var(--ch-blue-hover)",
                  }}
                >
                  Cổng nhân viên
                </span>
              )}
            </div>
          </div>
        </header>

        <main
          id="staff-main"
          tabIndex={-1}
          className={
            "mx-auto w-full min-w-0 flex-1 outline-none " +
            (auth ? "max-w-5xl px-4 py-8 sm:px-6 sm:py-12" : "max-w-[1240px] px-4 py-7 sm:px-6 sm:py-8 lg:px-8")
          }
        >
          {children}
        </main>

        <footer
          className="border-t-[1.5px] bg-[var(--ch-surface)]"
          style={{ borderColor: "var(--ch-line)", color: "var(--ch-muted-b)" }}
        >
          <div className="mx-auto flex w-full max-w-[1240px] flex-wrap items-center justify-between gap-2 px-4 py-5 text-[13px] sm:px-6 lg:px-8">
            <span className="font-semibold" style={{ color: "var(--ch-ink)" }}>
              CleanHome · Không gian nhân viên
            </span>
            <span>Sắp xếp công việc, chăm sóc từng ngôi nhà.</span>
          </div>
        </footer>
      </div>

      {!auth && <StaffBottomNavigation route={route} />}
    </div>
  )
}
