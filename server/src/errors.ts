export class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}

export const badRequest = (msg: string, code = 'bad_request') => new HttpError(400, code, msg);
export const unauthorized = (msg = 'Authentication required', code = 'unauthorized') =>
  new HttpError(401, code, msg);
export const forbidden = (msg = 'Forbidden', code = 'forbidden') => new HttpError(403, code, msg);
export const notFound = (msg = 'Not found', code = 'not_found') => new HttpError(404, code, msg);
export const conflict = (msg: string, code = 'conflict') => new HttpError(409, code, msg);
