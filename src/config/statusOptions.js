// Allowed status and role values used by the admin statistics endpoint.
// Keeping them in one file means the counts and the charts always match.

export const USER_ROLES = ['customer', 'technician', 'admin'];

export const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];

export const BOOKING_STATUSES = [
  'requested',
  'accepted',
  'in-progress',
  'completed',
  'rejected',
  'cancelled',
];
