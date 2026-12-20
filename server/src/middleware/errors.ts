import type { ErrorRequestHandler } from 'express'
import { ZodError } from 'zod'

export const handleError: ErrorRequestHandler = (
  error,
  _request,
  response,
  next,
) => {
  if (response.headersSent) return next(error)
  if (error instanceof ZodError)
    return response
      .status(400)
      .json({
        error:
          'Check ' +
          error.issues.map((i) => i.path.join('.') || 'input').join(', '),
      })
  if (error?.code === 'P2025')
    return response.status(404).json({ error: 'Record not found' })
  if (['P2002', 'P2003', 'P2034'].includes(error?.code))
    return response
      .status(409)
      .json({ error: 'Conflicting record or relationship' })
  const status = error?.status
  if (Number.isInteger(status) && status >= 400 && status < 500) {
    response
      .status(status)
      .json({ error: error.publicMessage ?? 'Invalid request' })
    return
  }
  response.status(500).json({ error: 'Internal server error' })
}
