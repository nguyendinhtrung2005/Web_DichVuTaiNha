"use client"

import { useEffect, useRef, useState, useSyncExternalStore } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import { ArrowRightIcon, LogOutIcon, MenuIcon, ShoppingCartIcon, SparklesIcon, UserRoundIcon, XIcon } from "lucide-react"
import { areaHref, useAreaRoutes } from "@/components/shared/area-routes"
import type { User } from "@/lib/types"
import { getProductCartSnapshot, subscribeProductCart } from "@/lib/product-commerce"

const NAVIGATION = [
  { href: "/", route: "", label: "Trang chủ" },
  { href: "/dich-vu", route: "dich-vu", label: "Dịch vụ" },
  { href: "/san-pham", route: "san-pham", label: "Sản phẩm" },
  { href: "/don-cua-toi", route: "don-cua-toi", label: "Lịch dịch vụ" },
  { href: "/don-san-pham", route: "don-san-pham", label: "Đơn sản phẩm" },
  { href: "/lich-su", route: "lich-su", label: "Lịch sử" },
  { href: "/ho-so", route: "ho-so", label: "Hồ sơ" },
]

export function CustomerBrandLogo({ tone = "ink", href = "/" }: { tone?: "ink" | "blue"; href?: string }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-11 items-center gap-2.5 rounded-[var(--ch-radius-btn-sm)] text-[22px] font-extrabold tracking-[-0.01em] no-underline"
      style={{ color: tone === "blue" ? "var(--ch-surface)" : "var(--ch-ink)" }}
    >
      <span
        className="flex size-[38px] shrink-0 items-center justify-center rounded-[var(--ch-radius-btn-sm)] text-white"
        style={{ backgroundColor: "var(--ch-blue)" }}
      >
        <SparklesIcon aria-hidden="true" className="size-5" strokeWidth={2} />
      </span>
      <span>CleanHome</span>
    </Link>
  )
}

