import { AuthBffError } from './auth-core.mjs'

const object = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const invalid = () => { throw new AuthBffError(502, 'STAFF_INVALID_RESPONSE', 'Chưa thể đọc hồ sơ nhân viên. Vui lòng thử lại hoặc liên hệ người quản lý.') }
const text = (value, max) => typeof value === 'string' && value.trim().length > 0 && value.length <= max
const date = value => value === null || (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
  && Number.isFinite(Date.parse(value + 'T00:00:00Z')) && new Date(value + 'T00:00:00Z').toISOString().slice(0, 10) === value)
const identifier = value => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value) && BigInt(value) <= 9223372036854775807n

export function parseStaffProfile(payload) {
  if (!object(payload) || payload.timezone !== 'Asia/Ho_Chi_Minh' || !object(payload.data)) invalid()
  const data = payload.data, employee = data.employee, branch = data.branch
  if (!text(data.fullName, 100) || !text(data.phone, 20) || !object(employee)
    || !text(employee.status, 20) || !text(employee.verificationStatus, 20)
    || !Number.isSafeInteger(employee.experienceYears) || employee.experienceYears < 0
    || typeof employee.responseRate !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(employee.responseRate) || Number(employee.responseRate) > 100
    || !object(branch) || !identifier(branch.id) || !text(branch.name, 150) || !text(branch.addressText, 20000)
    || !Array.isArray(data.skills) || data.skills.length > 100
    || !Array.isArray(data.certificates) || data.certificates.length > 100) invalid()
  const skills = data.skills.map(skill => {
    if (!object(skill) || !text(skill.name, 100) || !text(skill.level, 20)) invalid()
    return { name: skill.name, level: skill.level }
  })
  const certificates = data.certificates.map(certificate => {
    if (!object(certificate) || !text(certificate.skillName, 100) || typeof certificate.issuedAt !== 'string' || !date(certificate.issuedAt)
      || !date(certificate.expiresAt) || !text(certificate.verificationStatus, 20)) invalid()
    return {
      skillName: certificate.skillName,
      issuedAt: certificate.issuedAt,
      expiresAt: certificate.expiresAt,
      verificationStatus: certificate.verificationStatus,
    }
  })
  return {
    data: {
      fullName: data.fullName,
      phone: data.phone,
      employee: {
        status: employee.status,
        verificationStatus: employee.verificationStatus,
        experienceYears: employee.experienceYears,
        responseRate: employee.responseRate,
      },
      branch: { id: branch.id, name: branch.name, addressText: branch.addressText },
      skills,
      certificates,
    },
    timezone: 'Asia/Ho_Chi_Minh',
  }
}
