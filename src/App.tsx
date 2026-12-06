import { savedLanguage, setLanguage } from '@/lib/i18n'
import { PlayerPopups } from '@/components/PlayerExtras'
import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Button, Loading, Toasts } from '@/components/ui'
import { AppShell } from '@/components/AppShell'
import { RealtimeBridge } from '@/components/RealtimeBridge'
import { BattleBridge } from '@/components/BattleBridge'
import { RoomBridge } from '@/components/RoomBridge'
import { SettingsApplier } from '@/components/SettingsApplier'
import { SystemOverlays } from '@/components/SystemOverlays'
import { PaintTaps, Tip } from '@/components/Polish'
import { useAuth } from '@/stores/auth'
import LoginPage from '@/pages/auth/LoginPage'
import RegisterPage from '@/pages/auth/RegisterPage'
import ForgotPage from '@/pages/auth/ForgotPage'
import MainPage from '@/pages/MainPage'

function Offline() {
  const refresh = useAuth((s) => s.refresh)
  // Keeps trying on its own (and right away when the phone gets back online or the app is reopened).
  useEffect(() => {
    const again = () => void refresh()
    const t = setInterval(again, 4000)
    const onVisible = () => { if (document.visibilityState === 'visible') again() }
    window.addEventListener('online', again)
    document.addEventListener('visibilitychange', onVisible)
    return () => { clearInterval(t); window.removeEventListener('online', again); document.removeEventListener('visibilitychange', onVisible) }
  }, [refresh])
  return (
    <div className="bg-arena flex min-h-full flex-col items-center justify-center gap-4 p-6 text-center">
      <span className="animate-pulse text-6xl">📡</span>
      <p className="font-display text-2xl">게임 서버에 다시 연결하는 중...</p>
      <p className="text-dim">연결되면 바로 이어서 시작돼요. 기다리기만 하면 돼요.</p>
      <Button onClick={() => void refresh()}>지금 다시 연결하기</Button>
    </div>
  )
}

function RequireAuth({ children, fade = true }: { children: ReactNode; fade?: boolean }) {
  const { user, loaded, offline } = useAuth()
  const loc = useLocation()
  if (!loaded) return <FullLoading text="컬러워즈에 접속하는 중..." />
  if (offline) return <Offline />
  if (!user) return <Navigate to="/login" replace state={{ from: loc.pathname }} />
  // a soft fade between screens (opacity only, so fixed bars and popups stay put)
  return <Suspense fallback={<FullLoading />}>{fade ? <div key={loc.pathname} className="animate-page-in min-h-full">{children}</div> : children}</Suspense>
}

function GuestOnly({ children }: { children: ReactNode }) {
  const { user, loaded, offline } = useAuth()
  if (!loaded) return <FullLoading text="컬러워즈에 접속하는 중..." />
  if (offline) return <Offline />
  if (user) return <Navigate to="/" replace />
  return <>{children}</>
}

const FullLoading = ({ text = '불러오는 중...' }: { text?: string }) => <div className="bg-arena flex min-h-full flex-col justify-center pb-16"><Loading text={text} /><Tip /></div>

