import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { enterRoute, Root } from './routes'
import './styles/global.css'

// The homepage is the realtime-water dive, with the four detail pages beside it (see ./routes); the earlier homepage
// and test pages are no longer served.
const route = enterRoute()

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Root route={route} />
  </StrictMode>,
)