export function SiteHeader({ route, user, onLogout }: { route: string; user: User | null; onLogout: () => void }) {
  const { unified } = useAreaRoutes()
  const internalUser = unified && user && user.role !== "customer" ? user : null
  const workspaceHref = internalUser ? areaHref(internalUser.role, "/", true) : "/dat-dich-vu"
  const workspaceLabel = internalUser?.role === "admin" ? "Quản trị" : "Công việc"
  const profileHref = internalUser ? areaHref(internalUser.role, "/ho-so", true) : "/ho-so"
  const navigation = internalUser
    ? [
        ...NAVIGATION.slice(0, 2),
        { href: workspaceHref, route: internalUser.role, label: workspaceLabel },
        { href: profileHref, route: `${internalUser.role}/ho-so`, label: "Hồ sơ" },
      ]
    : NAVIGATION
  const [menuOpen, setMenuOpen] = useState(false)
  const cart = useSyncExternalStore(subscribeProductCart, getProductCartSnapshot, getProductCartSnapshot)
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0)
  const pathname = usePathname()
  const headerRef = useRef<HTMLElement>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)

  const [previousPath, setPreviousPath] = useState(pathname)
  if (previousPath !== pathname) { setPreviousPath(pathname); setMenuOpen(false) }

  useEffect(() => {
    if (!menuOpen) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false)
        toggleRef.current?.focus()
      }
    }
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !headerRef.current?.contains(event.target)) setMenuOpen(false)
    }
    const desktop = window.matchMedia("(min-width: 1600px)")
    const onResize = () => {
      if (desktop.matches) setMenuOpen(false)
    }
    document.addEventListener("keydown", onKeyDown)
    document.addEventListener("pointerdown", onPointerDown)
    desktop.addEventListener("change", onResize)
    return () => {
      document.removeEventListener("keydown", onKeyDown)
      document.removeEventListener("pointerdown", onPointerDown)
      desktop.removeEventListener("change", onResize)
    }
  }, [menuOpen])

  const navigationLinks = (mobile = false) =>
    navigation.map((item) => {
      const active = route === item.route || (route === "don" && item.route === "don-cua-toi")
      return (
        <Link
          key={item.href}
          href={item.href}
          aria-current={active ? "page" : undefined}
          onClick={() => setMenuOpen(false)}
          className={`ch-b-nav-link whitespace-nowrap rounded-lg text-[15px] font-semibold no-underline ${
            mobile ? "flex min-h-12 items-center px-4" : "inline-flex min-h-11 items-center px-3 py-2"
          }`}
          style={
            active
              ? { backgroundColor: "var(--ch-tint-bg)", color: "var(--ch-blue-hover)", fontWeight: 700 }
              : { color: "var(--ch-nav-text)" }
          }
        >
          {item.label}
        </Link>
      )
    })

  return (
    <header
      ref={headerRef}
      id="dau-trang"
      className="sticky top-0 z-40 border-b-[1.5px] bg-[var(--ch-surface)]"
      style={{ borderColor: "var(--ch-line)" }}
    >
      <a
        href="#noi-dung-chinh"
        className="sr-only z-50 rounded-[var(--ch-radius-btn-sm)] bg-[var(--ch-blue)] px-4 py-3 font-semibold text-white focus:not-sr-only focus:absolute focus:top-3 focus:left-4"
      >
        Chuyển đến nội dung chính
      </a>
      <div className="ch-b-container flex min-h-[76px] items-center justify-between gap-4 py-3" style={{ maxWidth: 1440 }}>
        <CustomerBrandLogo />

        <nav aria-label="Điều hướng chính" className="ch-customer-nav hidden items-center gap-0.5 lg:flex">
          {navigationLinks()}
        </nav>

        <div className="flex shrink-0 items-center gap-1 sm:gap-2.5">
          {user ? (
            <>
              <Link
                href={profileHref}
                aria-label={`Hồ sơ của ${user.name}`}
                className="ch-b-nav-link inline-flex size-11 items-center justify-center rounded-[var(--ch-radius-btn-sm)] text-[var(--ch-ink)] no-underline"
              >
                <UserRoundIcon aria-hidden="true" className="size-5" />
              </Link>
              <button
                type="button"
                onClick={onLogout}
                aria-label="Đăng xuất"
                title="Đăng xuất"
                className="ch-b-nav-link hidden size-11 cursor-pointer items-center justify-center rounded-[var(--ch-radius-btn-sm)] border-0 bg-transparent text-[var(--ch-ink)] min-[1600px]:inline-flex"
              >
                <LogOutIcon aria-hidden="true" className="size-5" />
              </button>
            </>
          ) : (
            <Link
              href="/dang-nhap"
              aria-label="Đăng nhập"
              className="ch-b-nav-link inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-lg px-2 text-[15px] font-semibold text-[var(--ch-ink)] no-underline sm:px-3.5"
            >
              <UserRoundIcon aria-hidden="true" className="size-5 min-[480px]:hidden" />
              <span className="hidden min-[480px]:inline">Đăng nhập</span>
            </Link>
          )}

          <Link
            href="/gio-hang"
            aria-label={`Giỏ hàng${cartCount > 0 ? `, ${cartCount} sản phẩm` : ""}`}
            title={`Giỏ hàng${cartCount > 0 ? ` (${cartCount})` : ""}`}
            className="ch-b-nav-link relative inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--ch-radius-btn-sm)] text-[var(--ch-ink)] no-underline"
          >
            <ShoppingCartIcon aria-hidden="true" className="size-5" />
            {cartCount > 0 && (
              <>
                <span
                  aria-hidden="true"
                  className="absolute top-1.5 right-1.5 flex min-w-4 items-center justify-center rounded-full bg-[var(--ch-blue)] px-1 text-[10px] font-bold leading-4 text-white tabular-nums"
                >
                  {cartCount}
                </span>
                <span className="sr-only">{cartCount} sản phẩm</span>
              </>
            )}
          </Link>

          <Link
            href={workspaceHref}
            className="ch-header-booking ch-b-btn-primary min-h-[44px] rounded-[var(--ch-radius-btn-sm)] px-5 py-2.5 text-[15px]"
          >
            <span>{internalUser ? `Vào ${workspaceLabel.toLocaleLowerCase("vi-VN")}` : "Đặt dịch vụ"}</span>
            <ArrowRightIcon aria-hidden="true" className="size-4" strokeWidth={2.2} />
          </Link>

          <button
            ref={toggleRef}
            type="button"
            className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-[var(--ch-radius-btn-sm)] border-[1.5px] bg-[var(--ch-surface)] text-[var(--ch-ink)] min-[1600px]:hidden"
            style={{ borderColor: "var(--ch-input-border)" }}
            aria-label={menuOpen ? "Đóng menu" : "Mở menu"}
            aria-expanded={menuOpen}
            aria-controls="customer-mobile-navigation"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <XIcon aria-hidden="true" className="size-5" /> : <MenuIcon aria-hidden="true" className="size-5" />}
          </button>
        </div>
      </div>

      <nav
        id="customer-mobile-navigation"
        aria-label="Điều hướng trên điện thoại"
        hidden={!menuOpen}
        className="absolute inset-x-0 top-full max-h-[calc(100dvh-5rem)] overflow-y-auto border-b-[1.5px] bg-[var(--ch-surface)] px-4 pt-2 pb-5 min-[1600px]:hidden"
        style={{ borderColor: "var(--ch-line)", boxShadow: "var(--ch-shadow-light)" }}
      >
        <div className="ch-b-container flex flex-col gap-1 px-0">
          {navigationLinks(true)}
          <div className="mt-3 grid grid-cols-2 gap-3 border-t-[1.5px] pt-4" style={{ borderColor: "var(--ch-line)" }}>
            {user ? (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false)
                  onLogout()
                }}
                className="ch-b-btn-ghost min-h-12 px-4 text-sm"
              >
                <LogOutIcon aria-hidden="true" className="size-4" />
                <span>Đăng xuất</span>
              </button>
            ) : (
              <Link
                href="/dang-ky"
                onClick={() => setMenuOpen(false)}
                className="ch-b-btn-ghost min-h-12 px-4 text-sm"
              >
                Tạo tài khoản
              </Link>
            )}
            <Link
              href={workspaceHref}
              onClick={() => setMenuOpen(false)}
              className="ch-b-btn-primary min-h-12 px-4 text-sm"
            >
              {internalUser ? workspaceLabel : "Đặt dịch vụ"}
            </Link>
          </div>
        </div>
      </nav>
    </header>
  )
}
