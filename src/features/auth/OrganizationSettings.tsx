import { useCallback, useEffect, useState } from 'react';
import { Button, Center, Loader, Select, Stack, Switch, Table, Text, TextInput, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import {
  type Account,
  changeOrganization,
  createOrganizationInvitation,
  leaveOrganization,
  listOrganizationInvitations,
  listOrganizationMembers,
  type Membership,
  type OrganizationInvitation,
  type OrganizationMember,
  type OrganizationRole,
  removeOrganizationMember,
  setOrganizationRole,
  type SignInMethods,
  withdrawOrganizationInvitation,
} from './accountApi';
import { AccountForm, CopyField, Refusal, refusalText } from './AccountForm';

const ROLE_OPTIONS: { value: OrganizationRole; label: string }[] = [
  { value: 'member', label: 'Member' },
  { value: 'owner', label: 'Owner' },
];

function roleLabel(role: OrganizationRole): string {
  return role === 'owner' ? 'Owner' : 'Member';
}

function RoleSelect({
  value,
  onChange,
  ...input
}: {
  value: OrganizationRole;
  onChange: (role: OrganizationRole) => void;
  label?: string;
  'aria-label'?: string;
  size?: string;
  w?: number;
}) {
  return (
    <Select
      {...input}
      data={ROLE_OPTIONS}
      allowDeselect={false}
      value={value}
      onChange={(role) => {
        if (role === 'owner' || role === 'member') onChange(role);
      }}
    />
  );
}

function RemoveMemberForm({
  member,
  others,
  accountId,
  organizationId,
  onDone,
  onBack,
}: {
  member: OrganizationMember;
  others: OrganizationMember[];
  accountId: string;
  organizationId: string;
  onDone: () => Promise<void>;
  onBack: () => void;
}) {
  const [successorId, setSuccessorId] = useState(
    () => (others.find(({ id }) => id === accountId) ?? others[0]).id,
  );
  return (
    <Stack gap="xs" maw={420}>
      <Title order={5}>Remove {member.name}</Title>
      <AccountForm
        submitLabel="Remove"
        onBack={onBack}
        onSubmit={async () => {
          const removed = await removeOrganizationMember(organizationId, member.id, successorId);
          const successor = others.find(({ id }) => id === successorId);
          const count = removed.transferred_assets;
          notifications.show({
            title: `${member.name} removed`,
            message: `${count} ${count === 1 ? 'asset' : 'assets'} handed to ${successor?.name}.`,
            color: 'green',
          });
          await onDone();
        }}
      >
        <Select
          label="Who gets the assets they uploaded as a member"
          data={others.map(({ id, name, email }) => ({ value: id, label: `${name}, ${email}` }))}
          allowDeselect={false}
          value={successorId}
          onChange={(id) => {
            if (id !== null) setSuccessorId(id);
          }}
        />
      </AccountForm>
    </Stack>
  );
}

function LeaveForm({
  organization,
  accountId,
  onDone,
  onBack,
}: {
  organization: Membership;
  accountId: string;
  onDone: () => Promise<void>;
  onBack: () => void;
}) {
  return (
    <Stack gap="xs" maw={420}>
      <Title order={5}>Leave {organization.name}</Title>
      <AccountForm
        submitLabel="Leave"
        onBack={onBack}
        onSubmit={async () => {
          await leaveOrganization(organization.id, accountId);
          notifications.show({ title: 'Organization left', message: organization.name, color: 'gray' });
          await onDone();
        }}
      >
        <Text size="sm">The assets you uploaded as a member go to the oldest owner.</Text>
      </AccountForm>
    </Stack>
  );
}

function MembersTable({
  members,
  accountId,
  manages,
  onRoleChange,
  onRemove,
}: {
  members: OrganizationMember[];
  accountId: string;
  manages: boolean;
  onRoleChange: (member: OrganizationMember, role: OrganizationRole) => void;
  onRemove: (member: OrganizationMember) => void;
}) {
  return (
    <Table.ScrollContainer minWidth={480}>
      <Table aria-label="Members" verticalSpacing={6}>
        <Table.Thead>
          <Table.Tr>
            <Table.Th>Name</Table.Th>
            <Table.Th>Email</Table.Th>
            <Table.Th>Role</Table.Th>
            <Table.Th />
          </Table.Tr>
        </Table.Thead>
        <Table.Tbody>
          {members.map((member) => {
            const isSelf = member.id === accountId;
            return (
              <Table.Tr key={member.id}>
                <Table.Td style={{ overflowWrap: 'anywhere' }}>{member.name}</Table.Td>
                <Table.Td style={{ overflowWrap: 'anywhere' }}>{member.email}</Table.Td>
                <Table.Td>
                  {manages ? (
                    <RoleSelect
                      aria-label={`Role of ${member.email}`}
                      size="xs"
                      w={110}
                      value={member.role}
                      onChange={(role) => onRoleChange(member, role)}
                    />
                  ) : (
                    roleLabel(member.role)
                  )}
                </Table.Td>
                <Table.Td ta="right">
                  {(isSelf || manages) && (
                    <Button
                      size="compact-xs"
                      variant="subtle"
                      color="red"
                      aria-label={isSelf ? 'Leave the organization' : `Remove ${member.email}`}
                      onClick={() => onRemove(member)}
                    >
                      {isSelf ? 'Leave' : 'Remove'}
                    </Button>
                  )}
                </Table.Td>
              </Table.Tr>
            );
          })}
        </Table.Tbody>
      </Table>
    </Table.ScrollContainer>
  );
}

function Invitations({
  organizationId,
  invitations,
  onChange,
}: {
  organizationId: string;
  invitations: OrganizationInvitation[];
  onChange: () => Promise<void>;
}) {
  const [role, setRole] = useState<OrganizationRole>('member');
  const [link, setLink] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  const withdraw = async (invitationId: string) => {
    setRefusal(null);
    try {
      await withdrawOrganizationInvitation(organizationId, invitationId);
    } catch (failure) {
      setRefusal(refusalText(failure));
    }
    await onChange();
  };

  return (
    <Stack gap="xs">
      <Title order={5}>Invitations</Title>
      {invitations.length > 0 && (
        <Table aria-label="Open invitations" verticalSpacing={6}>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Role</Table.Th>
              <Table.Th>Made</Table.Th>
              <Table.Th>Ends</Table.Th>
              <Table.Th />
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {invitations.map((invitation) => (
              <Table.Tr key={invitation.id}>
                <Table.Td>{roleLabel(invitation.role)}</Table.Td>
                <Table.Td>{new Date(invitation.created_at).toLocaleDateString()}</Table.Td>
                <Table.Td>{new Date(invitation.expires_at).toLocaleDateString()}</Table.Td>
                <Table.Td ta="right">
                  <Button
                    size="compact-xs"
                    variant="subtle"
                    color="red"
                    onClick={() => void withdraw(invitation.id)}
                  >
                    Withdraw
                  </Button>
                </Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      )}
      <Refusal>{refusal}</Refusal>
      {link && (
        <Stack gap={4}>
          <CopyField label="Invitation link" value={link} />
          <Text size="xs" c="dimmed">
            Copy it now, it is not shown again. It works once, within 7 days.
          </Text>
        </Stack>
      )}
      <Stack maw={360}>
        <AccountForm
          submitLabel="Make invitation link"
          onSubmit={async () => {
            setLink(await createOrganizationInvitation(organizationId, role));
            await onChange();
          }}
        >
          <RoleSelect label="Role of the invited person" value={role} onChange={setRole} />
        </AccountForm>
      </Stack>
    </Stack>
  );
}

function SettingsForm({
  organization,
  hasSignOn,
  onSaved,
}: {
  organization: Membership;
  hasSignOn: boolean;
  onSaved: () => Promise<void>;
}) {
  const [name, setName] = useState(organization.name);
  const [requiresSignOn, setRequiresSignOn] = useState(organization.sso_required);
  return (
    <Stack gap="xs" maw={360}>
      <Title order={5}>Settings</Title>
      <AccountForm
        submitLabel="Save"
        onSubmit={async () => {
          await changeOrganization(organization.id, { name, sso_required: requiresSignOn });
          notifications.show({ title: 'Settings saved', message: name, color: 'green' });
          await onSaved();
        }}
      >
        <TextInput
          label="Organization name"
          required
          withAsterisk={false}
          maxLength={200}
          value={name}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        {(hasSignOn || organization.sso_required) && (
          <Switch
            label="Members have to use single sign-on"
            color="violet"
            checked={requiresSignOn}
            onChange={(event) => setRequiresSignOn(event.currentTarget.checked)}
          />
        )}
      </AccountForm>
    </Stack>
  );
}

function ManagedOrganization({
  account,
  organization,
  hasSignOn,
  onAccountChange,
}: {
  account: Account;
  organization: Membership;
  hasSignOn: boolean;
  onAccountChange: () => Promise<void>;
}) {
  const manages = organization.role === 'owner' || account.role === 'admin';
  const [members, setMembers] = useState<OrganizationMember[] | null>(null);
  const [invitations, setInvitations] = useState<OrganizationInvitation[]>([]);
  const [leavingMember, setLeavingMember] = useState<OrganizationMember | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);

  const reload = useCallback(async () => {
    try {
      const [readMembers, readInvitations] = await Promise.all([
        listOrganizationMembers(organization.id),
        manages ? listOrganizationInvitations(organization.id) : [],
      ]);
      setMembers(readMembers);
      setInvitations(readInvitations);
    } catch (failure) {
      setRefusal(refusalText(failure));
    }
  }, [organization, manages]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const changeRole = async (member: OrganizationMember, role: OrganizationRole) => {
    setRefusal(null);
    try {
      await setOrganizationRole(organization.id, member.id, role);
      await (member.id === account.id ? onAccountChange() : reload());
    } catch (failure) {
      setRefusal(refusalText(failure));
    }
  };

  if (!members) {
    return refusal ? (
      <Refusal>{refusal}</Refusal>
    ) : (
      <Center py="xl">
        <Loader size="sm" color="violet" />
      </Center>
    );
  }
  const backToMembers = () => setLeavingMember(null);
  if (leavingMember?.id === account.id) {
    return (
      <LeaveForm
        organization={organization}
        accountId={account.id}
        onDone={onAccountChange}
        onBack={backToMembers}
      />
    );
  }
  if (leavingMember) {
    return (
      <RemoveMemberForm
        member={leavingMember}
        others={members.filter(({ id }) => id !== leavingMember.id)}
        accountId={account.id}
        organizationId={organization.id}
        onDone={async () => {
          await reload();
          backToMembers();
        }}
        onBack={backToMembers}
      />
    );
  }
  return (
    <Stack gap="lg">
      <Stack gap="xs">
        <Title order={5}>Members of {organization.name}</Title>
        <Refusal>{refusal}</Refusal>
        <MembersTable
          members={members}
          accountId={account.id}
          manages={manages}
          onRoleChange={(member, role) => void changeRole(member, role)}
          onRemove={(member) => {
            setRefusal(null);
            setLeavingMember(member);
          }}
        />
      </Stack>
      {manages && (
        <Invitations organizationId={organization.id} invitations={invitations} onChange={reload} />
      )}
      {manages && (
        <SettingsForm organization={organization} hasSignOn={hasSignOn} onSaved={onAccountChange} />
      )}
    </Stack>
  );
}

export function OrganizationSettings({
  account,
  methods,
  onAccountChange,
}: {
  account: Account;
  methods: SignInMethods;
  onAccountChange: () => Promise<void>;
}) {
  if (!account.organization) {
    return (
      <Text size="sm" c="dimmed">
        You are in no organization. The owner of one can send you an invitation link.
      </Text>
    );
  }
  return (
    <ManagedOrganization
      account={account}
      organization={account.organization}
      hasSignOn={methods.single_sign_on !== null}
      onAccountChange={onAccountChange}
    />
  );
}
