import type { CleaningType, Service, ServiceGroup } from "./types"
import { SERVICE_GROUP_LABEL } from "./config"

export const SERVICE_GROUPS: ServiceGroup[] = ["ve-sinh-phong-tro", "ve-sinh-nha-o", "cham-soc", "bao-duong"]
export const CLEANING_TYPE_LABEL: Record<CleaningType, string> = {
  "phong-tro": "Vệ sinh phòng trọ",
  "nha-gia-dinh": "Vệ sinh nhà ở gia đình",
  khac: "Vệ sinh khác",
}
type TaxonomyService = Pick<Service, "id" | "name" | "category"> & Pick<Partial<Service>, "group" | "categoryName" | "cleaningType">

export function normalizeServiceSearch(value: string) {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase().trim().replace(/[-_\s]+/g, " ")
}

/** Read-time compatibility only: never rewrite legacy IDs, categories or saved snapshots. */
export function serviceGroupOf(service: TaxonomyService): ServiceGroup {
  if (service.group === "ve-sinh-phong-tro" || service.group === "ve-sinh-nha-o" || service.group === "cham-soc" || service.group === "bao-duong") return service.group
  if (service.group === "cham-soc" || service.group === "bao-duong") return service.group
  const category = normalizeServiceSearch(service.categoryName || "")
  const categoryGroup: Record<string, ServiceGroup> = {
    "ve sinh phong tro": "ve-sinh-phong-tro",
    "ve sinh nha o": "ve-sinh-nha-o",
    "cham soc": "cham-soc",
    "bao duong": "bao-duong",
  }
  if (categoryGroup[category]) return categoryGroup[category]
  if (service.group === "ve-sinh") return service.cleaningType === "phong-tro" ? "ve-sinh-phong-tro" : "ve-sinh-nha-o"
  const source = normalizeServiceSearch((service.categoryName || service.category) + " " + service.name)
  if (source.includes("phong tro")) return "ve-sinh-phong-tro"
  if (source.includes("sofa") || source.includes("cham soc")) return "cham-soc"
  if (source.includes("bao duong") || source.includes("thiet bi") || source.includes("may lanh") || source.includes("may giat")) return "bao-duong"
  return "ve-sinh-nha-o"
}
export function cleaningTypeOf(service: TaxonomyService): CleaningType | undefined {
  const group = serviceGroupOf(service)
  if (group === "ve-sinh-phong-tro") return "phong-tro"
  if (group !== "ve-sinh-nha-o") return undefined
  if (service.cleaningType && Object.hasOwn(CLEANING_TYPE_LABEL, service.cleaningType)) return service.cleaningType
  const source = normalizeServiceSearch((service.categoryName || "") + " " + service.name)
  if (source.includes("nha gia dinh") || source.includes("nha o gia dinh")) return "nha-gia-dinh"
  return "nha-gia-dinh"
}
export const serviceGroupLabel = (service: TaxonomyService) => SERVICE_GROUP_LABEL[serviceGroupOf(service)]
export const serviceRequiresHouseDetails = (service: TaxonomyService) => ["phong-tro", "nha-gia-dinh"].includes(cleaningTypeOf(service) || "")

export function filterCustomerServices(services: Service[], { query = "", group = "", cleaningType = "" }: { query?: string; group?: string; cleaningType?: string } = {}) {
  const terms = normalizeServiceSearch(query).split(" ").filter(Boolean)
  return services.filter((service) => {
    const matchesGroup = !group || (group === "ve-sinh" ? ["ve-sinh-phong-tro", "ve-sinh-nha-o"].includes(serviceGroupOf(service)) : serviceGroupOf(service) === group)
    if (service.status !== "active" || !matchesGroup || (cleaningType && cleaningTypeOf(service) !== cleaningType)) return false
    const type = cleaningTypeOf(service)
    const source = normalizeServiceSearch([service.name, service.shortDesc, service.description, service.categoryName || "", serviceGroupLabel(service), type ? CLEANING_TYPE_LABEL[type] : ""].join(" "))
    return terms.every((term) => source.includes(term))
  })
}
