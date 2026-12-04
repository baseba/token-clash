import { HttpException } from '@nestjs/common';

export const errorBody = (message: string) => ({ error: message });

export class HttpError extends HttpException {
  constructor(status: number, message: string) {
    super(errorBody(message), status);
  }
}
