/**
 * Leave Calendar Updater – service worker (background)
 *
 * Minimal background script.  All API calls are made from popup.js using the
 * browser session credentials (cookies + include).  The service worker only
 * handles storage-related housekeeping if needed in the future.
 */

chrome.runtime.onInstalled.addListener(() => {
  console.log('[LeaveCalendar] Extension installed / updated.');
});
