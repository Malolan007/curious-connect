import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import { Loader2 } from 'lucide-react'
import { RequireAuth } from '@/components/common/RequireAuth'
import JoinPage from '@/pages/JoinPage'

// Participant screen loads eagerly (phones, weak networks). Presenter screens are split out.
const AdminLayout = lazy(() => import('@/components/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })))
const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const LivePresentationPage = lazy(() => import('@/pages/LivePresentationPage'))
const LoginPage = lazy(() => import('@/pages/LoginPage'))
const ParticipantPage = lazy(() => import('@/pages/ParticipantPage'))
const NotFoundPage = lazy(() => import('@/pages/NotFoundPage'))
const PresentationBuilderPage = lazy(() => import('@/pages/PresentationBuilderPage'))

const Loading = () => (
  <div className="grid min-h-dvh place-items-center"><Loader2 className="size-6 animate-spin text-signal" aria-label="Loading" /></div>
)

export default function App() {
  return (
    <Suspense fallback={<Loading />}>
      <Routes>
        <Route path="/" element={<JoinPage />} />
        <Route path="/join" element={<JoinPage />} />
        <Route path="/play" element={<ParticipantPage />} />
        <Route path="/admin/login" element={<LoginPage />} />
        <Route path="/admin" element={<RequireAuth><AdminLayout /></RequireAuth>}>
          <Route index element={<DashboardPage />} />
        </Route>
        <Route path="/admin/presentations/:presentationId" element={<RequireAuth><PresentationBuilderPage /></RequireAuth>} />
        <Route path="/present/:eventId" element={<RequireAuth><LivePresentationPage /></RequireAuth>} />
        <Route path="*" element={<NotFoundPage />} />
      </Routes>
    </Suspense>
  )
}
