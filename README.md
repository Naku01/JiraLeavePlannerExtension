Jira Leave Calendar Updater
A browser extension that submits your leave to every project calendar in Jira — in a single click. Built internally, free, and ready to use.

The problem it solves
Every time you take a day off, you need to open each Jira project space, navigate to Team Calendars, and add a leave entry — one by one. If you work across three or four projects, that is the same repetitive form filled out multiple times for a single holiday.


How it works
The extension sits in your Chrome toolbar. Click the icon, enter your dates and a short reason, and hit Submit. It reads your current Confluence session from the browser and calls the Team Calendars API on your behalf — no passwords, no API tokens.


Key features

Pre-fills today's date and your display name. For most leaves you only need to type the reason and click Submit.

Installation — 4 steps
No IT request required. Takes under two minutes.


First run

On first open the extension automatically connects to technia.jira.com and pre-loads all calendars you have access to. No additional setup needed.


Security
The extension was built with a public-distribution security standard in mind:

— Communicates exclusively with atlassian.net and jira.com domains. No data is ever sent to a third-party server.

— Uses your existing browser session cookies — the same ones your browser already sends when you visit Confluence. No credentials are stored by the extension.

— Minimal permissions: storage (saves your Confluence URL) and activeTab (reads the current tab to detect your Atlassian instance). No access to other tabs or browsing history.

— A strict Content Security Policy blocks any external script execution inside the extension.

Session handling

If you log out of Confluence, the extension detects this the next time you open the popup and shows a red indicator. No stale credentials persist.

Get the extension
The extension is maintained in the OneDrive cloud under leave-calendar-extension.

Feedback, bug reports, and feature requests are welcome — message me directly.
