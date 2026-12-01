export function customerAssigneeLabel(staffId: string | undefined, users: { id: string; role: string; name: string }[], apiEnabled: boolean) {
  if (!staffId) return 'Chưa có nhân viên được phân công.'
  // API staffId is employees.id; browser users contain users.id. These are different namespaces.
  if (apiEnabled) return 'Đã phân công đội thực hiện.'
  return users.find(user => user.id === staffId && user.role === 'staff')?.name || 'Đã phân công nhân viên.'
}
