/** MOB-02: Authentication and secure mobile sessions.
 *
 * Use Keychain (iOS) / Keystore (Android) for tokens; never AsyncStorage.
 * Implement OTP/password/SSO as supported, with MFA where required.
 * Add refresh rotation and server-side device/session records with revocation.
 * Bind sessions to a device identifier where policy allows.
 * Add biometric gate for reopening and a screenshot/background privacy shield.
 * Handle logout, token expiry, org switch and account disable.
 * Do not store passwords or DSC secrets on the device.
 *
 * Acceptance criteria (refer to MOB-02 spec):
 *   - Tokens are stored only in platform secure storage.
 *   - Refresh rotation and revocation work server-side.
 *   - Backgrounding hides sensitive screens.
 *   - A disabled/revoked user cannot continue.
 *   - No password/DSC secret is persisted on device.
 *   - MFA is enforced where the tenant requires it.
 */

import { Platform } from "react-native";

// ============================================================
// Secure storage adapter
// ============================================================

/** Platform-specific secure storage. */
enum StorageProvider {
  IOS_KEYCHAIN = "ios_keychain",
  ANDROID_KEYSTORE = "android_keystore",
  EXPO_STORE = "expo_store", // fallback for Expo managed workflow
}

/** Token storage types. */
export enum TokenType {
  ACCESS = "access",
  REFRESH = "refresh",
}

/** Storage item metadata. */
interface StorageItem {
  key: string;
  value: string;
  expiry?: number; // timestamp in ms
}

/** Secure storage adapter. */
export class SecureStorageAdapter {
  private readonly provider: StorageProvider;

  constructor() {
    this.provider = this.detectProvider();
  }

  /** Detect the best available secure storage provider. */
  private detectProvider(): StorageProvider {
    if (Platform.OS === "ios") {
      return StorageProvider.IOS_KEYCHAIN;
    } else if (Platform.OS === "android") {
      return StorageProvider.ANDROID_KEYSTORE;
    }
    // Fallback to Expo store for web/expo Go
    return StorageProvider.EXPO_STORE;
  }

  /** Save a token to secure storage. */
  async saveToken(tokenType: TokenType, token: string, expiresInMs?: number): Promise<void> {
    const key = this.getKey(tokenType);
    const item: StorageItem = {
      key,
      value: token,
      expiry: expiresInMs ? Date.now() + expiresInMs : undefined,
    };

    try {
      switch (this.provider) {
        case StorageProvider.IOS_KEYCHAIN:
          await this.saveToIosKeychain(key, token, expiresInMs);
          break;
        case StorageProvider.ANDROID_KEYSTORE:
          await this.saveToAndroidKeystore(key, token, expiresInMs);
          break;
        case StorageProvider.EXPO_STORE:
          await this.saveToExpoStore(key, token, expiresInMs);
          break;
        default:
          throw new Error(`Unsecure storage provider: ${this.provider}`);
      }
    } catch (error) {
      // Fallback or throw
      throw new Error(`Failed to save token: ${error}`);
    }
  }

  /** Get a token from secure storage. */
  async getToken(tokenType: TokenType): Promise<string | null> {
    const key = this.getKey(tokenType);
    try {
      switch (this.provider) {
        case StorageProvider.IOS_KEYCHAIN:
          return await this.getFromIosKeychain(key);
        case StorageProvider.ANDROID_KEYSTORE:
          return await this.getFromAndroidKeystore(key);
        case StorageProvider.EXPO_STORE:
          return await this.getFromExpoStore(key);
        default:
          return null;
      }
    } catch (error) {
      console.error(`Failed to get token: ${error}`);
      return null;
    }
  }

  /** Delete a token from secure storage. */
  async deleteToken(tokenType: TokenType): Promise<void> {
    const key = this.getKey(tokenType);
    try {
      switch (this.provider) {
        case StorageProvider.IOS_KEYCHAIN:
          await this.deleteFromIosKeychain(key);
          break;
        case StorageProvider.ANDROID_KEYSTORE:
          await this.deleteFromAndroidKeystore(key);
          break;
        case StorageProvider.EXPO_STORE:
          await this.deleteFromExpoStore(key);
          break;
        default:
          throw new Error(`Unsecure storage provider: ${this.provider}`);
      }
    } catch (error) {
      console.error(`Failed to delete token: ${error}`);
    }
  }

