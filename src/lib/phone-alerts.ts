import { registerPlugin, type PluginListenerHandle } from "@capacitor/core";

export type PhoneAlertState = { enrolled: boolean; allowed: boolean; sound: boolean };
export const phoneAlerts = registerPlugin<{
  status(): Promise<PhoneAlertState>;
  enable(options: { appId: string }): Promise<PhoneAlertState>;
  takeOpenedAlert(): Promise<{ id: string }>;
  addListener(event: "opened", listener: () => void): Promise<PluginListenerHandle>;
}>("CampusPhoneAlerts");