const WorkshopPage = lazy(() => import('@/pages/workshop/WorkshopPage'))
const GlbViewer = lazy(() => import('@/pages/GlbViewer'))
const InventoryPage = lazy(() => import('@/pages/inventory/InventoryPage'))
const WeaponDetailPage = lazy(() => import('@/pages/inventory/WeaponDetailPage'))
const ShopPage = lazy(() => import('@/pages/shop/ShopPage'))
const MissionsPage = lazy(() => import('@/pages/progress/MissionsPage'))
const AttendancePage = lazy(() => import('@/pages/progress/AttendancePage'))
const NotificationsPage = lazy(() => import('@/pages/progress/NotificationsPage'))
const MailPage = lazy(() => import('@/pages/progress/MailPage'))
const SettingsPage = lazy(() => import('@/pages/settings/SettingsPage'))
const ProfilePage = lazy(() => import('@/pages/profile/ProfilePage'))
const PlayPage = lazy(() => import('@/pages/play/PlayPage'))
const BattlePage = lazy(() => import('@/pages/battle/BattlePage'))
const ResultPage = lazy(() => import('@/pages/battle/ResultPage'))
const FriendsPage = lazy(() => import('@/pages/friends/FriendsPage'))
const FriendsPlayPage = lazy(() => import('@/pages/room/FriendsPlayPage'))
const RoomPage = lazy(() => import('@/pages/room/RoomPage'))
const RankingPage = lazy(() => import('@/pages/content/RankingPage'))
const CodexPage = lazy(() => import('@/pages/content/CodexPage'))
const ContestPage = lazy(() => import('@/pages/content/ContestPage'))
const CustomizePage = lazy(() => import('@/pages/content/CustomizePage'))
const CharacterPage = lazy(() => import('@/pages/content/CharacterPage'))
const GuildPage = lazy(() => import('@/pages/content/GuildPage'))
const MapMakerPage = lazy(() => import('@/pages/content/MapMakerPage'))
const OstPage = lazy(() => import('@/pages/content/OstPage'))
const SeasonPage = lazy(() => import('@/pages/progress/SeasonPage'))
const ReplayPage = lazy(() => import('@/pages/battle/ReplayPage'))
const ReplaysPage = lazy(() => import('@/pages/battle/ReplaysPage'))
const MinigamesPage = lazy(() => import('@/pages/content/MinigamesPage'))
const CouponPage = lazy(() => import('@/components/PlayerExtras'))
const EmailLinkPage = lazy(() => import('@/pages/auth/EmailLinkPage'))
const SupportPage = lazy(() => import('@/pages/content/SupportPage'))
const AdminLayout = lazy(() => import('@/pages/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })))
const AdminLogin = lazy(() => import('@/pages/admin/AdminLayout').then((m) => ({ default: m.AdminLogin })))
const adminPage = <K extends 'AdminDashboard' | 'AdminUsers' | 'AdminWeapons' | 'AdminShop' | 'AdminCrud' | 'AdminGame' | 'AdminReports' | 'AdminMail' | 'AdminServer'>(k: K) =>
  lazy(() => import('@/pages/admin/AdminPages').then((m) => ({ default: m[k] as unknown as React.ComponentType<object> })))
const AdminDashboard = adminPage('AdminDashboard')
const AdminUsers = adminPage('AdminUsers')
const AdminWeapons = lazy(() => import('@/pages/admin/AdminPages').then((m) => ({ default: m.AdminWeapons })))
const AdminShop = adminPage('AdminShop')
const AdminCrud = lazy(() => import('@/pages/admin/AdminPages').then((m) => ({ default: m.AdminCrud })))
const AdminGame = adminPage('AdminGame')
const AdminReports = adminPage('AdminReports')
const AdminMail = adminPage('AdminMail')
const AdminServer = adminPage('AdminServer')
const AdminSheets = lazy(() => import('@/pages/admin/SheetPage').then((m) => ({ default: m.AdminSheets })))
const plus = <K extends 'AdminApprovals' | 'AdminStats' | 'AdminLive' | 'AdminMembers' | 'AdminBalance' | 'AdminOps' | 'AdminSystem'>(k: K) =>
  lazy(() => import('@/pages/admin/AdminPlus').then((m) => ({ default: m[k] as React.ComponentType<object> })))
const AdminApprovals = plus('AdminApprovals')
const AdminStats = plus('AdminStats')
const AdminLive = plus('AdminLive')
const AdminMembers = plus('AdminMembers')
const AdminBalance = plus('AdminBalance')
const AdminOps = plus('AdminOps')
const AdminSystem = plus('AdminSystem')
const plus2 = <K extends 'AdminSafety' | 'AdminStaff' | 'AdminWork' | 'AdminAnalytics' | 'AdminTuning'>(k: K) =>
  lazy(() => import('@/pages/admin/AdminPlus2').then((m) => ({ default: m[k] as React.ComponentType<object> })))
const AdminSafety = plus2('AdminSafety')
const AdminStaff = plus2('AdminStaff')
const AdminWork = plus2('AdminWork')
const AdminAnalytics = plus2('AdminAnalytics')
const AdminTuning = plus2('AdminTuning')
const AdminOwner = lazy(() => import('@/pages/admin/AdminOwner').then((m) => ({ default: m.AdminOwner })))
const MessagesPage = lazy(() => import('@/pages/progress/MessagesPage'))
const AchievementsPage = lazy(() => import('@/pages/progress/AchievementsPage'))
const GalleryPage = lazy(() => import('@/pages/content/GalleryPage'))
const DmPage = lazy(() => import('@/pages/friends/DmPage'))
const StoryPage = lazy(() => import('@/pages/play/StoryPage'))

export default function App() {
  const refresh = useAuth((s) => s.refresh)
  const setUser = useAuth((s) => s.setUser)
  // English (beta): the player's setting, or the choice made on the login screen
  const lang = useAuth((s) => s.user?.settings.language)
  useEffect(() => { setLanguage(lang ?? savedLanguage()) }, [lang])

  useEffect(() => {
    void refresh()
    const onUnauthorized = () => setUser(null)
    window.addEventListener('cw:unauthorized', onUnauthorized)
    return () => window.removeEventListener('cw:unauthorized', onUnauthorized)
  }, [refresh, setUser])

  return (
    <>
      <Routes>
        <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
        <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
        <Route path="/forgot" element={<GuestOnly><ForgotPage /></GuestOnly>} />
        <Route path="/support" element={<Suspense fallback={<FullLoading />}><SupportPage /></Suspense>} />
        <Route path="/viewer" element={<Suspense fallback={<FullLoading />}><GlbViewer /></Suspense>} />
        <Route path="/" element={<RequireAuth><MainPage /></RequireAuth>} />
        <Route element={<RequireAuth fade={false}><AppShell /></RequireAuth>}>
          <Route path="/inventory" element={<InventoryPage />} />
          <Route path="/missions" element={<MissionsPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/players/:id" element={<ProfilePage />} />
          <Route path="/friends" element={<FriendsPage />} />
          <Route path="/ranking" element={<RankingPage />} />
        </Route>
        <Route path="/workshop" element={<RequireAuth><WorkshopPage /></RequireAuth>} />
        <Route path="/weapons/:id" element={<RequireAuth><WeaponDetailPage /></RequireAuth>} />
        <Route path="/shop" element={<RequireAuth><ShopPage /></RequireAuth>} />
        <Route path="/attendance" element={<RequireAuth><AttendancePage /></RequireAuth>} />
        <Route path="/notifications" element={<RequireAuth><NotificationsPage /></RequireAuth>} />
        <Route path="/mail" element={<RequireAuth><MailPage /></RequireAuth>} />
        <Route path="/settings" element={<RequireAuth><SettingsPage /></RequireAuth>} />
        <Route path="/play" element={<RequireAuth><PlayPage /></RequireAuth>} />
        <Route path="/play/friends" element={<RequireAuth><FriendsPlayPage /></RequireAuth>} />
        <Route path="/room" element={<RequireAuth><RoomPage /></RequireAuth>} />
        <Route path="/battle" element={<RequireAuth><BattlePage /></RequireAuth>} />
        <Route path="/battle/result" element={<RequireAuth><ResultPage /></RequireAuth>} />
        <Route path="/codex" element={<RequireAuth><CodexPage /></RequireAuth>} />
        <Route path="/contest" element={<RequireAuth><ContestPage /></RequireAuth>} />
        <Route path="/customize" element={<RequireAuth><CustomizePage /></RequireAuth>} />
        <Route path="/character" element={<RequireAuth><CharacterPage /></RequireAuth>} />
        <Route path="/guild" element={<RequireAuth><GuildPage /></RequireAuth>} />
        <Route path="/maps" element={<RequireAuth><MapMakerPage /></RequireAuth>} />
        <Route path="/ost" element={<RequireAuth><OstPage /></RequireAuth>} />
        <Route path="/season" element={<RequireAuth><SeasonPage /></RequireAuth>} />
        <Route path="/replays" element={<RequireAuth><ReplaysPage /></RequireAuth>} />
        <Route path="/minigames" element={<RequireAuth><MinigamesPage /></RequireAuth>} />
        <Route path="/coupon" element={<RequireAuth><CouponPage /></RequireAuth>} />
        <Route path="/messages" element={<RequireAuth><MessagesPage /></RequireAuth>} />
        <Route path="/achievements" element={<RequireAuth><AchievementsPage /></RequireAuth>} />
        <Route path="/gallery" element={<RequireAuth><GalleryPage /></RequireAuth>} />
        <Route path="/dm/:id" element={<RequireAuth><DmPage /></RequireAuth>} />
        <Route path="/story" element={<RequireAuth><StoryPage /></RequireAuth>} />
        <Route path="/replay/:id" element={<RequireAuth><ReplayPage /></RequireAuth>} />
        <Route path="/email-link" element={<Suspense fallback={<FullLoading />}><EmailLinkPage /></Suspense>} />
        <Route path="/admin/login" element={<Suspense fallback={<FullLoading />}><AdminLogin /></Suspense>} />
        <Route path="/admin" element={<Suspense fallback={<FullLoading />}><AdminLayout /></Suspense>}>
          <Route index element={<AdminDashboard />} />
          <Route path="users" element={<AdminUsers />} />
          <Route path="weapons" element={<AdminWeapons />} />
          <Route path="drawings" element={<AdminWeapons drawings />} />
          <Route path="shop" element={<AdminShop />} />
          <Route path="missions" element={<AdminCrud kind="missions" />} />
          <Route path="events" element={<AdminCrud kind="events" />} />
          <Route path="notices" element={<AdminCrud kind="notices" />} />
          <Route path="contests" element={<AdminCrud kind="contests" />} />
          <Route path="game" element={<AdminGame />} />
          <Route path="reports" element={<AdminReports />} />
          <Route path="mail" element={<AdminMail />} />
          <Route path="server" element={<AdminServer />} />
          <Route path="sheets" element={<AdminSheets />} />
          <Route path="approvals" element={<AdminApprovals />} />
          <Route path="stats" element={<AdminStats />} />
          <Route path="live" element={<AdminLive />} />
          <Route path="members" element={<AdminMembers />} />
          <Route path="balance" element={<AdminBalance />} />
          <Route path="ops" element={<AdminOps />} />
          <Route path="system" element={<AdminSystem />} />
          <Route path="safety" element={<AdminSafety />} />
          <Route path="staff" element={<AdminStaff />} />
          <Route path="work" element={<AdminWork />} />
          <Route path="analytics" element={<AdminAnalytics />} />
          <Route path="tuning" element={<AdminTuning />} />
          <Route path="owner" element={<AdminOwner />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <RealtimeBridge />
      <BattleBridge />
      <RoomBridge />
      <SettingsApplier />
      <SystemOverlays />
      <PaintTaps />
      <PlayerPopups />
      <Toasts />
    </>
  )
}
