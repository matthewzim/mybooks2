/**
 * Legal URLs
 *
 * Apple requires apps that offer auto-renewable subscriptions to expose
 * functional links to a Privacy Policy and Terms of Use (EULA) inside the
 * app and in the purchase flow (App Review Guideline 3.1.2). These same URLs
 * must also be entered in App Store Connect (Privacy Policy URL, and the
 * License Agreement / app description), and in the RevenueCat paywall.
 *
 * The documents live in legal/ in this repository. Publish them verbatim at
 * the URLs below BEFORE submitting for review: a dead link here is an
 * automatic rejection. See docs/APP_STORE_SUBMISSION_CHECKLIST.md.
 */

/** Where legal/privacy-policy.md and legal/terms-of-use.md are published. */
const LEGAL_SITE = 'https://matthewzim.github.io/virtual-library-legal';

export const LEGAL_URLS = {
  /**
   * The app's own Terms of Use (legal/terms-of-use.md). Apple's standard
   * EULA is not enough here: because the app has user-generated content,
   * Guideline 1.2 requires terms that users agree to and that state there is
   * no tolerance for objectionable content or abusive users. The custom
   * terms include Apple's minimum EULA terms (section 13).
   */
  TERMS_OF_USE: `${LEGAL_SITE}/terms-of-use`,

  /** legal/privacy-policy.md */
  PRIVACY_POLICY: `${LEGAL_SITE}/privacy-policy`,

  /**
   * Support contact, also published in the Terms (Guideline 1.2 requires
   * contact information for UGC apps). The App Store Connect "Support URL"
   * must be a web page, not a mailto: link — use a page that shows this
   * address.
   */
  SUPPORT: 'mailto:matthew.zimmerman7@gmail.com',
} as const;
