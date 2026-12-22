import { useContext } from 'react'
import { CustomerLocationContext } from './customerLocation.context'

export function useCustomerLocation() {
  const context = useContext(CustomerLocationContext)
  if (!context) throw new Error('useCustomerLocation must be used within CustomerLocationProvider')
  return context
}
