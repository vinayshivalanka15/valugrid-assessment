import axios from 'axios'
export type Session = {
  token: string
  user: { id: number; email: string; role: string }
}
export type Tower = {
  id: number
  name: string
  number: number
  baseRate: string
}
export type Phase = {
  id: number
  name: string
  status: string
  sold: number
  _count: { units: number }
  autoReleasePercent: string | null
  releasedAt: string | null
  releaseMethod: string | null
}
export type Project = {
  id: number
  name: string
  code: string
  location: string
  towers: Tower[]
  phases: Phase[]
}
export type Unit = {
  id: number
  code: string
  towerId: number
  releasePhaseId: number
  tower: Tower
  releasePhase: Phase
  floorNumber: number
  unitNumber: number
  bhk: string
  carpetArea: string
  basePrice: string
  listPrice: string
  priceId: number
  view: string
  facing: string
  status: string
  isCorner: boolean
  mine: boolean
  expiresAt?: string
}
export const labels: Record<string, string> = {
  AVAILABLE: 'Available',
  ON_HOLD: 'On hold',
  BOOKED: 'Booked',
  BLOCKED: 'Blocked',
  CANCELLED: 'Cancelled',
}
export const inventory = (token: string) =>
  axios.create({
    baseURL: '/api/inventory',
    headers: { Authorization: 'Bearer ' + token },
    timeout: 12000,
  })
export function message(e: unknown) {
  return axios.isAxiosError(e)
    ? (e.response?.data?.error ?? 'Unable to reach ValuGrid. Try again.')
    : 'Please try again.'
}
