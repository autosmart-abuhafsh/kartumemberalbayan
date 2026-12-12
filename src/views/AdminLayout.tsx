import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Building2,
  CreditCard,
  GraduationCap,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Palette,
  QrCode,
  ShieldCheck,
  UserCog,
  Users,
  X,
} from 'lucide-react';
import type { AuthUser } from '../api';
import { ThemeToggleButton } from '../components/ThemeContext';
import type { InstitutionSettings } from '../types';
import { canPerformAction, OFFICIAL_LOGO_URL } from '../utils/domain';

export type AdminSection =
  | 'overview'
  | 'members'
  | 'santri'
  | 'pengajar'
  | 'pengurus'
  | 'cards'
  | 'designer'
  | 'verification'
  | 'announcements'
  | 'reports'
  | 'settings'
  | 'accounts'
  | 'help'
  | 'profile';

interface AdminLayoutProps {
  user: AuthUser;
  settings: InstitutionSettings;
  activeSection: AdminSection;
  onSelectSection: (section: AdminSection) => void;
  onLogout: () => void;
  children: React.ReactNode;
}

const SECTION_LABELS: Record<AdminSection, string> = {
  overview: 'Overview',
  members: 'Manajemen Anggota',
  santri: 'Data Santri',
  pengajar: 'Data Pengajar',
  pengurus: 'Data Pengurus',
  cards: 'Kartu Identitas',
  designer: 'Custom Card Designer',
  verification: 'Verifikasi Identitas',
  announcements: 'Pengumuman',
  reports: 'Laporan',
  settings: 'Pengaturan Lembaga',
  accounts: 'Manajemen Akun',
  help: 'Bantuan',
  profile: 'Profil Admin',
};

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  user,
  settings,
  activeSection,
  onSelectSection,
  onLogout,
  children,
}) => {
  const [drawerOpen, setDrawerOpen] = useState(false);

  const rawNavItems: Array<{
    id: AdminSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    visible: boolean;
  }> = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard, visible: true },
    { id: 'members', label: 'Manajemen Anggota', icon: Users, visible: canPerformAction(user.role, 'view_members') },
    { id: 'santri', label: 'Data Santri', icon: GraduationCap, visible: canPerformAction(user.role, 'view_members') },
    { id: 'pengajar', label: 'Data Pengajar', icon: BookOpen, visible: canPerformAction(user.role, 'view_members') },
    { id: 'pengurus', label: 'Data Pengurus', icon: ShieldCheck, visible: canPerformAction(user.role, 'view_members') },
    { id: 'cards', label: 'Kartu Identitas', icon: CreditCard, visible: canPerformAction(user.role, 'manage_cards') },
    { id: 'designer', label: 'Custom Card Designer', icon: Palette, visible: canPerformAction(user.role, 'design_cards') },
    { id: 'verification', label: 'Verifikasi Identitas', icon: QrCode, visible: canPerformAction(user.role, 'manage_cards') },
    { id: 'announcements', label: 'Pengumuman', icon: Megaphone, visible: true },
    { id: 'reports', label: 'Laporan', icon: BarChart3, visible: canPerformAction(user.role, 'view_reports') },
    { id: 'settings', label: 'Pengaturan Lembaga', icon: Building2, visible: canPerformAction(user.role, 'manage_settings') },
    { id: 'accounts', label: 'Manajemen Akun', icon: UserCog, visible: canPerformAction(user.role, 'manage_accounts') },
  ];
  const navItems = rawNavItems.filter((item) => item.visible);

  const handleNavClick = (id: AdminSection) => {
    onSelectSection(id);
    setDrawerOpen(false);
  };

  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#12452F] dark:bg-[#0D2B1D] text-white select-none border-r border-white/10">
      {/* Brand header */}
      <div className="h-16 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-white p-0.5 shrink-0 flex items-center justify-center ring-1 ring-[#C5A45D]/70 overflow-hidden">
            <img
              src={settings.logoUrl || OFFICIAL_LOGO_URL}
              alt={settings.name}
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain rounded-full"
            />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-bold tracking-tight text-white truncate">AL BAYAN</div>
            <div className="text-[11px] text-[#E5F2E9]/75 truncate">{settings.name}</div>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setDrawerOpen(false)}
          aria-label="Tutup menu navigasi"
          className="lg:hidden p-1.5 text-white/80 hover:text-white"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Main Navigation */}
      <nav aria-label="Navigasi utama admin" className="flex-1 overflow-y-auto px-3 py-4 space-y-1">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeSection === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => handleNavClick(item.id)}
              aria-current={active ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium whitespace-nowrap ${
                active
                  ? 'bg-[#176B45] text-white font-semibold shadow-sm'
                  : 'text-[#E5F2E9]/85 hover:bg-white/10 hover:text-white'
              }`}
            >
              <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#C5A45D]' : 'text-[#E5F2E9]/70'}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Utility Links */}
      <div className="px-3 py-3 border-t border-white/10 space-y-1 shrink-0">
        <button
          type="button"
          onClick={() => handleNavClick('help')}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium ${
            activeSection === 'help' ? 'bg-[#176B45] text-white' : 'text-[#E5F2E9]/80 hover:bg-white/10'
          }`}
        >
          <HelpCircle className="w-4 h-4 shrink-0" />
          Bantuan
        </button>
        <button
          type="button"
          onClick={() => handleNavClick('profile')}
          className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium ${
            activeSection === 'profile' ? 'bg-[#176B45] text-white' : 'text-[#E5F2E9]/80 hover:bg-white/10'
          }`}
        >
          <UserCog className="w-4 h-4 shrink-0" />
          <span className="truncate">Profil Admin ({user.fullName})</span>
        </button>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-medium text-red-200 hover:bg-red-500/20 hover:text-white"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          Logout
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen z-20 no-print">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-64 max-w-[82vw] h-full shadow-2xl">{sidebarContent}</div>
          <button
            type="button"
            aria-label="Tutup latar belakang menu"
            onClick={() => setDrawerOpen(false)}
            className="flex-1 bg-black/50 backdrop-blur-[1px]"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Clean Contextual Topbar */}
        <header className="h-16 bg-white/95 dark:bg-[#0F1B15]/95 border-b border-[#E3EAE3] dark:border-[#243B2F] px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3 sticky top-0 z-20 no-print">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Buka menu navigasi"
              className="lg:hidden p-2 -ml-2 rounded-lg text-[#26352D] dark:text-[#ECF3EE] hover:bg-[#FAF9F2] dark:hover:bg-[#172B22]"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-xs sm:text-sm text-[#718078] dark:text-[#9BB0A5] truncate">
              <span className="hidden sm:inline">{settings.name} / </span>
              <span className="font-semibold text-[#26352D] dark:text-[#ECF3EE]">
                {SECTION_LABELS[activeSection]}
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2.5 sm:gap-3 shrink-0">
            <div className="sm:hidden">
              <ThemeToggleButton compact />
            </div>
            <div className="hidden sm:block">
              <ThemeToggleButton />
            </div>

            <div className="hidden md:block text-right">
              <div className="text-xs font-semibold text-[#26352D] dark:text-[#ECF3EE] leading-tight">
                {user.fullName}
              </div>
              <div className="text-[11px] text-[#718078] dark:text-[#9BB0A5] capitalize">
                {user.role.replace('_', ' ')}
              </div>
            </div>
            <button
              type="button"
              onClick={() => onSelectSection('profile')}
              aria-label="Buka profil admin"
              className="w-9 h-9 rounded-lg bg-[#E5F2E9] dark:bg-[#176B45] text-[#12452F] dark:text-white text-xs font-bold flex items-center justify-center hover:bg-[#d5eadb] dark:hover:bg-[#1e7f54] shrink-0"
            >
              {user.fullName
                .split(' ')
                .slice(0, 2)
                .map((s) => s[0])
                .join('')
                .toUpperCase()}
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
};
