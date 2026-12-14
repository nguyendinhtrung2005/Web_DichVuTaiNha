"use client"

import Link from "next/link"
import { ArrowUpRightIcon, SparklesIcon } from "lucide-react"
import { areaHref, useAreaRoutes } from "@/components/shared/area-routes"
import { useData } from "../../common"

const LINK_GROUPS = [
  {
    title: "Dịch vụ",
    links: [
      { href: "/dich-vu", label: "Khám phá dịch vụ" },
      { href: "/dat-dich-vu", label: "Đặt lịch dọn dẹp" },
      { href: "/#quy-trinh", label: "Quy trình đặt lịch" },
    ],
  },
  {
    title: "Tài khoản",
    links: [
      { href: "/don-cua-toi", label: "Lịch dịch vụ" },
      { href: "/don-san-pham", label: "Đơn sản phẩm" },
      { href: "/lich-su", label: "Lịch sử dịch vụ" },
      { href: "/ho-so", label: "Hồ sơ cá nhân" },
    ],
  },
  {
    title: "Tìm hiểu thêm",
    links: [
      { href: "/#cau-hoi-thuong-gap", label: "Câu hỏi thường gặp" },
      { href: "/dang-nhap", label: "Đăng nhập" },
      { href: "/dang-ky", label: "Tạo tài khoản" },
    ],
  },
]

export function SiteFooter() {
  const { user } = useData()
  const { unified } = useAreaRoutes()
  const internalUser = unified && user && user.role !== "customer" ? user : null
  const groups = internalUser
    ? LINK_GROUPS.map((group) =>
        group.title === "Tài khoản"
          ? {
              ...group,
              links: [
                {
                  href: areaHref(internalUser.role, "/", true),
                  label: internalUser.role === "admin" ? "Khu vực quản trị" : "Khu vực nhân viên",
                },
                { href: areaHref(internalUser.role, "/ho-so", true), label: "Hồ sơ cá nhân" },
              ],
            }
          : group
      )
    : LINK_GROUPS

  return (
    <footer className="ch-customer-footer">
      <div className="ch-b-container grid gap-10 pt-14 pb-10 sm:grid-cols-2 lg:grid-cols-5 lg:gap-8">
        <div className="flex flex-col items-start gap-4 sm:col-span-2">
          <Link
            href="/"
            className="inline-flex min-h-11 items-center gap-2.5 rounded-[var(--ch-radius-btn-sm)] text-[20px] font-extrabold text-[var(--ch-ink)] no-underline"
          >
            <span
              className="flex size-9 shrink-0 items-center justify-center rounded-[var(--ch-radius-btn-sm)] text-white"
              style={{ backgroundColor: "var(--ch-blue)" }}
            >
              <SparklesIcon aria-hidden="true" className="size-5" strokeWidth={2} />
            </span>
            <span>CleanHome</span>
          </Link>
          <p className="m-0 max-w-xs text-sm leading-[1.6]" style={{ color: "var(--ch-muted-b)" }}>
            Đặt và theo dõi dịch vụ tại nhà một cách rõ ràng, thuận tiện.
          </p>
        </div>

        {groups.map((g) => (
          <nav key={g.title} aria-label={`Footer — ${g.title}`}>
            <h2
              className="m-0 mb-3 text-[13px] font-bold tracking-[0.08em] uppercase"
              style={{ color: "var(--ch-blue-hover)" }}
            >
              {g.title}
            </h2>
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {g.links.map((l) => (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    className="inline-flex min-h-11 items-center text-[15px] font-semibold text-[var(--ch-ink)] no-underline transition-colors hover:text-[var(--ch-blue-hover)] hover:underline hover:underline-offset-4"
                  >
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div className="border-t-[1.5px]" style={{ borderColor: "var(--ch-line)" }}>
        <div
          className="ch-b-container flex flex-col gap-3 py-6 text-[13px] sm:flex-row sm:items-center sm:justify-between"
          style={{ color: "var(--ch-muted-b)" }}
        >
          <p className="m-0">© {new Date().getFullYear()} CleanHome. Đặt dịch vụ tại nhà rõ ràng từng bước.</p>
          <Link
            href="#dau-trang"
            className="inline-flex min-h-11 w-fit items-center gap-1.5 font-semibold text-[var(--ch-ink)] no-underline transition-colors hover:text-[var(--ch-blue-hover)] hover:underline hover:underline-offset-4"
          >
            <span>Về đầu trang</span>
            <ArrowUpRightIcon aria-hidden="true" className="size-4" />
          </Link>
        </div>
      </div>
    </footer>
  )
}
