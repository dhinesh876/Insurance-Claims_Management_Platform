/** An expected API failure with an HTTP status and optional field-level details. */
export class HttpError extends Error {
  constructor(public status: number, message: string, public details?: Record<string, string>) { super(message) }
}
