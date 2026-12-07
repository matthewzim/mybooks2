/**
 * useToggleableChrome
 *
 * Tap-to-toggle screen chrome, like a video player's controls: a tap on the
 * content shows or hides the header, which fades and slides out of the way.
 *
 * The chrome can't be hidden while `locked` (for example while a mode whose
 * controls live in the header is active), nor while a screen reader is on,
 * where "tap empty space" has no meaning and hidden controls would strand
 * the user. Either brings hidden chrome straight back.
 *
 * `progress` runs from 1 (shown) to 0 (hidden) on the UI thread, for driving
 * animated styles. Reanimated skips the animation under the system's
 * reduce-motion setting.
 */

import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import { Easing, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { Animations } from '@/constants/theme';

export interface ToggleableChrome {
  /** Whether the chrome is shown (or on its way in) */
  isVisible: boolean;
  /** 1 when shown, 0 when hidden, animated in between */
  progress: SharedValue<number>;
  /** Whether a tap may hide the chrome right now */
  canToggle: boolean;
  toggle: () => void;
}

function useScreenReaderEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    // A browser can't tell; react-native-web always answers "on", which
    // would pin the chrome for everyone.
    if (Platform.OS === 'web') return;
    let isMounted = true;
    AccessibilityInfo.isScreenReaderEnabled()
      .then((value) => {
        if (isMounted) setEnabled(value);
      })
      .catch(() => {});
    const subscription = AccessibilityInfo.addEventListener('screenReaderChanged', setEnabled);
    return () => {
      isMounted = false;
      subscription.remove();
    };
  }, []);

  return enabled;
}

export function useToggleableChrome({ locked = false }: { locked?: boolean } = {}): ToggleableChrome {
  const [isShownByUser, setIsShownByUser] = useState(true);
  const isScreenReaderEnabled = useScreenReaderEnabled();
  const canToggle = !locked && !isScreenReaderEnabled;
  const isVisible = isShownByUser || !canToggle;

  // Whatever forced the chrome on, it stays on once that ends
  useEffect(() => {
    if (!canToggle) setIsShownByUser(true);
  }, [canToggle]);

  const progress = useSharedValue(1);
  useEffect(() => {
    progress.value = withTiming(isVisible ? 1 : 0, {
      duration: Animations.normal,
      easing: Easing.out(Easing.cubic),
    });
  }, [isVisible, progress]);

  const toggle = useCallback(() => {
    if (canToggle) setIsShownByUser((shown) => !shown);
  }, [canToggle]);

  return { isVisible, progress, canToggle, toggle };
}
