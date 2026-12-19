/**
 * What each Hub confirmation will show, in plain words, so the app can
 * explain it before it opens (https://github.com/SJQortal/Q-Apps-Plus/blob/main/docs/DESIGN.md → Dialogs). Taken from Hub's
 * own texts (get.ts getUserPermission calls, 2026-10-12).
 */
export interface HubDialogText {
  /** What Hub's dialog asks. */
  hubAsks: string;
  /** What the person should check in it. */
  check: string[];
  /** Extra notes about this dialog. */
  notes?: string[];
}

export const HUB_DIALOGS: Record<string, HubDialogText> = {
  INVITE_TO_GROUP: {
    hubAsks: 'Hub asks you to allow inviting this person to the group MINTER.',
    check: [
      'The name or address is the person you are nominating.',
      'The group is MINTER.',
      'The fee.',
    ],
  },
  SIGN_TRANSACTION: {
    hubAsks:
      'Hub asks you to sign and process a transaction, and shows it as raw data with a box to tick.',
    check: [
      'Tx type: GROUP_APPROVAL.',
      '"approval": true.',
      '"pendingSignature" starts with the characters shown here.',
      'Tick the box, then Accept.',
    ],
    notes: ['Hub shows the fee inside the data as "fee": "0.01000000".'],
  },
  JOIN_GROUP: {
    hubAsks: 'Hub asks you to confirm joining the group MINTER.',
    check: ['The group is MINTER.', 'The fee.'],
  },
  JOIN_ANY_GROUP: {
    hubAsks: 'Hub asks you to confirm joining the group.',
    check: ['The group’s name.', 'The fee.'],
  },
  KICK_FROM_GROUP: {
    hubAsks: 'Hub asks you to allow kicking this member from MINTER.',
    check: ['The member.', 'The group is MINTER.', 'The fee.'],
    notes: ['This only proposes the kick. It happens if enough Minter Admins approve.'],
  },
  /** KICK_FROM_GROUP when it declines a join request: the account isn't a member yet. */
  DECLINE_JOIN_REQUEST: {
    hubAsks:
      'Hub asks you to allow kicking this account from MINTER, which is how a join request is declined.',
    check: ['The account that asked to join.', 'The group is MINTER.', 'The fee.'],
    notes: [
      'This only proposes declining the request. It happens if enough Minter Admins approve.',
    ],
  },
  BAN_FROM_GROUP: {
    hubAsks: 'Hub asks you to allow banning this account from MINTER.',
    check: ['The account.', 'The group is MINTER.', 'The fee.'],
    notes: ['This only proposes the ban. It happens if enough Minter Admins approve.'],
  },
  CANCEL_GROUP_BAN: {
    hubAsks: 'Hub asks you to allow cancelling the ban on this account.',
    check: ['The account.', 'The group is MINTER.', 'The fee.'],
    notes: ['This only proposes lifting the ban. It happens if enough Minter Admins approve.'],
  },
  CANCEL_GROUP_INVITE: {
    hubAsks: 'Hub asks you to allow cancelling the group invite for this account.',
    check: ['The account.', 'The group is MINTER.', 'The fee.'],
    notes: ['This only proposes the cancellation. It happens if enough Minter Admins approve.'],
  },
  ADD_GROUP_ADMIN: {
    hubAsks: 'Hub asks you to allow adding this member as an admin.',
    check: ['The member.', 'The group is MINTER.', 'The fee.'],
    notes: ['This only proposes it. It happens if enough Minter Admins approve.'],
  },
  REMOVE_GROUP_ADMIN: {
    hubAsks: 'Hub asks you to allow removing this admin.',
    check: ['The admin.', 'The group is MINTER.', 'The fee.'],
    notes: ['This only proposes it. It happens if enough Minter Admins approve.'],
  },
  PUBLISH_QDN_RESOURCE: {
    hubAsks: 'Hub asks you to publish a small record to QDN under your name.',
    check: ['The service is JSON.', 'The identifier starts with qmp-.', 'The fee.'],
  },
  PUBLISH_MULTIPLE_QDN_RESOURCES: {
    hubAsks: 'Hub asks you to publish several files to QDN under your name, in one go.',
    check: ['Each file’s service and identifier.', 'The fee, once for each file.'],
  },
};

/**
 * Hub's checks when step 2 signs the transaction step 1 just made (a
 * proposal, or a nomination's invite): its signature only exists once step
 * 1 is done, so step 2 shows its first characters while it runs.
 */
export const SIGN_NEW_TX_CHECK: string[] = [
  'Tx type: GROUP_APPROVAL.',
  '"approval": true.',
  '"pendingSignature" starts with the characters this step shows once step 1 is done.',
  'Tick the box, then Accept.',
];

/**
 * Hub's checks for a rejection (Reject, or Withdraw my signature): the same
 * SIGN_TRANSACTION dialog as a signature, with "approval": false.
 */
export const SIGN_REJECTION_CHECK: string[] = [
  'Tx type: GROUP_APPROVAL.',
  '"approval": false.',
  '"pendingSignature" starts with the characters shown here.',
  'Tick the box, then Accept.',
];

/** Hub's approval queue gives up after this long; mention it so nobody waits on a closed dialog. */
export const HUB_DIALOG_SECONDS = 60;
