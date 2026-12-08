import { useEffect, useState } from 'react'
import { Activity, LayoutDashboard, LogOut, User, Utensils } from 'lucide-react'
import { getStoredToken, profileApi, setStoredToken } from './api/client'
import ThemeToggle from './components/ThemeToggle'
import ActivitiesPage from './pages/ActivitiesPage'
import AuthPage from './pages/AuthPage'
import DashboardPage from './pages/DashboardPage'
import MealsPage from './pages/MealsPage'
import ProfilePage from './pages/ProfilePage'

function getInitialTheme() {
  try {
    const saved = localStorage.getItem('theme')
    if (saved === 'light' || saved === 'dark') return saved
  } catch {
    // ignore storage errors
  }
  return 'dark'
}

export default function App() {
  const [token, setToken] = useState(() => getStoredToken())
  const [profile, setProfile] = useState(null)
  const [activeTab, setActiveTab] = useState('dashboard')
  const [theme, setTheme] = useState(getInitialTheme)
  const [loading, setLoading] = useState(Boolean(getStoredToken()))
  const [error, setError] = useState('')

  useEffect(() => {
    const isDark = theme === 'dark'
    document.documentElement.classList.toggle('dark', isDark)
    try {
      localStorage.setItem('theme', theme)
    } catch {
      // ignore storage errors
    }
  }, [theme])

  const toggleTheme = () => setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'))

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
    return <AuthPage onAuthSuccess={handleAuthSuccess} theme={theme} onToggleTheme={toggleTheme} />
  }

  const navItems = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'meals', label: 'Meals', icon: Utensils },
    { id: 'activities', label: 'Activities', icon: Activity },
    { id: 'profile', label: 'Profile', icon: User },
  ]

  return (
    <div className="min-h-screen overflow-x-hidden bg-slate-50 text-slate-900 dark:bg-neutral-950 dark:text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/95 backdrop-blur dark:border-neutral-800 dark:bg-neutral-950/95">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-2 px-3 py-3 sm:px-4">
          <div className="flex items-center gap-2">
            <span className="inline-flex h-2.5 w-2.5 rounded-full bg-emerald-500 ring-2 ring-orange-500/70" />
            <span className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
              NutriTrack AI
            </span>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <span className="hidden max-w-[180px] truncate items-center gap-1 text-slate-600 md:flex dark:text-zinc-400">
              <User className="h-4 w-4 shrink-0 text-emerald-500" />
              {profile?.email}
            </span>
            <ThemeToggle theme={theme} onToggle={toggleTheme} />
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 sm:px-3 dark:border-neutral-800 dark:bg-neutral-900 dark:text-zinc-200 dark:hover:border-orange-500/40 dark:hover:bg-neutral-800"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Log out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl space-y-4 px-3 py-4 sm:space-y-5 sm:px-4 sm:py-6">
        <nav
          aria-label="Primary"
          className="grid grid-cols-4 gap-1.5 border-b border-slate-200 pb-3 sm:flex sm:flex-wrap sm:gap-2 dark:border-neutral-800"
        >
          {navItems.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`inline-flex min-h-[42px] flex-col items-center justify-center gap-1 rounded-xl px-2 py-1.5 text-[11px] font-medium transition sm:min-h-[40px] sm:flex-row sm:gap-1.5 sm:rounded-lg sm:px-3.5 sm:py-2 sm:text-sm ${
                  active
                    ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-neutral-950 dark:font-semibold'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 dark:border-neutral-800 dark:bg-neutral-900 dark:text-zinc-300 dark:hover:border-orange-500/40 dark:hover:text-white'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span className="truncate">{label}</span>
              </button>
            )
          })}
        </nav>
        {error && (
          <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700 dark:border-red-500/40 dark:bg-red-950/40 dark:text-red-300">
            {error}
          </div>
        )}
        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500 dark:border-neutral-800 dark:bg-neutral-900 dark:text-zinc-400">
            Loading profile...
          </div>
        ) : activeTab === 'dashboard' ? (
          <DashboardPage onNavigate={setActiveTab} theme={theme} />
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
