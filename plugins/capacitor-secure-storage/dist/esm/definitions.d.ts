export interface SecureStoragePlugin {
  authenticateDevice(options?: { purpose: 'unlock' | 'enable' | 'disable' }): Promise<{ authenticated: boolean }>;
  set(options: { key: string; value: string }): Promise<void>;
  get(options: { key: string }): Promise<{ value: string | null }>;
  remove(options: { key: string }): Promise<void>;
}
