import { useOffice } from '@/state/useOffice'
import { OfficeUI } from '@/ui/OfficeUI'

export default function App() {
  return <OfficeUI api={useOffice()} />
}
