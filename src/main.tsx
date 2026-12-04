import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const BotGallery = lazy(() => import('./dev/BotGallery').then((m) => ({ default: m.BotGallery })))
const OfficePreview = lazy(() => import('./dev/OfficePreview').then((m) => ({ default: m.OfficePreview })))
const params = new URLSearchParams(location.search)
const gallery = import.meta.env.DEV && params.has('gallery')
const office = import.meta.env.DEV && params.has('office')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {gallery || office ? (
      <Suspense>{gallery ? <BotGallery /> : <OfficePreview />}</Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
