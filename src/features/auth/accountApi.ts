import { noticeRefusal } from '../../lib/apiAuth';
import { accountRequest, AccountRequestError, UNAUTHORIZED } from './accountRequest';
import { getAuthToken, useAuthStore } from './store';

// ptolemy answers everything under /api/ that nginx has no tiletopia location for
const USERS_URL = '/tiles/v1/users';
const ORGANIZATIONS_URL = '/tiles/v1/orgs';

export interface SignInMethods {
  password: boolean;
  signup: boolean;
  password_reset_email: boolean;
  single_sign_on: { name: string; start: string } | null;
}

export type OrganizationRole = 'owner' | 'member';

interface Organization {
  id: string;
  name: string;
  sso_required: boolean;
}

export interface Membership extends Organization {
  role: OrganizationRole;
}

export interface Account {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'editor' | 'viewer';
  last_login: string | null;
  organization: Membership | null;
  has_password: boolean;
  has_single_sign_on: boolean;
}

export interface OrganizationMember {
  id: string;
  name: string;
  email: string;
  role: OrganizationRole;
}

export interface OrganizationInvitation {
  id: string;
  role: OrganizationRole;
  created_at: string;
  expires_at: string;
}

interface InvitationPreview {
  organization_name: string;
  role: OrganizationRole;
}

export async function signedInRequest<Answer>(
  path: string,
  options: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown } = {},
): Promise<Answer> {
  try {
    return await accountRequest<Answer>(path, { ...options, token: getAuthToken() });
  } catch (failure) {
    if (failure instanceof AccountRequestError) noticeRefusal(failure.status);
    throw failure;
  }
}

export function readSignInMethods(): Promise<SignInMethods> {
  return accountRequest('/api/v1/auth/methods');
}

export function sendPasswordLink(email: string): Promise<void> {
  return accountRequest('/api/v1/auth/password/forgot', { method: 'POST', body: { email } });
}

export function resetPassword(token: string, password: string): Promise<void> {
  return accountRequest('/api/v1/auth/password/reset', {
    method: 'POST',
    body: { token, password },
  });
}

export function readAccount(): Promise<Account> {
  return signedInRequest(`${USERS_URL}/me`);
}

async function withPasswordRefusal(request: () => Promise<void>): Promise<void> {
  try {
    await request();
  } catch (failure) {
    if (!(failure instanceof AccountRequestError) || failure.status !== UNAUTHORIZED) throw failure;
    // tiletopia answers 401 to a wrong password and to an ended session, and only the second fails here too
    await readAccount();
    throw new AccountRequestError(UNAUTHORIZED, null, 'That password is not right.');
  }
}

export function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  return withPasswordRefusal(() =>
    useAuthStore.getState().changePassword(currentPassword, newPassword),
  );
}

export function connectSignOn(identity: {
  code: string;
  verifier: string;
  password: string;
}): Promise<void> {
  return withPasswordRefusal(() =>
    accountRequest('/api/v1/auth/sso/link', {
      method: 'POST',
      token: getAuthToken(),
      body: {
        code: identity.code,
        code_verifier: identity.verifier,
        password: identity.password,
      },
    }),
  );
}

function organizationUrl(organizationId: string): string {
  return `${ORGANIZATIONS_URL}/${encodeURIComponent(organizationId)}`;
}

function memberUrl(organizationId: string, memberId: string): string {
  return `${organizationUrl(organizationId)}/members/${encodeURIComponent(memberId)}`;
}

export function changeOrganization(
  organizationId: string,
  settings: { name: string; sso_required: boolean },
): Promise<void> {
  return signedInRequest(organizationUrl(organizationId), { method: 'PATCH', body: settings });
}

export function listOrganizationMembers(organizationId: string): Promise<OrganizationMember[]> {
  return signedInRequest(`${organizationUrl(organizationId)}/members`);
}

export function setOrganizationRole(
  organizationId: string,
  memberId: string,
  role: OrganizationRole,
): Promise<void> {
  return signedInRequest(`${memberUrl(organizationId, memberId)}/role`, {
    method: 'PUT',
    body: { role },
  });
}

export function leaveOrganization(organizationId: string, accountId: string): Promise<void> {
  return signedInRequest(memberUrl(organizationId, accountId), { method: 'DELETE' });
}

export function removeOrganizationMember(
  organizationId: string,
  memberId: string,
  assetSuccessorId: string,
): Promise<{ transferred_assets: number }> {
  const query = new URLSearchParams({ transfer_to: assetSuccessorId });
  return signedInRequest(`${memberUrl(organizationId, memberId)}?${query}`, { method: 'DELETE' });
}

export function listOrganizationInvitations(
  organizationId: string,
): Promise<OrganizationInvitation[]> {
  return signedInRequest(`${organizationUrl(organizationId)}/invitations`);
}

export async function createOrganizationInvitation(
  organizationId: string,
  role: OrganizationRole,
): Promise<string> {
  const { token, url } = await signedInRequest<{ token: string; url: string | null }>(
    `${organizationUrl(organizationId)}/invitations`,
    { method: 'POST', body: { role } },
  );
  // tiletopia has no page address to answer when TILETOPIA_ACCOUNT_PAGES is unset
  return url ?? `${location.origin}${location.pathname}#invitation=${token}`;
}

export function withdrawOrganizationInvitation(
  organizationId: string,
  invitationId: string,
): Promise<void> {
  return signedInRequest(
    `${organizationUrl(organizationId)}/invitations/${encodeURIComponent(invitationId)}`,
    { method: 'DELETE' },
  );
}

export function previewOrganizationInvitation(token: string): Promise<InvitationPreview> {
  return signedInRequest(`${ORGANIZATIONS_URL}/invitations/preview`, {
    method: 'POST',
    body: { token },
  });
}

export function acceptOrganizationInvitation(token: string): Promise<void> {
  return signedInRequest(`${ORGANIZATIONS_URL}/invitations/accept`, {
    method: 'POST',
    body: { token },
  });
}
