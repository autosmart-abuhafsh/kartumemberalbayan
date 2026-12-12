import type {
  ActivityLog,
  Announcement,
  AppsScriptConfig,
  CardStatus,
  CardTemplate,
  CardVersion,
  DashboardMetrics,
  InstitutionSettings,
  Member,
  MemberCard,
  MfaSecuritySummary,
  ProfileChangeRequest,
  UserAccount,
  UserRole,
  VerificationResult,
} from './types';

let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null): void {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const response = await fetch(path, { ...options, headers });
  const text = await response.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { error: text || 'Respons server tidak dapat dibaca.' };
  }

  if (!response.ok) {
    const err = new Error(data?.error || `Permintaan gagal (${response.status})`) as Error & {
      status?: number;
      errors?: Record<string, string>;
    };
    err.status = response.status;
    err.errors = data?.errors;
    throw err;
  }
  return data as T;
}

export interface AuthUser {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  memberId: string | null;
}

export interface AuthChallengeResponse {
  mfaRequired?: boolean;
  mfaToken?: string;
  token?: string;
  user: AuthUser;
}

export const api = {
  getAuthStatus: () =>
    request<{
      needsSetup: boolean;
      hasEnvPasscode: boolean;
      mfaEnabled: boolean;
      adminGateRequired?: boolean;
      appsScriptConnected?: boolean;
      institutionName: string;
      institutionLogo: string;
      institutionTagline: string;
    }>('/api/auth/status'),

  unlockAdminGate: (gateCode: string) =>
    request<{ ok: boolean; gateToken: string; appsScript: AppsScriptConfig }>('/api/auth/unlock-gate', {
      method: 'POST',
      body: JSON.stringify({ gateCode }),
    }),

  connectAppsScriptFromLogin: (payload: {
    gateToken: string;
    webAppUrl: string;
    secret?: string;
    autoSync: boolean;
    mode?: 'connect' | 'pull' | 'push';
  }) =>
    request<{
      ok: boolean;
      spreadsheetName: string;
      syncAction: 'pulled' | 'pushed_initial' | 'pushed';
      importedCount: number;
      config: AppsScriptConfig;
      appsScriptSyncToken: string;
    }>('/api/auth/apps-script/connect', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  setupAdmin: (payload: { username: string; fullName: string; password: string }) =>
    request<AuthChallengeResponse>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  login: (payload: {
    identifier: string;
    password: string;
    portal: 'admin' | 'member';
    gateToken?: string;
    appsScriptSyncToken?: string;
  }) =>
    request<AuthChallengeResponse>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  verifyMfa: (payload: { mfaToken: string; mfaPassword: string; mfaPin: string }) =>
    request<{ token: string; user: AuthUser }>('/api/auth/verify-mfa', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  logout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),

  me: () => request<{ user: AuthUser }>('/api/auth/me'),

  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    request<{ ok: boolean }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getPublicSettings: () =>
    request<{
      name: string;
      tagline: string;
      logoUrl: string;
      address: string;
      whatsapp: string;
      website: string;
    }>('/api/public/settings'),

  verifyToken: (token: string) =>
    request<VerificationResult>(`/api/verify/${encodeURIComponent(token)}`),

  getDashboard: () =>
    request<{
      metrics: DashboardMetrics;
      recentMembers: Member[];
      recentActivity: ActivityLog[];
      pendingChangeRequests: number;
    }>('/api/dashboard'),

  getMembers: () => request<{ members: Member[] }>('/api/members'),

  createMember: (payload: Partial<Member>) =>
    request<{ member: Member }>('/api/members', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateMember: (id: string, payload: Partial<Member>) =>
    request<{ member: Member }>(`/api/members/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  deleteMember: (id: string) =>
    request<{ ok: boolean }>(`/api/members/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  importMembers: (members: Array<Partial<Member>>) =>
    request<{ importedCount: number; members: Member[] }>('/api/members/import', {
      method: 'POST',
      body: JSON.stringify({ members }),
    }),

  getTemplates: () => request<{ templates: CardTemplate[] }>('/api/templates'),

  createTemplate: (tpl: Omit<CardTemplate, 'id' | 'createdAt' | 'updatedAt'>) =>
    request<{ template: CardTemplate }>('/api/templates', {
      method: 'POST',
      body: JSON.stringify(tpl),
    }),

  updateTemplate: (id: string, tpl: Partial<CardTemplate>) =>
    request<{ template: CardTemplate }>(`/api/templates/${encodeURIComponent(id)}`, {
      method: 'PUT',
      body: JSON.stringify(tpl),
    }),

  duplicateTemplate: (id: string) =>
    request<{ template: CardTemplate }>(`/api/templates/${encodeURIComponent(id)}/duplicate`, {
      method: 'POST',
    }),

  deleteTemplate: (id: string) =>
    request<{ ok: boolean }>(`/api/templates/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getCards: () => request<{ cards: MemberCard[] }>('/api/cards'),

  generateCard: (payload: { memberId: string; templateId: string; status: CardStatus }) =>
    request<{ card: MemberCard }>('/api/cards/generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  bulkGenerateCards: (payload: { memberIds: string[]; templateId: string; status: CardStatus }) =>
    request<{ generatedCount: number }>('/api/cards/bulk-generate', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  syncCard: (id: string) =>
    request<{ card: MemberCard }>(`/api/cards/${encodeURIComponent(id)}/sync`, {
      method: 'POST',
    }),

  updateCardStatus: (id: string, status: CardStatus, note?: string) =>
    request<{ card: MemberCard }>(`/api/cards/${encodeURIComponent(id)}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status, note }),
    }),

  getCardVersions: (id: string) =>
    request<{ versions: CardVersion[] }>(`/api/cards/${encodeURIComponent(id)}/versions`),

  getVerificationLogs: () =>
    request<{
      logs: Array<{
        id: string;
        card_id: string | null;
        token: string;
        result_status: string;
        verified_at: string;
        full_name?: string;
        member_code?: string;
        category?: string;
      }>;
    }>('/api/verifications'),

  getAnnouncements: () => request<{ announcements: Announcement[] }>('/api/announcements'),

  createAnnouncement: (payload: {
    title: string;
    content: string;
    targetCategory: string;
    isPinned: boolean;
  }) =>
    request<{ announcement: Announcement }>('/api/announcements', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  deleteAnnouncement: (id: string) =>
    request<{ ok: boolean }>(`/api/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getSettings: () => request<{ settings: InstitutionSettings }>('/api/settings'),

  updateSettings: (payload: Partial<InstitutionSettings>) =>
    request<{ settings: InstitutionSettings }>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getMfaConfig: () => request<{ mfa: MfaSecuritySummary }>('/api/settings/mfa'),

  updateMfaConfig: (payload: {
    mfaEnabled: boolean;
    newMfaPassword?: string;
    newMfaPin?: string;
  }) =>
    request<{ mfa: MfaSecuritySummary }>('/api/settings/mfa', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  getAppsScriptConfig: () => request<{ config: AppsScriptConfig }>('/api/integrations/apps-script'),

  saveAppsScriptConfig: (payload: {
    webAppUrl: string;
    secret?: string;
    clearSecret?: boolean;
    autoSync: boolean;
  }) =>
    request<{ config: AppsScriptConfig }>('/api/integrations/apps-script', {
      method: 'PUT',
      body: JSON.stringify(payload),
    }),

  testAppsScript: (payload?: { webAppUrl?: string; secret?: string }) =>
    request<{ ok: boolean; result: any; config: AppsScriptConfig }>(
      '/api/integrations/apps-script/test',
      {
        method: 'POST',
        body: JSON.stringify(payload || {}),
      }
    ),

  syncAppsScriptPush: () =>
    request<{ ok: boolean; result: any; config: AppsScriptConfig }>(
      '/api/integrations/apps-script/sync',
      { method: 'POST' }
    ),

  pullAppsScript: () =>
    request<{ ok: boolean; importedCount: number; config: AppsScriptConfig }>(
      '/api/integrations/apps-script/pull',
      { method: 'POST' }
    ),

  runSafeMigration: () =>
    request<{
      report: { checkedTables: string[]; addedColumns: string[]; timestamp: string };
    }>('/api/settings/migrate', { method: 'POST' }),

  getUsers: () =>
    request<{ users: Array<UserAccount & { memberCode?: string | null }> }>('/api/users'),

  createUser: (payload: {
    username: string;
    fullName: string;
    password: string;
    role: UserRole;
    memberId?: string | null;
  }) =>
    request<{ user: UserAccount }>('/api/users', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  updateUser: (id: string, payload: { isActive?: boolean; role?: UserRole }) =>
    request<{ ok: boolean }>(`/api/users/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),

  resetUserPassword: (id: string, newPassword: string) =>
    request<{ ok: boolean }>(`/api/users/${encodeURIComponent(id)}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword }),
    }),

  deleteUser: (id: string) =>
    request<{ ok: boolean }>(`/api/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),

  getChangeRequests: () => request<{ requests: ProfileChangeRequest[] }>('/api/change-requests'),

  reviewChangeRequest: (id: string, status: 'Disetujui' | 'Ditolak', adminNote: string) =>
    request<{ ok: boolean }>(`/api/change-requests/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, adminNote }),
    }),

  getMemberPortalOverview: () =>
    request<{
      member: Member;
      card: MemberCard | null;
      template: CardTemplate | null;
      settings: InstitutionSettings;
      announcements: Announcement[];
      changeRequests: ProfileChangeRequest[];
    }>('/api/member-portal/overview'),

  submitMemberChangeRequest: (payload: {
    requestedFields: Record<string, string>;
    reason: string;
  }) =>
    request<{ id: string; status: string }>('/api/member-portal/change-requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getActivityLogs: () => request<{ logs: ActivityLog[] }>('/api/activity-logs'),
};

export function readImageFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Format gambar harus PNG, JPG, atau WEBP.'));
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      reject(new Error('Ukuran file maksimal 2MB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}