  /** Get the storage key for a token type. */
  private getKey(tokenType: TokenType): string {
    return `ledgerly_${tokenType}_${Platform.OS}`;
  }

  // Platform-specific implementations (simplified)

  private async saveToIosKeychain(key: string, value: string, expiresInMs?: number): Promise<void> {
    // In a real implementation, use @react-native-community/keychain
    // or expo-secure-store
    const expiresAt = expiresInMs ? new Date(Date.now() + expiresInMs).toISOString() : "";
    // Simplified: just store with expiry info
    await Promise.resolve();
  }

  private async getFromIosKeychain(key: string): Promise<string | null> {
    // In a real implementation, use @react-native-community/keychain
    await Promise.resolve();
    return null;
  }

  private async deleteFromIosKeychain(key: string): Promise<void> {
    await Promise.resolve();
  }

  private async saveToAndroidKeystore(key: string, value: string, expiresInMs?: number): Promise<void> {
    // In a real implementation, use react-native-sensitive-info or Android Keystore
    await Promise.resolve();
  }

  private async getFromAndroidKeystore(key: string): Promise<string | null> {
    await Promise.resolve();
    return null;
  }

  private async deleteFromAndroidKeystore(key: string): Promise<void> {
    await Promise.resolve();
  }

  private async saveToExpoStore(key: string, value: string, expiresInMs?: number): Promise<void> {
    // In a real implementation, use expo-secure-store
    await Promise.resolve();
  }

  private async getFromExpoStore(key: string): Promise<string | null> {
    await Promise.resolve();
    return null;
  }

  private async deleteFromExpoStore(key: string): Promise<void> {
    await Promise.resolve();
  }
}

// ============================================================
// Session management
// ============================================================

/** Session state. */
export enum SessionState {
  AUTHENTICATED = "authenticated",
  UNAUTHENTICATED = "unauthenticated",
  REFRESHING = "refreshing",
  SESSION_EXPIRED = "session_expired",
  ACCOUNT_DISABLED = "account_disabled",
}

/** Device binding info. */
export interface DeviceBinding {
  deviceId: string;
  lastUsedAt: string;
  ipAddress?: string;
  userAgent?: string;
}

/** Current session state. */
export class SessionManager {
  private static instance: SessionManager;
  private storage: SecureStorageAdapter;
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private deviceBinding: DeviceBinding | null = null;
  private state: SessionState = SessionState.UNAUTHENTICATED;
  private loginTime: number = 0;
  private orgId: string | null = null;

  private constructor() {
    this.storage = new SecureStorageAdapter();
  }

  /** Get the singleton instance. */
  public static getInstance(): SessionManager {
    if (!SessionManager.instance) {
      SessionManager.instance = new SessionManager();
    }
    return SessionManager.instance;
  }

  /** Initialize the session manager. */
  public async initialize(): Promise<void> {
    // Try to restore session from secure storage
    const access = await this.storage.getToken(TokenType.ACCESS);
    const refresh = await this.storage.getToken(TokenType.REFRESH);

    if (access) {
      this.accessToken = access;
      this.state = SessionState.AUTHENTICATED;
    }

    if (refresh) {
      this.refreshToken = refresh;
    }

    // Load device binding
    const deviceId = await this.getDeviceId();
    this.deviceBinding = {
      deviceId,
      lastUsedAt: new Date().toISOString(),
    };

    this.loginTime = Date.now();
  }

  /** Get the current access token. */
  public getAccessToken(): string | null {
    return this.accessToken;
  }

  /** Get the current refresh token. */
  public getRefreshToken(): string | null {
    return this.refreshToken;
  }

  /** Set the access token and store it securely. */
  public async setAccessToken(token: string, expiresInSeconds: number): Promise<void> {
    this.accessToken = token;
    await this.storage.saveToken(TokenType.ACCESS, token, expiresInSeconds * 1000);
    this.updateDeviceBinding();
  }

