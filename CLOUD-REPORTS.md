# Cloud report library — setup and verification

This extension is independent of the existing Report library (which contains PDFs attached to inspection requests). It uses a private, company-approved Google Drive folder to hold a one-way copy of desktop PDFs, so reports already synchronized remain accessible even when the source PC is off. It does not make PDFs public, put them on GitHub, change sharing, or automatically mark inspection requests completed.

## Before using real company reports

- Obtain company approval for both the Google account and cloud storage. Ensure sufficient available Drive quota for the entire source archive plus growth. Keep the archive folder restricted; the Apps Script deployment owner must have access.
- Use Google Drive for desktop on the source PC, signed in to the approved account, with the archive folder available in its mounted My Drive. Confirm the **exact** mounted destination path and verify it corresponds to the intended private Drive folder online. Do not point the copier at another account or a public/synchronization destination.
- Do not enable cloud upload until this approval and account verification are complete.
- In the existing deployed Apps Script project, add `Archive.gs`, update `Code.gs` (preserving live project edits), and add a private Script Property `REPORT_ARCHIVE_FOLDER_ID` with the approved archive folder's ID. Deploy a new version of the existing web app, not a different endpoint. Do not run setup again. The existing scopes include Drive.
- Test the backend with a non-confidential sample PDF in a test subfolder. Check authorized user listing, PDF viewing/downloading, and the denial of anonymous and out-of-root accesses. Verify the front end against the same deployment before merging/publishing.

## Desktop sync

1. Verify the source directory and the destination mounted through Google Drive for desktop.
2. Create a plain-text marker named `.cmm-archive-target.txt` **inside the verified destination** containing exactly `CMM-REPORT-ARCHIVE-APPROVED-V1`. This is not a credential; it prevents accidental writes to an unverified target.
3. Save `Sync-CmmReports.ps1` outside the report source, e.g. in a local dedicated sync-tools folder. Run the following in PowerShell, adapting the paths to the actual verified folders:

    ```powershell
    & 'C:\SyncTools\Sync-CmmReports.ps1' -Source 'C:\Reports' -Destination 'G:\My Drive\Approved Report Archive' -WhatIf
    ```

4. Review the dry-run counts; remove `-WhatIf` to copy all eligible PDFs. The first run may take a long time. Check Drive's actual upload progress; a successful local copy is not proof of cloud availability. Verify a small sample online before relying on the full backup.
5. Only after successful verification, create a Windows Task Scheduler task under the signed-in user who owns that mounted Drive, using PowerShell with the verified script and paths. Run at logon and repeat approximately every five minutes while logged in; do not run concurrently. Keep Drive for desktop running. Failed or unstable PDFs are retried; source files and cloud archive deletions are never mirrored. The script copies only PDFs whose last modification was at least one minute ago. Timestamp and length comparisons prevent ordinary repeat copies; they are not a cryptographic version tracker.
6. Test a new/updated non-sensitive PDF, then confirm it is visible in the portal while the source PC is disconnected. Only PDFs fully uploaded to Drive are available when the PC is offline.

The portal lists one folder at a time in pages, preserves the original directory names, and supports viewing/downloading PDFs with the existing 10 MB portal limit. Its filter searches items loaded in the current folder; use Load more for additional pages. Existing report uploads and inspection workflows are unchanged.

Small, fully loaded folders refresh automatically every two minutes while the archive tab is visible. Large paginated folders require the Refresh folder button to retain predictable navigation.
