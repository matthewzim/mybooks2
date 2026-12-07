/**
 * Consent for sending photos to Google Cloud Vision.
 *
 * Shelf and spine photos are sent (via our server) to Google Cloud Vision, a
 * third-party machine-learning service, to read the text on book spines. A
 * photo of a shelf can incidentally show people or a home, so App Review
 * Guideline 5.1.2(i) requires that we say so and get explicit permission
 * before the first upload. The answer is remembered per device; declining is
 * not remembered, so the user is asked again the next time they scan.
 */

import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

export const OCR_CONSENT_KEY = 'tinyshelves.ocrConsent.v1';

/** True once the user has agreed on this device. */
export async function hasOcrConsent(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(OCR_CONSENT_KEY)) === 'granted';
  } catch {
    return false;
  }
}

/** Forget the user's answer (used by Reset Data / Account Deletion). */
export async function clearOcrConsent(): Promise<void> {
  try {
    await AsyncStorage.removeItem(OCR_CONSENT_KEY);
  } catch {
    // Nothing stored, or storage unavailable: either way consent is not granted.
  }
}

/**
 * Resolve true if the user has agreed (now or earlier) to send the photo for
 * text recognition, false if they decline.
 */
export async function ensureOcrConsent(): Promise<boolean> {
  if (await hasOcrConsent()) return true;

  const granted = await new Promise<boolean>((resolve) => {
    Alert.alert(
      'Read Spines with Google?',
      'To read the titles on your book spines, TinyShelves sends this photo to ' +
        'Google Cloud Vision, a text-recognition service. Google processes the ' +
        'photo only to return the text and does not use it for advertising. ' +
        'The photo is not stored by TinyShelves unless you save it as a spine.' +
        '\n\nYou can always add books by typing instead.',
      [
        { text: 'Not Now', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Allow', onPress: () => resolve(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(false) }
    );
  });

  if (granted) {
    try {
      await AsyncStorage.setItem(OCR_CONSENT_KEY, 'granted');
    } catch {
      // Could not persist; the user will simply be asked again next time.
    }
  }
  return granted;
}
