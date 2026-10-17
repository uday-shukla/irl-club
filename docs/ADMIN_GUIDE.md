# Administrator guide

The protected Owner controls all current administrative permissions and role assignments. Assign only the permissions an administrator needs. Circle management, member records, connection inspection/removal and private registration answers are separate grants.

## Content

Create drafts, save real venue/date/capacity details, then publish when ready. Description and Story each need at least 30 trimmed characters; approximate area and venue each need at least two. Private addresses are shown only to authorized hosts/confirmed guests according to existing policies.

Delete Circle/Moment removes the item from ordinary website views and retains its database data. Circle deletion needs Manage Circles plus Delete Circles. Moment deletion needs Manage Moments plus Delete Moments, and publishing permission for a published/previously published/non-draft item. The current Moment button may appear without publishing permission; the backend rejects the unauthorized published-content action.

Only the Owner can view Deleted Circles/Deleted Moments and restore them. Restoration preserves the original content status; restoring a published Moment makes it public again under its original registration rules. Circle removal and linked Moment removal are separate actions.

## Members and safety

Suspension blocks normal signed-in access, records a reason and supports appeal/contact. Restoration reactivates a suspended login. Circle removal/restriction applies only to that Circle. Connections use mutual consent; safety removal is explicit and audited.

After declining an application, authorized reviewers can choose Allow Reapplication. The member must submit again while registration/capacity/eligibility allow it; the request is pending and answers/history are preserved.

## Auth account deletion

Supabase Auth dashboard deletion permanently removes the login, anonymizes and disables the historical profile and clears grants. It does not erase related participation/safety records or personal details embedded in their text. Restore access cannot recover the deleted login. A new signup gets a separate UUID. The Owner is protected. File ownership requires separate supported Storage handling before deletion.

Launch test-data cleanup is a different permanent operation. Review the inventory and create a private backup first; do not use broad table deletes or resets.
