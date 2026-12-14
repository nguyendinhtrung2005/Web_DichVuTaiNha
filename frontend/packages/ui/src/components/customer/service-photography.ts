import type { Service } from "@/lib/types"

export const HOME_PHOTO = "/images/photography/home-daylight.jpg"
export const CARE_PHOTO = "/images/photography/window-care.jpg"
export const KITCHEN_PHOTO = "/images/photography/kitchen-care.jpg"

// Replace only the bundled illustration assets. Catalog-uploaded images stay intact.
const BUNDLED_PHOTOS: Record<string, string> = {
  "/images/don-nha-theo-gio.png": KITCHEN_PHOTO,
  "/images/tong-ve-sinh.png": CARE_PHOTO,
  "/images/ve-sinh-sofa.png": HOME_PHOTO,
  "/images/ve-sinh-nem.png": HOME_PHOTO,
  "/images/ve-sinh-may-lanh.png": HOME_PHOTO,
  "/images/sau-xay-dung.png": HOME_PHOTO,
}

export function servicePhoto(service: Pick<Service, "image">) {
  return BUNDLED_PHOTOS[service.image] || service.image || "/placeholder.svg"
}

export function serviceGallery(service: Pick<Service, "image" | "name">) {
  const primary = servicePhoto(service)
  return [
    { src: primary, alt: service.name, caption: "Ảnh minh họa dịch vụ" },
    { src: HOME_PHOTO, alt: "Phòng khách thoáng sáng với nội thất gỗ và cây xanh", caption: "Không gian sống gọn gàng" },
    { src: CARE_PHOTO, alt: "Lau kính cửa sổ bằng khăn và bình xịt", caption: "Chăm sóc từng góc nhỏ" },
    { src: KITCHEN_PHOTO, alt: "Lau sạch bề mặt bếp bằng miếng bọt biển và găng tay", caption: "Chăm chút không gian bếp" },
  ].filter((photo, index, photos) => photos.findIndex((item) => item.src === photo.src) === index)
}
