import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import { App } from './App'
import './styles/global.css'

// Bootstrap React with browser routing at the client entry point.
createRoot(document.getElementById('root')!).render(<BrowserRouter><App/></BrowserRouter>)
