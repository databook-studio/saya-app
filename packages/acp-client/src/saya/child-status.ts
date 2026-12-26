export const CHILD_STATUSES = ['running', 'done', 'failed', 'cancelled'] as const
export type ChildStatus = (typeof CHILD_STATUSES)[number]
