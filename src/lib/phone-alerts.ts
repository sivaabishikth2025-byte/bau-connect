import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export type PhoneAlertState = {
  enrolled: boolean; allowed: boolean; sound: boolean;
  lockScreen?: boolean; canTestTone?: boolean;
};
export const phoneAlerts = registerPlugin<{
  status(): Promise<PhoneAlertState>;
  enable(options: { appId: string }): Promise<PhoneAlertState>;
  testLockScreenSound(): Promise<void>;
  takeOpenedAlert(): Promise<{ id: string }>;
  addListener(event: "opened", listener: () => void): Promise<PluginListenerHandle>;
}>("CampusPhoneAlerts");
