import React, { useCallback, useEffect, useState } from 'react';
import { api, type AuthUser, setAuthToken } from './api';
import { AnimatedBackground } from './components/AnimatedBackground';
import { SplashScreen } from './components/SplashScreen';
import { ThemeProvider } from './components/ThemeContext';
import { ToastContainer, type ToastMessage } from './components/Toast';
import type {
  ActivityLog,
  Announcement,
  CardTemplate,
  DashboardMetrics,
  InstitutionSettings,
  Member,
  MemberCard,
} from './types';
import { OFFICIAL_LOGO_URL } from './utils/domain';
import { AdminLayout, type AdminSection } from './views/AdminLayout';
import { AnnouncementsView, ReportsView } from './views/AnnouncementsReportsView';
import { AuthView } from './views/AuthView';
import { CardDesignerView } from './views/CardDesignerView';
import { CardsView } from './views/CardsView';
import { MemberPortalView } from './views/MemberPortalView';
import { MembersView } from './views/MembersView';
import { OverviewView } from './views/OverviewView';
import { AccountsView, HelpProfileView, SettingsView } from './views/SettingsAccountsView';
import { VerificationAdminView } from './views/VerificationAdminView';
import { VerifyPublicView } from './views/VerifyPublicView';

const FALLBACK_SETTINGS: InstitutionSettings = {
  name: 'TPQ Tahfidz Al Bayan',
  tagline: 'Mencetak Generasi Qurani Berakhlak Mulia',
  logoUrl: OFFICIAL_LOGO_URL,
  address: 'Jl. Masjid Al-Bayan No. 14, Jakarta Selatan',
  whatsapp: '0812-8840-2026',
  email: 'sekretariat@tpqalbayan.sch.id',
  website: 'www.tpqalbayan.sch.id',
  leaderName: 'Ust. H. Ahmad Fauzi, Lc., M.A.',
  leaderTitle: 'Pimpinan TPQ Tahfidz Al Bayan',
  signatureUrl: '',
  stampUrl: '',
  cardValidityYears: 3,
  memberIdFormat: 'ALB-{CAT}-{YEAR}-{SEQ}',
  categories: ['Santri', 'Pengajar', 'Pengurus'],
  usageInfo: '',
  returnInfo: '',
};

function readVerifyTokenFromPath(): string | null {
  if (typeof window === 'undefined') return null;
  const match = /^\/verify\/([a-zA-Z0-9_-]+)/.exec(window.location.pathname);
  return match ? match[1] : null;
}

function shouldSkipSplashOnBoot(): boolean {
  if (typeof window === 'undefined') return true;
  const params = new URLSearchParams(window.location.search);
  return params.get('autostart') === '1';
}

