export interface EmbeddedMailOpenOptions {
  url: string;
  navigationHosts?: string[];
  dark?: boolean;
  /** Height reserved for the app's bottom tabbar, in CSS points. */
  bottomInset?: number;
  /** Let the page background extend behind the native app bars. */
  extendsBackground?: boolean;
}

export interface EmbeddedMailPlugin {
  open(options: EmbeddedMailOpenOptions): Promise<void>;
  move(options: { fraction: number; active: boolean }): Promise<void>;
  /** Android system Back, limited to the current mail session. */
  goBack(): Promise<{ handled: boolean }>;
  close(): Promise<void>;
}
