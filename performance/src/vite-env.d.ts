/// <reference types="vite/client" />

declare const __APP_VERSION__: string

interface ImportMetaEnv {
  /** The Google Apps Script web app that adds signups to the group (performance/apps-script). */
  readonly VITE_SIGNUP_URL?: string
  /** Same word as KEY in the Apps Script. */
  readonly VITE_SIGNUP_KEY?: string
  /** The Google Group's name, the part before @googlegroups.com. */
  readonly VITE_GROUP_NAME?: string
}
