export const requestTypes = {
  1: 'Первичная регистрация',
  2: 'Внесение изменений',
  3: 'Отмена по инициативе перевозчика',
  4: 'Отмена по инициативе администрации',
}

export function canAdmin(permissions) {
  return permissions.some(permission => permission.startsWith('transporter.') ||
    ['account.staff.create', 'organization.registration.decide', 'catalog.routes.create'].includes(permission))
}

export const organizationPermissions = {
  CONFIRM_MEMBERS: 'Подтверждать вступление сотрудников',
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
