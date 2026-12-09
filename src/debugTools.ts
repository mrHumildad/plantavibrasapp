/**
 * Debug tools (Finish trip, …): on in the dev server and in debug APKs
 * (`npm run android:apk` builds with VITE_DEBUG_TOOLS=1), never in the Play
 * release (`npm run android:aab`).
 */
export const DEBUG_TOOLS = import.meta.env.DEV || import.meta.env.VITE_DEBUG_TOOLS === '1'