function AppShell() {
  const [showSplash, setShowSplash] = useState<boolean>(() => !shouldSkipSplashOnBoot());
  const [user, setUser] = useState<AuthUser | null>(null);
  const [verifyToken, setVerifyToken] = useState<string | null>(() => readVerifyTokenFromPath());
  const [activeSection, setActiveSection] = useState<AdminSection>('overview');
  const [sectionAction, setSectionAction] = useState<string | undefined>(undefined);
  const [preselectedCardMember, setPreselectedCardMember] = useState<Member | null>(null);

  // Admin shared state from database
  const [loadingAdminData, setLoadingAdminData] = useState(false);
  const [metrics, setMetrics] = useState<DashboardMetrics | null>(null);
  const [recentMembers, setRecentMembers] = useState<Member[]>([]);
  const [recentActivity, setRecentActivity] = useState<ActivityLog[]>([]);
  const [pendingChangeRequests, setPendingChangeRequests] = useState(0);
  const [members, setMembers] = useState<Member[]>([]);
  const [templates, setTemplates] = useState<CardTemplate[]>([]);
  const [cards, setCards] = useState<MemberCard[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [settings, setSettings] = useState<InstitutionSettings>(FALLBACK_SETTINGS);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const notify = useCallback((type: 'success' | 'error' | 'info', message: string) => {
    setToasts((prev) => [...prev, { id: `${Date.now()}-${Math.random()}`, type, message }]);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  // Fetch public brand settings early so Splash & Auth always display the latest logo
  useEffect(() => {
    api
      .getPublicSettings()
      .then((pub) => {
        setSettings((prev) => ({
          ...prev,
          name: pub.name || prev.name,
          tagline: pub.tagline || prev.tagline,
          logoUrl: pub.logoUrl || OFFICIAL_LOGO_URL,
          address: pub.address || prev.address,
          whatsapp: pub.whatsapp || prev.whatsapp,
          website: pub.website || prev.website,
        }));
      })
      .catch(() => {});
  }, []);

  // Listen to browser back/forward for /verify/:token
  useEffect(() => {
    const onPopState = () => {
      setVerifyToken(readVerifyTokenFromPath());
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const openVerifyRoute = (token: string) => {
    const clean = token.trim();
    if (!clean) return;
    window.history.pushState({}, '', `/verify/${encodeURIComponent(clean)}`);
    setVerifyToken(clean);
  };

  const closeVerifyRoute = () => {
    window.history.pushState({}, '', '/');
    setVerifyToken(null);
  };

  const refreshAdminWorkspace = useCallback(async () => {
    setLoadingAdminData(true);
    try {
      const [dashRes, membersRes, tplRes, cardsRes, annRes, setRes] = await Promise.all([
        api.getDashboard(),
        api.getMembers(),
        api.getTemplates(),
        api.getCards(),
        api.getAnnouncements(),
        api.getSettings(),
      ]);
      setMetrics(dashRes.metrics);
      setRecentMembers(dashRes.recentMembers);
      setRecentActivity(dashRes.recentActivity);
      setPendingChangeRequests(dashRes.pendingChangeRequests);
      setMembers(membersRes.members);
      setTemplates(tplRes.templates);
      setCards(cardsRes.cards);
      setAnnouncements(annRes.announcements);
      setSettings(setRes.settings);
    } catch (err: any) {
      if (err?.status === 401) {
        setAuthToken(null);
        setUser(null);
      } else {
        notify('error', err?.message || 'Gagal memuat data dashboard.');
      }
    } finally {
      setLoadingAdminData(false);
    }
  }, [notify]);

  useEffect(() => {
    if (user && user.role !== 'member') {
      refreshAdminWorkspace();
    }
  }, [user, refreshAdminWorkspace]);

  const handleLogout = async () => {
    try {
      await api.logout();
    } catch {
      // ignore network error on logout
    }
    setAuthToken(null);
    setUser(null);
    setActiveSection('overview');
    notify('info', 'Anda telah keluar dari sistem.');
  };

  const handleNavigate = (section: string, action?: string) => {
    setPreselectedCardMember(null);
    setSectionAction(action);
    setActiveSection(section as AdminSection);
  };

  const handleOpenGenerateCard = (member: Member) => {
    setPreselectedCardMember(member);
    setSectionAction('generate');
    setActiveSection('cards');
  };

  const splashNode = showSplash ? (
    <SplashScreen
      logoUrl={settings.logoUrl || OFFICIAL_LOGO_URL}
      institutionName={settings.name}
      onFinish={() => setShowSplash(false)}
    />
  ) : null;

  // Public QR Verification View takes precedence when URL is /verify/:token
  if (verifyToken) {
    return (
      <div className="relative min-h-screen">
        <AnimatedBackground />
        <div className="relative z-10">
          <VerifyPublicView token={verifyToken} onBackToApp={closeVerifyRoute} />
        </div>
        {splashNode}
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  // Unauthenticated View (Admin Setup / Admin Login / MFA / Member Portal Login)
  if (!user) {
    return (
      <div className="relative min-h-screen">
        <AnimatedBackground />
        <div className="relative z-10">
          <AuthView
            onAuthenticated={(u) => {
              setUser(u);
              notify('success', `Selamat datang, ${u.fullName}.`);
            }}
            onOpenVerifyLookup={openVerifyRoute}
          />
        </div>
        {splashNode}
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  // Dedicated Member Portal
  if (user.role === 'member') {
    return (
      <div className="relative min-h-screen">
        <AnimatedBackground />
        <div className="relative z-10">
          <MemberPortalView
            user={user}
            onLogout={handleLogout}
            onOpenVerify={openVerifyRoute}
            onNotify={notify}
          />
        </div>
        {splashNode}
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </div>
    );
  }

  // Admin Dashboard Workspace (Super Admin / Admin / Operator)
  return (
    <div className="relative min-h-screen">
      <AnimatedBackground />
      <div className="relative z-10">
        <AdminLayout
          user={user}
          settings={settings}
          activeSection={activeSection}
          onSelectSection={(sec) => {
            setSectionAction(undefined);
            setPreselectedCardMember(null);
            setActiveSection(sec);
          }}
          onLogout={handleLogout}
        >
          {activeSection === 'overview' && (
            <OverviewView
              adminName={user.fullName}
              role={user.role}
              metrics={metrics}
              recentMembers={recentMembers}
              recentActivity={recentActivity}
              pendingChangeRequests={pendingChangeRequests}
              loading={loadingAdminData}
              onNavigate={handleNavigate}
            />
          )}

          {(activeSection === 'members' ||
            activeSection === 'santri' ||
            activeSection === 'pengajar' ||
            activeSection === 'pengurus') && (
            <MembersView
              key={`${activeSection}-${sectionAction || ''}`}
              members={members}
              settings={settings}
              role={user.role}
              lockedCategory={
                activeSection === 'santri'
                  ? 'Santri'
                  : activeSection === 'pengajar'
                  ? 'Pengajar'
                  : activeSection === 'pengurus'
                  ? 'Pengurus'
                  : undefined
              }
              initialAction={sectionAction}
              onRefresh={refreshAdminWorkspace}
              onOpenGenerateCard={handleOpenGenerateCard}
              onNotify={notify}
            />
          )}

          {activeSection === 'cards' && (
            <CardsView
              key={`cards-${preselectedCardMember?.id || ''}-${sectionAction || ''}`}
              cards={cards}
              members={members}
              templates={templates}
              settings={settings}
              role={user.role}
              preselectedMember={preselectedCardMember}
              initialAction={sectionAction}
              onRefresh={refreshAdminWorkspace}
              onOpenVerify={openVerifyRoute}
              onNotify={notify}
            />
          )}

          {activeSection === 'designer' && (
            <CardDesignerView
              templates={templates}
              members={members}
              settings={settings}
              onRefresh={refreshAdminWorkspace}
              onNotify={notify}
            />
          )}

          {activeSection === 'verification' && (
            <VerificationAdminView
              cards={cards}
              role={user.role}
              onRefresh={refreshAdminWorkspace}
              onOpenVerify={openVerifyRoute}
              onNotify={notify}
            />
          )}

          {activeSection === 'announcements' && (
            <AnnouncementsView
              announcements={announcements}
              settings={settings}
              role={user.role}
              onRefresh={refreshAdminWorkspace}
              onNotify={notify}
            />
          )}

          {activeSection === 'reports' && (
            <ReportsView metrics={metrics} members={members} cards={cards} settings={settings} />
          )}

          {activeSection === 'settings' && (
            <SettingsView
              settings={settings}
              role={user.role}
              initialTab={sectionAction}
              onRefresh={refreshAdminWorkspace}
              onNotify={notify}
            />
          )}

          {activeSection === 'accounts' && (
            <AccountsView currentUser={user} members={members} onNotify={notify} />
          )}

          {(activeSection === 'help' || activeSection === 'profile') && (
            <HelpProfileView mode={activeSection} user={user} onNotify={notify} />
          )}
        </AdminLayout>
      </div>
      {splashNode}
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <AppShell />
    </ThemeProvider>
  );
}
