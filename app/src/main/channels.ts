/** IPC channel names, shared by main and preload. */
export const CH = {
  getSnapshot: 'kirogo:get-snapshot',
  snapshot: 'kirogo:snapshot',
  sendPrompt: 'kirogo:send-prompt',
  stop: 'kirogo:stop',
  resolveApproval: 'kirogo:resolve-approval',
  selectBackend: 'kirogo:select-backend',
  recheckSetup: 'kirogo:recheck-setup',
  openPermissionSettings: 'kirogo:open-permission-settings',
  acceptDisclosure: 'kirogo:accept-disclosure',
  equipCostume: 'kirogo:equip-costume',
  clearHistory: 'kirogo:clear-history',
  togglePanel: 'kirogo:toggle-panel',
  overlayInteractive: 'kirogo:overlay-interactive',
  moveGhostHome: 'kirogo:move-ghost-home',
} as const
