# Discount dashboard saving and display fix

The lower dashboard now selects the latest saved import by company/category, rather than mixing old and new records. It displays the discount-specific KPI cards based on the saved daily metrics, and refreshes after saving. Existing Supabase records are untouched.

**Important:** The already saved latest import contains only the generic `Amount` metric (total bills) from an earlier version of the uploader. This update cannot reconstruct its missing discount KPI values from the database. Upload a **new, corrected workbook version** with a changed file hash (for example, export the current source again), validate the preview, then click Confirm and Save. The unique workbook hash prevents importing identical bytes twice; do not rename only the file.

No database migration required. Replace the existing GitHub project files with this project folder, keeping folder structure. Check Cloudflare build logs. This was source-checked, but not production-build tested.
