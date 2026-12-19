import { BrowserRouter, Link, Navigate, Route, Routes } from 'react-router-dom'
import { AuthProvider } from './context/AuthContext'
import { useAuth } from './context/useAuth'
import AppLayout from './layouts/AppLayout'
import AuthPage from './pages/AuthPage'
import ProfilePage from './pages/ProfilePage'
import DashboardPage from './pages/DashboardPage'
import IncidentListPage from './pages/IncidentListPage'
import IncidentCreatePage from './pages/IncidentCreatePage'
import IncidentDetailPage from './pages/IncidentDetailPage'
import EngineerWorkloadPage from './pages/EngineerWorkloadPage'
import SlaRiskPage from './pages/SlaRiskPage'
import KnowledgeBasePage from './pages/KnowledgeBasePage'
import KanbanPage from './pages/KanbanPage'
import NotificationsPage from './pages/NotificationsPage'
import ReportsPage from './pages/ReportsPage'
import AssignmentRecommendationsPage from './pages/AssignmentRecommendationsPage'
import './App.css'

function SessionGate({ children }) {
  const { status, error, refreshSession } = useAuth()

  if (status === 'loading') {
    return <main className="session-loading" aria-live="polite">Loading your ResolveOps workspace…</main>
  }

  if (status === 'error') {
    return (
      <main className="session-loading">
        <p role="alert">{error}</p>
        <button type="button" onClick={refreshSession}>Try again</button>
      </main>
    )
  }

  return children
}

function ProtectedRoute({ children }) {
  const { user } = useAuth()
  return user ? children : <Navigate to="/login" replace />
}

function GuestRoute({ children }) {
  const { user } = useAuth()
  return user ? <Navigate to="/" replace /> : children
}

function AdminRoute({ children }) {
  const { user } = useAuth()
  return user?.role === 'Admin' ? children : <Navigate to="/" replace />
}

function NotFound() {
  return (
    <div className="not-found">
      <h1>Page not found</h1>
      <p>The page you’re looking for doesn’t exist or may have moved.</p>
      <Link className="button button-primary" to="/">Return to dashboard</Link>
    </div>
  )
}

function AppRoutes() {
  return (
    <SessionGate>
      <Routes>
        <Route path="/login" element={<GuestRoute><AuthPage mode="login" /></GuestRoute>} />
        <Route path="/register" element={<GuestRoute><AuthPage mode="register" /></GuestRoute>} />
        <Route path="/" element={<ProtectedRoute><AppLayout /></ProtectedRoute>}>
          <Route index element={<DashboardPage />} />
          <Route path="incidents" element={<IncidentListPage />} />
          <Route path="incidents/new" element={<IncidentCreatePage />} />
          <Route path="incidents/:id" element={<IncidentDetailPage />} />
          <Route path="assigned" element={<IncidentListPage assignedOnly />} />
          <Route path="profile" element={<ProfilePage />} />
          <Route path="engineers" element={<AdminRoute><EngineerWorkloadPage /></AdminRoute>} />
          <Route path="reports" element={<AdminRoute><ReportsPage /></AdminRoute>} />
          <Route path="assignments" element={<AdminRoute><AssignmentRecommendationsPage /></AdminRoute>} />
          <Route path="sla-monitor" element={<SlaRiskPage />} />
          <Route path="knowledge" element={<KnowledgeBasePage />} />
          <Route path="kanban" element={<KanbanPage />} />
          <Route path="notifications" element={<NotificationsPage />} />
        </Route>
        <Route path="*" element={<NotFound />} />
      </Routes>
    </SessionGate>
  )
}

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppRoutes />
      </AuthProvider>
    </BrowserRouter>
  )
}

export default App
