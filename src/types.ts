export type UserRole = 'super_admin' | 'admin' | 'operator' | 'member';

export type MemberStatus = 'Aktif' | 'Nonaktif' | 'Lulus' | 'Mengundurkan diri';

export type CardStatus =
  | 'Draft'
  | 'Menunggu Verifikasi'
  | 'Aktif'
  | 'Nonaktif'
  | 'Kadaluarsa'
  | 'Dicabut';

export type VerificationStatusCode =
  | 'ACTIVE'
  | 'PENDING'
  | 'INACTIVE'
  | 'EXPIRED'
  | 'REVOKED';

export type CardOrientation = 'landscape' | 'portrait' | 'custom';

export type CardSide = 'front' | 'back';

export type ElementType =
  | 'logo'
  | 'photo'
  | 'qr'
  | 'signature'
  | 'stamp'
  | 'field'
  | 'text'
  | 'line'
  | 'ornament'
  | 'shape'
  | 'chip';

export type DynamicFieldKey =
  | 'institution_name'
  | 'card_title'
  | 'member_name'
  | 'member_code'
  | 'category'
  | 'class_or_role'
  | 'entry_year'
  | 'valid_until'
  | 'card_status'
  | 'institution_address'
  | 'institution_contact'
  | 'institution_website'
  | 'leader_name'
  | 'leader_title'
  | 'usage_info'
  | 'return_info';

export interface CardElement {
  id: string;
  side: CardSide;
  type: ElementType;
  fieldKey?: DynamicFieldKey;
  label: string;
  text?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zIndex: number;
  visible: boolean;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  color?: string;
  backgroundColor?: string;
  borderColor?: string;
  borderWidth?: number;
  borderRadius?: number;
  textAlign?: 'left' | 'center' | 'right';
  letterSpacing?: number;
  opacity?: number;
  ornamentStyle?: 'rub_el_hizb' | 'arch_frame' | 'lattice_corner' | 'gold_divider';
}

export interface CardSideBackground {
  type: 'solid' | 'gradient' | 'image';
  color: string;
  gradientTo?: string;
  gradientAngle?: number;
  imageUrl?: string;
  ornamentPattern: 'none' | 'lattice' | 'stars' | 'arch' | 'waves';
  ornamentColor: string;
  ornamentOpacity: number;
}

export interface CardTemplate {
  id: string;
  name: string;
  description: string;
  categoryTarget: string; // 'Semua' | 'Santri' | 'Pengajar' | 'Pengurus' | custom
  orientation: CardOrientation;
  widthMm: number;
  heightMm: number;
  frontBackground: CardSideBackground;
  backBackground: CardSideBackground;
  elements: CardElement[];
  isDefault: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Member {
  id: string;
  memberCode: string;
  fullName: string;
  photoUrl: string;
  category: string; // Santri | Pengajar | Pengurus | custom
  gender: 'Laki-laki' | 'Perempuan';
  birthPlace: string;
  birthDate: string;
  address: string;
  whatsapp: string;
  email: string;
  // Santri fields
  className: string;
  entryYear: string;
  guardianName: string;
  guardianWhatsapp: string;
  studentStatus: string;
  // Pengajar fields
  position: string;
  teachingField: string;
  teacherStatus: string;
  // Pengurus fields
  division: string;
  servicePeriod: string;
  // Meta
  joinDate: string;
  adminNotes: string;
  status: MemberStatus;
  createdAt: string;
  updatedAt: string;
  // Joined latest card summary
  cardId?: string | null;
  cardStatus?: CardStatus | null;
  cardToken?: string | null;
  cardVersion?: number | null;
}

export interface CardSnapshotData {
  memberCode: string;
  fullName: string;
  photoUrl: string;
  category: string;
  classOrRole: string;
  entryYear: string;
  memberStatus: MemberStatus;
  institutionName: string;
  institutionLogo: string;
  institutionAddress: string;
  institutionWhatsapp: string;
  institutionWebsite: string;
  leaderName: string;
  leaderTitle: string;
  signatureUrl: string;
  stampUrl: string;
}

export interface MemberCard {
  id: string;
  memberId: string;
  templateId: string;
  verificationToken: string;
  status: CardStatus;
  version: number;
  issuedAt: string | null;
  expiresAt: string | null;
  snapshot: CardSnapshotData;
  createdAt: string;
  updatedAt: string;
  // Joined convenience fields
  member?: Member;
  templateName?: string;
}

export interface CardVersion {
  id: string;
  cardId: string;
  version: number;
  templateId: string;
  status: CardStatus;
  snapshot: CardSnapshotData;
  changeNote: string;
  createdBy: string;
  createdAt: string;
}

export interface InstitutionSettings {
  name: string;
  tagline: string;
  logoUrl: string;
  address: string;
  whatsapp: string;
  email: string;
  website: string;
  leaderName: string;
  leaderTitle: string;
  signatureUrl: string;
  stampUrl: string;
  cardValidityYears: number;
  memberIdFormat: string;
  categories: string[];
  usageInfo: string;
  returnInfo: string;
}

export interface UserAccount {
  id: string;
  username: string;
  fullName: string;
  role: UserRole;
  memberId: string | null;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
}

export interface Announcement {
  id: string;
  title: string;
  content: string;
  targetCategory: string;
  isPinned: boolean;
  createdBy: string;
  createdAt: string;
}

export interface ProfileChangeRequest {
  id: string;
  memberId: string;
  memberName?: string;
  memberCode?: string;
  requestedFields: Record<string, string>;
  reason: string;
  status: 'Menunggu' | 'Disetujui' | 'Ditolak';
  adminNote: string;
  createdAt: string;
  reviewedAt: string | null;
}

export interface ActivityLog {
  id: string;
  actorName: string;
  actorRole: string;
  action: string;
  entityType: string;
  entityId: string;
  detail: string;
  createdAt: string;
}

export interface VerificationResult {
  valid: boolean;
  statusCode: VerificationStatusCode;
  cardStatus: CardStatus;
  memberStatus: MemberStatus;
  memberCode: string;
  fullName: string;
  photoUrl: string;
  category: string;
  classOrRole: string;
  issuedAt: string | null;
  expiresAt: string | null;
  version: number;
  institutionName: string;
  institutionLogo: string;
  institutionAddress: string;
  institutionWhatsapp: string;
  verifiedAt: string;
}

export interface DashboardMetrics {
  totalMembers: number;
  totalSantri: number;
  totalPengajar: number;
  totalPengurus: number;
  activeCards: number;
  unissuedMembers: number;
  pendingCards: number;
  inactiveCards: number;
  categoryBreakdown: Array<{ category: string; count: number; percentage: number }>;
  monthlyGrowth: Array<{ month: string; count: number; cumulative: number }>;
  cardStatusBreakdown: Array<{ status: CardStatus; count: number }>;
}

export interface AppsScriptConfig {
  webAppUrl: string;
  hasSecret: boolean;
  secretPreview: string;
  autoSync: boolean;
  lastSyncAt: string | null;
  lastSyncStatus: string;
}

export interface MfaSecuritySummary {
  mfaEnabled: boolean;
  isDefaultUnifiedPin: boolean;
  updatedAt: string | null;
}

