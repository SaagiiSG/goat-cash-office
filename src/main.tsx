import { StrictMode, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.tsx'

const BotGallery = lazy(() => import('./dev/BotGallery').then((m) => ({ default: m.BotGallery })))
const gallery = import.meta.env.DEV && new URLSearchParams(location.search).has('gallery')

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {gallery ? (
      <Suspense>
        <BotGallery />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>,
)