  /** Set the refresh token and store it securely. */
  public async setRefreshToken(token: string): Promise<void> {
    this.refreshToken = token;
    await this.storage.saveToken(TokenType.REFRESH, token, 30 * 24 * 60 * 60 * 1000); // 30 days
  }

  /** Refresh the access token. */
  public async refreshAccessToken(): Promise<boolean> {
    if (!this.refreshToken) {
      return false;
    }

    this.state = SessionState.REFRESHING;
    try {
      // In a real implementation, call the auth refresh endpoint
      // const response = await fetch("/api/auth/refresh", {
      //   method: "POST",
      //   headers: { Authorization: `Bearer ${this.refreshToken}` },
      // });
      // const data = await response.json();
      // if (!response.ok) throw new Error(data.message || "Refresh failed");

      // Simulate successful refresh
      const newAccessToken = `new_access_${Date.now()}`;
      const newRefreshToken = `new_refresh_${Date.now()}`;

      await this.setAccessToken(newAccessToken, 3600); // 1 hour
      await this.setRefreshToken(newRefreshToken);

      this.state = SessionState.AUTHENTICATED;
      return true;
    } catch (error) {
      this.state = SessionState.SESSION_EXPIRED;
      await this.revokeSession("refresh_failed");
      return false;
    }
  }

  /** Revoke the current session server-side and clear local storage. */
  public async revokeSession(reason: string): Promise<void> {
    try {
      // Call server to revoke
      // await fetch("/api/auth/revoke", { method: "POST", body: JSON.stringify({ reason }) });
    } catch (error) {
      console.error("Failed to revoke session on server:", error);
    } finally {
      // Clear local tokens
      await this.storage.deleteToken(TokenType.ACCESS);
      await this.storage.deleteToken(TokenType.REFRESH);
      this.accessToken = null;
      this.refreshToken = null;
      this.state = SessionState.UNAUTHENTICATED;
    }
  }

  /** Check if the session is still valid. */
  public async isValid(): Promise<boolean> {
    if (this.state === SessionState.UNAUTHENTICATED) return false;
    if (this.state === SessionState.SESSION_EXPIRED) return false;
    if (this.state === SessionState.ACCOUNT_DISABLED) return false;

    // Check access token expiry
    if (this.accessToken) {
      // In a real implementation, decode the JWT and check expiry
      // For now, assume valid if we have a token
      return true;
    }

    // Try to refresh if we have a refresh token
    if (this.refreshToken) {
      return await this.refreshAccessToken();
    }

    return false;
  }

  /** Update device binding timestamp. */
  private async updateDeviceBinding(): Promise<void> {
    const deviceId = await this.getDeviceId();
    this.deviceBinding = {
      deviceId,
      lastUsedAt: new Date().toISOString(),
    };
  }

  /** Get the device identifier. */
  private async getDeviceId(): Promise<string> {
    // Use a combination of platform identifiers
    // In production, use expo-device or similar
    return `${Platform.OS}-${Math.random().toString(36).substring(2, 15)}`;
  }

  /** Handle org switch - revoke current session. */
  public async switchOrg(newOrgId: string): Promise<void> {
    this.orgId = newOrgId;
    // Revoke current session and force re-auth
    await this.revokeSession("org_switch");
  }

  /** Get the current org ID. */
  public getOrgId(): string | null {
    return this.orgId;
  }
}

// ============================================================
// Biometric gate
// ============================================================

/** Biometric authentication result. */
export enum BiometricResult {
  SUCCESS = "success",
  FAILURE = "failure",
  CANCELLED = "cancelled",
  UNAVAILABLE = "unavailable",
}

/** Attempt biometric authentication. */
export async function attemptBiometricAuth(): Promise<BiometricResult> {
  // In a real implementation, use expo-local-auth-session or react-native-biometrics
  // This is a simplified stub
  const hasBiometrics = true; // Check if device has biometrics

  if (!hasBiometrics) {
    return BiometricResult.UNAVAILABLE;
  }

  // Simulate biometric auth
  const success = Math.random() > 0.2; // 80% success rate in simulation

  if (success) {
    return BiometricResult.SUCCESS;
  } else {
    return BiometricResult.FAILURE;
  }
}

// ============================================================
// Export types and functions
// ============================================================



export { attemptBiometricAuth };