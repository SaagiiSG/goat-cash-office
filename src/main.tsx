import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'
import { TooltipProvider } from '@/components/ui/tooltip'
import { Toaster } from '@/components/ui/sonner'

// Follow the system's light/dark appearance (no app-level switch).
const dark = matchMedia('(prefers-color-scheme: dark)')
const applyTheme = () => document.documentElement.classList.toggle('dark', dark.matches)
applyTheme()
dark.addEventListener('change', applyTheme)

const BotGallery = lazy(() => import('./dev/BotGallery').then((m) => ({ default: m.BotGallery })))
const OfficePreview = lazy(() => import('./dev/OfficePreview').then((m) => ({ default: m.OfficePreview })))
const params = new URLSearchParams(location.search)
const UiPreview = lazy(() => import('./dev/UiPreview').then((m) => ({ default: m.UiPreview })))
const gallery = import.meta.env.DEV && params.has('gallery')
const uiPreview = import.meta.env.DEV && params.has('ui')
const office = import.meta.env.DEV && params.has('office')
const BuildingPreview = lazy(() => import('./dev/BuildingPreview').then((m) => ({ default: m.BuildingPreview })))
const building = import.meta.env.DEV && params.has('building')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {gallery || office || building ? (
      <Suspense>{gallery ? <BotGallery /> : building ? <BuildingPreview /> : <OfficePreview />}</Suspense>
    ) : uiPreview ? (
      <TooltipProvider>
        <Suspense>
          <UiPreview />
        </Suspense>
      </TooltipProvider>
    ) : (
      <TooltipProvider>
        <App />
        <Toaster />
      </TooltipProvider>
    )}
  </StrictMode>,
)
