import "@fontsource/be-vietnam-pro/400.css"
import "@fontsource/be-vietnam-pro/500.css"
import "@fontsource/be-vietnam-pro/600.css"
import "@fontsource/be-vietnam-pro/700.css"
import "@fontsource/be-vietnam-pro/800.css"
import "./globals.css"
import "../../../packages/ui/src/portal.css"
import "./customer.css"
import { Toaster } from "sonner"

export const metadata = {
  title: "CleanHome — Nhẹ việc nhà, thêm thời gian cho bạn",
  description: "Khám phá dịch vụ tại nhà, xem giá và phạm vi công việc, chọn lịch phù hợp cùng CleanHome.",
}

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="vi">
      <body>
        {children}
        <Toaster richColors position="top-center" />
      </body>
    </html>
  )
}
