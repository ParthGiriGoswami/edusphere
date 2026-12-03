import React, { useEffect, useState } from 'react';
import { Bell, LogOut, Moon, Sun, User } from 'lucide-react';
import { AuthModal } from './components/AuthModal';
import { CatalogView } from './components/CatalogView';
import { CourseWorkspace } from './components/CourseWorkspace';
import { CertificatesView } from './components/CertificatesView';
import { StudioView } from './components/StudioView';
import { AnalyticsGovernanceView } from './components/AnalyticsGovernanceView';
import { apiRequest, setApiToken } from './lib/api';
import type { CourseSummary, NotificationItem, SafeUser } from './types';

type ActiveView = 'catalog' | 'workspace' | 'certificates' | 'studio' | 'analytics';

export default function App() {
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    if (typeof document !== 'undefined') {
      return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
    }
    return 'light';
  });

  const [user, setUser] = useState<SafeUser | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [activeView, setActiveView] = useState<ActiveView>('catalog');
  const [selectedCourseId, setSelectedCourseId] = useState<string>('crs-dist-sys');
  const [courses, setCourses] = useState<CourseSummary[]>([]);
  const [loadingCourses, setLoadingCourses] = useState(true);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    document.documentElement.classList.toggle('dark', next === 'dark');
    try {
      localStorage.setItem('edusphere-theme', next);
    } catch {
      // Ignore storage failures in restricted contexts
    }
  };

  const fetchCourses = async (currentUser: SafeUser | null = user) => {
    setLoadingCourses(true);
    try {
      const includeDrafts =
        currentUser && ['instructor', 'course_author', 'administrator'].includes(currentUser.role)
          ? '?includeDrafts=true'
          : '';
      const res = await apiRequest<{ courses: CourseSummary[] }>(`/v1/courses${includeDrafts}`);
      setCourses(res.courses);
    } catch {
      setCourses([]);
    } finally {
      setLoadingCourses(false);
    }
  };

  const fetchNotifications = async (currentUser: SafeUser | null = user) => {
    if (!currentUser) {
      setNotifications([]);
      return;
    }
    try {
      const res = await apiRequest<{ notifications: NotificationItem[] }>('/v1/notifications');
      setNotifications(res.notifications);
    } catch {
      setNotifications([]);
    }
  };

  useEffect(() => {
    fetchCourses(null);
  }, []);

  const handleAuthenticated = async (loggedInUser: SafeUser, token: string) => {
    setApiToken(token);
    setUser(loggedInUser);
    await Promise.all([fetchCourses(loggedInUser), fetchNotifications(loggedInUser)]);
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/v1/auth/logout', { method: 'POST' });
    } catch {
      // Ignore logout error
    }
    setApiToken(null);
    setUser(null);
    setNotifications([]);
    setNotifOpen(false);
    if (activeView === 'studio' || activeView === 'analytics') {
      setActiveView('catalog');
    }
    await fetchCourses(null);
  };

  const markNotifRead = async (id: string) => {
    try {
      await apiRequest(`/v1/notifications/${id}/read`, { method: 'POST' });
      setNotifications((prev) =>
        prev.map((n) => (n.id === id ? { ...n, read_at: new Date().toISOString() } : n))
      );
    } catch {
      // Ignore
    }
  };

  const isStaff = user && ['instructor', 'course_author', 'assessor', 'administrator'].includes(user.role);
  const unreadCount = notifications.filter((n) => !n.read_at).length;

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100 transition-colors duration-200">
      {/* 3-Zone Top Navigation Bar */}
      <header className="no-print sticky top-0 z-40 border-b border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-8">
          {/* Zone 1: Single-element Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveView('catalog')}
            className="font-display text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 whitespace-nowrap shrink-0"
          >
            EduSphere
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-400">
            <button
              type="button"
              onClick={() => setActiveView('catalog')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeView === 'catalog'
                  ? 'border-sky-600 dark:border-sky-400 text-slate-900 dark:text-slate-100'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Catalog
            </button>
            <button
              type="button"
              onClick={() => {
                if (!selectedCourseId && courses[0]) setSelectedCourseId(courses[0].id);
                setActiveView('workspace');
              }}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeView === 'workspace'
                  ? 'border-sky-600 dark:border-sky-400 text-slate-900 dark:text-slate-100'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Workspace
            </button>
            <button
              type="button"
              onClick={() => setActiveView('certificates')}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                activeView === 'certificates'
                  ? 'border-sky-600 dark:border-sky-400 text-slate-900 dark:text-slate-100'
                  : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
              }`}
            >
              Certificates
            </button>
            {isStaff && (
              <button
                type="button"
                onClick={() => setActiveView('studio')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  activeView === 'studio'
                    ? 'border-sky-600 dark:border-sky-400 text-slate-900 dark:text-slate-100'
                    : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Studio
              </button>
            )}
            {isStaff && (
              <button
                type="button"
                onClick={() => setActiveView('analytics')}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  activeView === 'analytics'
                    ? 'border-sky-600 dark:border-sky-400 text-slate-900 dark:text-slate-100'
                    : 'border-transparent hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                Analytics
              </button>
            )}
          </nav>

          {/* Zone 3: Theme Switcher + Primary Account Action */}
          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {user && (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setNotifOpen((o) => !o)}
                  aria-label="Notifications"
                  className="relative p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="sr-only">{unreadCount} unread notifications</span>
                  )}
                </button>
                {unreadCount > 0 && (
                  <span className="pointer-events-none absolute -top-1 -right-1 text-[10px] font-mono font-semibold bg-sky-600 text-white rounded px-1 tabular-nums">
                    {unreadCount}
                  </span>
                )}

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-4 space-y-3 z-50">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>Notifications</span>
                      <span className="font-mono tabular-nums text-slate-500">{unreadCount} unread</span>
                    </div>
                    {notifications.length === 0 ? (
                      <p className="text-xs text-slate-500">No notifications yet.</p>
                    ) : (
                      <div className="space-y-2 max-h-64 overflow-y-auto">
                        {notifications.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            onClick={() => markNotifRead(n.id)}
                            className={`w-full text-left rounded-lg border p-2.5 text-xs transition-colors ${
                              n.read_at
                                ? 'border-slate-100 dark:border-slate-800 opacity-70'
                                : 'border-sky-200 dark:border-sky-900 bg-sky-50/50 dark:bg-sky-950/30'
                            }`}
                          >
                            <div className="font-medium text-slate-900 dark:text-slate-100">{n.title}</div>
                            <div className="text-slate-600 dark:text-slate-400 mt-0.5">{n.body}</div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {user ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-1.5 text-xs font-medium text-slate-900 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
                >
                  <User className="w-3.5 h-3.5 text-sky-600 dark:text-sky-400" />
                  <span>{user.name}</span>
                  <span className="text-slate-400 hidden sm:inline">· {user.role.replace('_', ' ')}</span>
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Sign out"
                  title="Sign out"
                  className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="rounded-lg bg-sky-600 hover:bg-sky-700 dark:bg-sky-500 dark:hover:bg-sky-400 text-white dark:text-slate-950 px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            )}
          </div>
        </div>

        {/* Mobile Nav Strip */}
        <div className="md:hidden border-t border-slate-200 dark:border-slate-800 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
          <button
            type="button"
            onClick={() => setActiveView('catalog')}
            className={`whitespace-nowrap shrink-0 ${
              activeView === 'catalog' ? 'text-sky-600 dark:text-sky-400' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Catalog
          </button>
          <button
            type="button"
            onClick={() => setActiveView('workspace')}
            className={`whitespace-nowrap shrink-0 ${
              activeView === 'workspace' ? 'text-sky-600 dark:text-sky-400' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Workspace
          </button>
          <button
            type="button"
            onClick={() => setActiveView('certificates')}
            className={`whitespace-nowrap shrink-0 ${
              activeView === 'certificates' ? 'text-sky-600 dark:text-sky-400' : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            Certificates
          </button>
          {isStaff && (
            <>
              <button
                type="button"
                onClick={() => setActiveView('studio')}
                className={`whitespace-nowrap shrink-0 ${
                  activeView === 'studio' ? 'text-sky-600 dark:text-sky-400' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Studio
              </button>
              <button
                type="button"
                onClick={() => setActiveView('analytics')}
                className={`whitespace-nowrap shrink-0 ${
                  activeView === 'analytics' ? 'text-sky-600 dark:text-sky-400' : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Analytics
              </button>
            </>
          )}
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {activeView === 'catalog' && (
          <CatalogView
            courses={courses}
            user={user}
            loading={loadingCourses}
            onOpenCourse={(id) => {
              setSelectedCourseId(id);
              setActiveView('workspace');
            }}
            onRefresh={() => fetchCourses(user)}
            onRequestAuth={() => setAuthModalOpen(true)}
          />
        )}

        {activeView === 'workspace' && (
          <CourseWorkspace
            courseId={selectedCourseId}
            user={user}
            onBack={() => setActiveView('catalog')}
            onRequestAuth={() => setAuthModalOpen(true)}
            onCertificateIssued={() => {
              fetchCourses(user);
              fetchNotifications(user);
            }}
          />
        )}

        {activeView === 'certificates' && (
          <CertificatesView user={user} onRequestAuth={() => setAuthModalOpen(true)} />
        )}

        {activeView === 'studio' && user && isStaff && (
          <StudioView
            user={user}
            courses={courses}
            onCoursesChanged={() => fetchCourses(user)}
          />
        )}

        {activeView === 'analytics' && user && isStaff && (
          <AnalyticsGovernanceView user={user} />
        )}
      </main>

      <footer className="no-print border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-500 dark:text-slate-400">
          <span>EduSphere Learning Management, Authoring &amp; Assessment Platform</span>
          <div className="flex items-center gap-4">
            <a href="/api/health" target="_blank" rel="noreferrer" className="hover:text-slate-900 dark:hover:text-slate-200">
              API Health
            </a>
            <a href="/api/ready" target="_blank" rel="noreferrer" className="hover:text-slate-900 dark:hover:text-slate-200">
              Readiness
            </a>
            <button
              type="button"
              onClick={toggleTheme}
              className="hover:text-slate-900 dark:hover:text-slate-200"
            >
              Theme: {theme === 'dark' ? 'Dark' : 'Light'}
            </button>
          </div>
        </div>
      </footer>

      <AuthModal
        isOpen={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
