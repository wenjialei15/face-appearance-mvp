export type Result =
  | { status: 'pending' }
  | { status: 'success' | 'uncertain' | 'error'; title: string; details: string[] };

export const uncertain = (message: string): Result =>
  ({ status: 'uncertain', title: '无法判断', details: [message] });

export const failed = (title: string, message: string): Result =>
  ({ status: 'error', title, details: [message] });
