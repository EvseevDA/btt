export const requestTypes = {
  1: 'Первичная регистрация',
  2: 'Внесение изменений',
  3: 'Отмена регистрации',
  4: 'Отмена регистрации',
}

export function canAdmin(permissions) {
  return permissions.some(permission => permission.startsWith('transporter.') ||
    ['account.staff.create', 'organization.registration.decide'].includes(permission))
}

export const isPassenger = session => session?.accountType === 'PASSENGER'
export const isOrganizationAccount = session => session?.accountType === 'ORGANIZATION'
export const canSeeAllOrganizations = session => Boolean(session?.permissions.includes('organization.registration.decide'))
export const canUseCarrierOffice = session => isOrganizationAccount(session) && session.organizations.length > 0

export function canOpenSection(section, session) {
  switch (section) {
    case 'trips': return true
    case 'tickets': return isPassenger(session)
    case 'organizations': return isOrganizationAccount(session) || canSeeAllOrganizations(session)
    case 'carrier': return canUseCarrierOffice(session)
    case 'certificates': return canUseCarrierOffice(session) || Boolean(session && canAdmin(session.permissions))
    case 'admin': return Boolean(session && canAdmin(session.permissions))
    default: return false
  }
}

export const organizationPermissions = {
  CONFIRM_MEMBERS: 'Добавлять сотрудников',
  SUBMIT_INITIAL_REGISTRATION: 'Подавать заявления на регистрацию',
  SUBMIT_AMENDMENT: 'Подавать заявления на изменение',
  SUBMIT_CANCELLATION: 'Подавать заявления на отмену',
  PUBLISH_TRIPS: 'Публиковать рейсы',
}

export const submissionPermission = {
  1: 'SUBMIT_INITIAL_REGISTRATION',
  2: 'SUBMIT_AMENDMENT',
  3: 'SUBMIT_CANCELLATION',
}

export const isOrganizationRepresentative = member => member?.role === 'REPRESENTATIVE'

export function hasOrganizationPermission(member, permission) {
  return isOrganizationRepresentative(member) || Boolean(member?.permissions?.includes(permission))
}
