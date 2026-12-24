import { useEffect } from "react";
import { Alert, AppState } from "react-native";
import * as Updates from "expo-updates";

async function checkAndApplyOtaUpdate(silentIfLatest = true): Promise<void> {
  if (__DEV__ || !Updates.isEnabled) {
    if (!silentIfLatest) {
      Alert.alert(
        "Live Development Mode",
        "OTA updates are active in EAS production/preview builds. In Expo Go, updates load live via Metro."
      );
    }
    return;
  }

  try {
    const result = await Updates.checkForUpdateAsync();
    if (!result.isAvailable) {
      if (!silentIfLatest) {
        Alert.alert("Up to Date", "You are running the latest version of Ashwin Coaching — Staff & Admin.");
      }
      return;
    }

    const fetched = await Updates.fetchUpdateAsync();
    if (fetched.isNew) {
      Alert.alert(
        "New Update Available",
        "A new update has been downloaded. Restart now to apply the latest features?",
        [
          { text: "Later", style: "cancel" },
          {
            text: "Restart Now",
            onPress: () => {
              void Updates.reloadAsync();
            },
          },
        ]
      );
    }
  } catch {
    if (!silentIfLatest) {
      Alert.alert("Update Check Failed", "Could not reach the update server right now.");
    }
  }
}

export function useAutoOtaUpdates(): void {
  useEffect(() => {
    void checkAndApplyOtaUpdate(true);

    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        void checkAndApplyOtaUpdate(true);
      }
    });

    return () => sub.remove();
  }, []);
}

export async function checkForManualUpdate(): Promise<void> {
  await checkAndApplyOtaUpdate(false);
}
