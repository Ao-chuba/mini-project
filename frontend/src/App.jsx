import { useEffect, useState } from 'react'
import { Activity, LayoutDashboard, LogOut, User, Utensils } from 'lucide-react'
import { getStoredToken, profileApi, setStoredToken } from './api/client'
import DisclaimerBanner from './components/DisclaimerBanner'
import ActivitiesPage from './pages/ActivitiesPage'
import AuthPage from './pages/AuthPage'
import DashboardPage from './pages/DashboardPage'
import MealsPage from './pages/MealsPage'
import ProfilePage from './pages/ProfilePage'

export default function App() {
  const [token, setToken] = useState(() => getStoredToken())
  const [profile, setProfile] = useState(null)
  const [activeTab, setActiveTab] = useState('dashboard')
  const [loading, setLoading] = useState(Boolean(getStoredToken()))
  const [error, setError] = useState('')

  useEffect(() => {
    if (!token) {
      setProfile(null)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    profileApi
      .get()
      .then((data) => {
        if (!cancelled) {
          setProfile(data)
          setError('')
        }
      })
      .catch((err) => {
        if (!cancelled) {
          if (err.status === 401) {
            setStoredToken(null)
            setToken(null)
          } else {
            setError(err.message || 'Failed to load profile.')
          }
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [token])

  const handleAuthSuccess = (data) => {
    setStoredToken(data.access_token)
    setToken(data.access_token)
  }

  const handleLogout = () => {
    setStoredToken(null)
    setToken(null)
    setProfile(null)
  }

  if (!token) {
    return <AuthPage onAuthSuccess={handleAuthSuccess} />
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold text-slate-900">NutriTrack AI</span>
            <span className="hidden rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 sm:inline">
              Estimates only
            </span>
          </div>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden items-center gap-1 text-slate-600 sm:flex">
              <User className="h-4 w-4" />
              {profile?.email}
            </span>
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="h-3.5 w-3.5" />
              Log out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        <DisclaimerBanner />
        <nav aria-label="Primary" className="flex flex-wrap gap-2 border-b border-slate-200 pb-3">
          <button
            type="button"
            onClick={() => setActiveTab('dashboard')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              activeTab === 'dashboard'
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            <LayoutDashboard className="h-4 w-4" />
            Dashboard
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('meals')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              activeTab === 'meals'
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Utensils className="h-4 w-4" />
            Meals
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('activities')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              activeTab === 'activities'
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            <Activity className="h-4 w-4" />
            Activities
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              activeTab === 'profile'
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'
            }`}
          >
            <User className="h-4 w-4" />
            Profile
          </button>
        </nav>
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </div>
        )}
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
            Loading profile...
          </div>
        ) : activeTab === 'dashboard' ? (
          <DashboardPage onNavigate={setActiveTab} />
        ) : activeTab === 'meals' ? (
          <MealsPage />
        ) : activeTab === 'activities' ? (
          <ActivitiesPage profile={profile} onGoToProfile={() => setActiveTab('profile')} />
        ) : (
          <ProfilePage
            profile={profile}
            onProfileUpdated={setProfile}
            onAccountDeleted={handleLogout}
          />
        )}
      </main>
    </div>
  )
}
